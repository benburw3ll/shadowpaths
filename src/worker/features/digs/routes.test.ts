// The press, the wait and the result through the API (docs/adr/0006, decisions 4, 5 and 9).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import config from '../../../../wrangler.jsonc?raw'
import { SET_DIG_READ, setAssessments, setDigFinds } from '../../../../fixtures/digs/index.ts'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { app, call, signedInEnv } from '../../../../tests/worker/app.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { DigAnswer, DigBudget, DigStarted } from '../../../shared/contracts/digs.ts'
import type { RowOf } from '../../core/writes.ts'
import { type Steps, runDig } from './job.ts'
import { type FakeAnswer, fakeModelClient } from './model/fake.ts'
import { setDeps } from './set-dig.ts'
import { SAMPLE_ASK, addDig, addSpend, ledger, recordProviderLimit, setSetting } from './testing.ts'

const create = vi.fn((_options?: unknown) => Promise.resolve({} as WorkflowInstance))

beforeEach(async () => {
  await emptyDatabase()
  await loadSample({ home: true })
  await recordProviderLimit()
  await setSetting('sources.states', ['zz'])
  create.mockClear()
  signedInEnv.DIG_WORKFLOW = { create } as unknown as typeof env.DIG_WORKFLOW
})

const press = async (json: unknown = { ask: SAMPLE_ASK, ask_id: null }) => {
  const response = await call('/api/v1/digs', { method: 'POST', json })
  return { status: response.status, body: await response.json() }
}
const digs = () => rowsOf<RowOf<'digs'>>('SELECT * FROM digs ORDER BY id')
const inLine: Steps = { do: (_name, _config, work) => work(), sleep: () => Promise.resolve() }
const read = async (path: string) => DigAnswer.parse(await (await call(`/api/v1/digs/${path}`)).json()).dig

describe('the press', () => {
  it('writes a row and starts one job, and a second press is refused as busy', async () => {
    const first = await press()
    expect(first.status).toBe(201)
    const { id } = DigStarted.parse(first.body)
    expect(create.mock.calls).toEqual([[{ id, params: { digId: id } }]])
    const [row] = await digs()
    expect(row).toMatchObject({ id, status: 'queued', mode: 'direct', model: 'claude-opus-5-6', ask_id: null })
    expect(JSON.parse(row!.ask_json)).toEqual(SAMPLE_ASK)
    // The box that is kept is the rough one that is sent.
    expect(JSON.parse(row!.region_json)).toMatchObject({ south: 29.5, north: 31.5, states: ['zz'] }) // box:allow, a rough box around the invented region

    expect(DigStarted.parse((await press()).body).refusal).toBe('busy')
    expect(create).toHaveBeenCalledTimes(1)
    expect(await digs()).toMatchObject([{ status: 'queued' }, { status: 'refused', fail_reason: 'busy' }])
  })

  it('starts one dig for two presses at once', async () => {
    await Promise.all([press(), press()])
    expect(create).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['cap', () => addDig().then((dig) => addSpend(dig, 15.01, { month: new Date().toISOString().slice(0, 7), called_at: new Date().toISOString() })).then(() => setSetting('ai.dig_reserve_usd', 16))],
    ['no-provider-limit', () => setSetting('ai.provider_limit_usd', 21)],
    ['no-states', () => setSetting('sources.states', [])],
    ['no-batch', () => setSetting('ai.dig_mode', 'batch')],
  ] as const)('is refused with %s: no job, no call, and the button is told the same', async (reason, arrange) => {
    await arrange()
    const before = (await ledger()).length
    expect(DigStarted.parse((await press()).body).refusal).toBe(reason)
    expect(create).not.toHaveBeenCalled()
    expect(await ledger()).toHaveLength(before)
    expect((await digs()).at(-1)).toMatchObject({ status: 'refused', fail_reason: reason, cost_micro_usd: null })
    expect(DigBudget.parse(await (await call('/api/v1/digs/budget')).json()).refusal).toBe(reason)
    // A press that was refused is not the last dig.
    expect((await read('latest'))?.status).not.toBe('refused')
  })

  it('leaves no dig running when the job can not start', async () => {
    create.mockRejectedValueOnce(new Error('down'))
    expect((await press()).status).toBe(503)
    expect(await digs()).toMatchObject([{ status: 'failed', fail_reason: 'interrupted' }])
  })

  it('refuses a start point that is not there, and a body that is no ask', async () => {
    expect((await press({ ask: { ...SAMPLE_ASK, start_point_id: placeId('Example Mill Ruins') }, ask_id: null })).status).toBe(400)
    expect((await press({ ask: {}, ask_id: null })).status).toBe(400)
    expect(await digs()).toEqual([])
  })
})

describe('the wait and the result', () => {
  it('answers with the step, then with what was found, and with nothing of what was dropped', async () => {
    const { id } = DigStarted.parse((await press()).body)
    expect(await read(id)).toMatchObject({ status: 'queued', checked: [], candidates: [], failure: null })

    const answer: FakeAnswer = { json: { finds: setDigFinds('Ruins') }, read: SET_DIG_READ }
    await runDig(env, id, inLine, { client: fakeModelClient([answer]), deps: { ...setDeps(SAMPLE_ASK), assess: (_env, points) => Promise.resolve(setAssessments(points)) } })
    const response = await (await call(`/api/v1/digs/${id}`)).text()
    const dig = DigAnswer.parse(JSON.parse(response)).dig!
    expect(dig).toMatchObject({ status: 'done', known: 1, dropped: [{ reason: 'no-evidence', count: 1 }], fits: true, cost_micro_usd: 900_000 })
    expect(dig.checked).toMatchObject([{ name: 'Placeholder Pump House', parking: 'lot', access: 'walkable', dogs: 'allowed', tag: 'ruins', lacks: [] }])
    expect(dig.candidates).toMatchObject([{ name: 'Imaginary Glass Works', parking: null, lacks: ['parking'] }])
    for (const secret of ['Signal Tower', 'signal-tower', 'example.com']) expect(response).not.toContain(secret)
    expect(await read('latest')).toEqual(dig)
  })

  it('says why a dig failed, and that there was none', async () => {
    expect(await read('latest')).toBeNull()
    await addDig('failed', { fail_reason: 'refusal' })
    expect(await read('latest')).toMatchObject({ status: 'failed', failure: 'refusal' })
    expect((await call(`/api/v1/digs/${placeId('Example Mill Ruins')}`)).status).toBe(404)
  })

  it('gives the budget: the cap less the spend, and about how many digs that is', async () => {
    const month = new Date().toISOString().slice(0, 7)
    const budget = async () => DigBudget.parse(await (await call('/api/v1/digs/budget')).json())
    expect(await budget()).toMatchObject({ running_id: null, last_id: null })
    await addDig('refused', { fail_reason: 'cap' })
    expect((await budget()).last_id).toBeNull()
    await addSpend(await addDig(), 1.5, { month })
    const last = await addDig()
    await addSpend(last, 0.5, { month })
    const running = await addDig('running', { created_at: new Date().toISOString() })
    expect(await budget()).toMatchObject({
      cap_micro_usd: 20_000_000,
      spent_micro_usd: 2_000_000,
      left_micro_usd: 18_000_000,
      average_micro_usd: 1_000_000,
      about_digs: 18,
      refusal: 'busy',
      running_id: running,
      last_id: last,
    })
  })
})

describe('nothing but the press starts a dig', () => {
  it('no other route starts the job', async () => {
    const others = app.routes.filter((route) => route.method !== 'ALL' && !(route.method === 'POST' && route.path === '/api/v1/digs'))
    expect(others.length).toBeGreaterThan(5)
    for (const { method, path } of others) {
      await call(path.replace(/:\w+/g, placeId('Example Mill Ruins')), { method, ...(method === 'GET' ? {} : { json: { ask: SAMPLE_ASK, ask_id: null } }) })
    }
    expect(create).not.toHaveBeenCalled()
  })

  it('one line in the whole Worker starts the job, and it has no schedule', () => {
    const files = import.meta.glob<string>('/src/worker/**/*.ts', { query: '?raw', import: 'default', eager: true })
    const starts = Object.entries(files).filter(([path, code]) => !path.endsWith('.test.ts') && code.includes('DIG_WORKFLOW.create'))
    expect(starts.map(([path]) => path)).toEqual(['/src/worker/features/digs/routes.ts'])
    expect(starts[0]![1].split('DIG_WORKFLOW.create')).toHaveLength(2)
    const code = config.replace(/^\s*\/\/.*$/gm, '')
    expect(code).not.toMatch(/"(triggers|crons|schedules?)"/)
    for (const [path, text] of Object.entries(files)) if (!path.endsWith('.test.ts')) expect(text, path).not.toMatch(/\bscheduled\s*[(:]/)
  })
})
