// A dig from start to end (docs/adr/0006, decision 9): the status moves on with each step, a failed
// call ends the dig, and nothing is ever asked of the model twice.
import { introspectWorkflowInstance } from 'cloudflare:test'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SET_DIG_READ, goodAssessment, setDigFinds } from '../../../../fixtures/digs/index.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import type { RowOf } from '../../core/writes.ts'
import { type CheckDeps, REAL } from './checks.ts'
import { type JobOptions, type Steps, endLateDigs, runDig } from './job.ts'
import { type FakeAnswer, fakeModelClient } from './model/fake.ts'
import { ModelCallError } from './model/types.ts'
import { addDig, ledger, recordProviderLimit, setSetting } from './testing.ts'

beforeEach(async () => {
  await emptyDatabase()
  await loadSample({ home: true })
  await recordProviderLimit()
  await setSetting('sources.states', ['zz'])
})

const digRow = async (id: string) => (await rowsOf<RowOf<'digs'>>('SELECT * FROM digs WHERE id = ?', id))[0]!
const queued = () => addDig('queued', { created_at: new Date().toISOString() })
const found: FakeAnswer = { json: { finds: setDigFinds('Ruins') }, read: SET_DIG_READ }

/** Runs a dig in line, and keeps what the database said as each step ended. */
async function run(id: string, answers: Parameters<typeof fakeModelClient>[0], options: Omit<JobOptions, 'client'> = {}) {
  const client = fakeModelClient(answers)
  const seen: string[] = []
  const steps: Steps = {
    async do(name, _config, work) {
      const answer = await work()
      seen.push(`${name}: ${(await digRow(id)).status}`)
      // What a step answers is kept as plain data.
      return answer === undefined ? answer : (JSON.parse(JSON.stringify(answer)) as typeof answer)
    },
    sleep: vi.fn(() => Promise.resolve()),
  }
  await runDig(env, id, steps, { ...options, client })
  return { client, seen, steps, row: await digRow(id) }
}

describe('a dig that goes well', () => {
  it('writes each step and its status before the next one starts', async () => {
    const id = await queued()
    const { seen, row, client } = await run(id, [
      async () => {
        // While the model is asked, the dig is shown as running and its cost is held.
        expect((await digRow(id)).status).toBe('running')
        expect(await ledger()).toMatchObject([{ state: 'pending', cost_micro_usd: 5_000_000 }])
        return found
      },
    ])
    expect(seen).toEqual(['ask: checking', 'look 1: checking', 'look 2: checking', 'drives: checking', 'save: done'])
    expect(client.sent).toHaveLength(1)
    expect(row).toMatchObject({ status: 'done', fail_reason: null, searches: 6, fetches: 4, cost_micro_usd: 900_000 })
    expect(row.started_at && row.finished_at).toBeTruthy()
    expect(JSON.parse(row.region_json)).toMatchObject({ states: ['zz'] })
    const finds = await rowsOf<{ outcome: string }>('SELECT outcome FROM dig_finds WHERE dig_id = ? ORDER BY id', id)
    expect(finds.map((find) => find.outcome)).toEqual(['checked', 'candidate', 'known', 'dropped'])
  })

  it('looks at two finds in a step, and asks for the drives and the roads once', async () => {
    const deps = { assess: vi.fn(REAL.assess), drive: vi.fn(REAL.drive), around: vi.fn(REAL.around) }
    const five = Array.from({ length: 5 }, (_, i) => ({ ...setDigFinds('Ruins')[0]!, name: `Placeholder Pump House ${i}` }))
    const { seen, row } = await run(await queued(), [{ json: { finds: five }, read: SET_DIG_READ }], { deps })
    expect(seen).toEqual(['ask: checking', 'look 1: checking', 'look 2: checking', 'look 3: checking', 'drives: checking', 'save: done'])
    expect(deps.assess.mock.calls.map(([, points]) => points.length)).toEqual([2, 2, 1])
    expect([deps.drive, deps.around].map((asked) => asked.mock.calls.length)).toEqual([1, 1])
    expect(row.status).toBe('done')
  })

  it('ends well with nothing found', async () => {
    const { row } = await run(await queued(), [{ json: { finds: [] } }])
    expect(row.status).toBe('done')
  })

  it('waits and asks the map again before it gives up on finds it can not check', async () => {
    let asked = 0
    const slow: CheckDeps = { ...REAL, assess: (_env, points) => Promise.resolve(points.map((point) => goodAssessment(point, { checked: ++asked > 3 }))) }
    const { seen, steps, row } = await run(await queued(), [found], { deps: slow })
    expect(seen).toEqual(['ask: checking', 'look 1: checking', 'look 1 again: checking', 'look 2: checking', 'drives: checking', 'save: done'])
    expect(steps.sleep).toHaveBeenCalledTimes(1)
    expect(row.status).toBe('done')
  })
})

describe('a dig that does not', () => {
  it('ends as failed when the call fails, with no second call and its cost still counted', async () => {
    const { client, seen, row } = await run(await queued(), [new ModelCallError('overloaded', { turned_away: false, request_id: null }), found])
    expect(client.sent).toHaveLength(1)
    expect(seen).toEqual(['ask: running', 'fail: failed'])
    expect(row).toMatchObject({ status: 'failed', fail_reason: 'model-error', cost_micro_usd: 5_000_000 })
  })

  it('never asks the model again when its step runs twice', async () => {
    const id = await addDig('running', { created_at: new Date().toISOString() })
    const { client, row } = await run(id, [found])
    expect(client.sent).toHaveLength(0)
    expect(row).toMatchObject({ status: 'failed', fail_reason: 'interrupted' })
  })

  it('settles the cost of an answer that came too late, and saves nothing of it', async () => {
    let late = false
    const now = () => new Date(Date.now() + (late ? 16 * 60_000 : 0))
    const { row } = await run(await queued(), [
      () => {
        late = true
        return found
      },
    ], { now })
    expect(row).toMatchObject({ status: 'failed', fail_reason: 'timeout', cost_micro_usd: 900_000 })
    expect(await ledger()).toMatchObject([{ state: 'settled', cost_micro_usd: 900_000 }])
    expect(await rowsOf('SELECT id FROM dig_finds')).toEqual([])
  })

  it('ends a dig that died without a word once its time is up, and no other', async () => {
    const [old, young, done] = [await addDig('checking', { created_at: new Date(Date.now() - 16 * 60_000).toISOString() }), await queued(), await addDig('done')]
    await endLateDigs(env, new Date())
    expect(await digRow(old)).toMatchObject({ status: 'failed', fail_reason: 'timeout' })
    expect([(await digRow(young)).status, (await digRow(done)).status]).toEqual(['queued', 'done'])
  })
})

it('runs on the Workflow it is bound to, with the set dig', async () => {
  const id = await queued()
  await using instance = await introspectWorkflowInstance(env.DIG_WORKFLOW, id)
  await env.DIG_WORKFLOW.create({ id, params: { digId: id } })
  await instance.waitForStatus('complete')
  expect(await digRow(id)).toMatchObject({ status: 'done', cost_micro_usd: 900_000 })
})
