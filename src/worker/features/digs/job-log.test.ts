// What a whole dig writes in the log, from the press to its result: ids, counts and codes. Never the
// region it looked in, a page's address or a place's name (docs/adr/0001, decision 14).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SET_DIG_READ, setDigFinds } from '../../../../fixtures/digs/index.ts'
import { PLACE_SPECS } from '../../../../fixtures/sample-county/places.ts'
import { call, signedInEnv } from '../../../../tests/worker/app.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { DigStarted } from '../../../shared/contracts/digs.ts'
import type { RowOf } from '../../core/writes.ts'
import { type Steps, runDig } from './job.ts'
import { type FakeAnswer, fakeModelClient } from './model/fake.ts'
import { ModelCallError } from './model/types.ts'
import { setDeps } from './set-dig.ts'
import { SAMPLE_ASK, recordProviderLimit, setSetting } from './testing.ts'

const FINDS = setDigFinds('Ruins')
const inLine: Steps = { do: (_name, _config, work) => work(), sleep: () => Promise.resolve() }
const { DIG_WORKFLOW } = signedInEnv
let lines: string[]

beforeEach(async () => {
  await emptyDatabase()
  await loadSample({ home: true })
  await recordProviderLimit()
  await setSetting('sources.states', ['zz'])
  signedInEnv.DIG_WORKFLOW = { create: () => Promise.resolve({}) } as unknown as typeof DIG_WORKFLOW
  // `logLine` is the one way to a log line. The other three would show anything that went around it.
  lines = []
  for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void lines.push(args.map(String).join(' ')))
})
afterEach(() => {
  signedInEnv.DIG_WORKFLOW = DIG_WORKFLOW
  vi.restoreAllMocks()
})

/** Presses the button, runs the job in line and reads the result, then gives the log and the dig's row. */
async function dig(answers: Parameters<typeof fakeModelClient>[0]) {
  const { id } = DigStarted.parse(await (await call('/api/v1/digs', { method: 'POST', json: { ask: SAMPLE_ASK, ask_id: null } })).json())
  await runDig(env, id, inLine, { client: fakeModelClient(answers), deps: setDeps(SAMPLE_ASK) })
  expect((await call(`/api/v1/digs/${id}`)).status).toBe(200)
  const [row] = await rowsOf<RowOf<'digs'>>('SELECT * FROM digs WHERE id = ?', id)
  return { row: row!, events: lines.map((line) => (JSON.parse(line) as { event: string }).event) }
}

/** Everything a line may not hold: the region, every page and every name, whole and in part. */
function secretsOf(row: RowOf<'digs'>): string[] {
  const { states, ...box } = JSON.parse(row.region_json) as { states: string[] } & Record<string, number>
  expect(Object.keys(box).sort()).toEqual(['east', 'north', 'south', 'west'])
  return [
    ...Object.entries(box).flatMap(([side, degrees]) => [side, String(degrees)]),
    ...states,
    'Sample State',
    ...FINDS.flatMap((find) => [find.name, find.what_is_there, String(find.lat), String(find.lon), ...find.pages.map((page) => page.url)]),
    ...SET_DIG_READ,
    'example.com',
    '://',
    ...PLACE_SPECS.map((spec) => spec.name),
    // The words of the names, for a name that was cut or joined with something else.
    ...FINDS.flatMap((find) => find.name.split(' ')).filter((word) => word.length > 3),
  ].map((secret) => secret.toLowerCase())
}

function expectClean(row: RowOf<'digs'>): void {
  const secrets = secretsOf(row)
  for (const line of lines) {
    // The dig's own id and the times may be there, and their digits can read like anything.
    const { at, ms = 0, dig: id, ...facts } = JSON.parse(line) as Record<string, unknown>
    expect(at).toMatch(/^\d{4}-\d\d-\d\dT/)
    expect(ms).toEqual(expect.any(Number))
    if (id !== undefined) expect(id).toBe(row.id)
    const said = JSON.stringify(facts).toLowerCase()
    for (const secret of secrets) expect(said, secret).not.toContain(secret)
    // `logLine` holds back what is not an id, a count or a code. Nothing of the kind was handed to it.
    expect(said).not.toContain('withheld')
  }
}

it('logs no region, page or name through a dig that pauses once and goes well', async () => {
  const found: FakeAnswer = { json: { finds: FINDS }, read: SET_DIG_READ }
  const { row, events } = await dig([{ stop: 'pause_turn', text: `Reading ${SET_DIG_READ[0]}`, read: SET_DIG_READ }, found])
  expect(row.status).toBe('done')
  expect(events).toEqual(['dig_started', 'dig_moved', 'model_answered', 'model_answered', 'dig_moved', 'dig_checked', 'dig_moved'])
  expectClean(row)
})

it.each([
  ['the call fails', new ModelCallError('overloaded', { turned_away: false, request_id: null }), ['model_failed', 'dig_moved']],
  [
    'the job breaks on an error that quotes a place and its page',
    () => {
      throw new Error(`${FINDS[0]!.name} at ${SET_DIG_READ[0]}`)
    },
    ['dig_broke', 'dig_moved'],
  ],
] as const)('logs none of them when %s', async (_when, answer, ending) => {
  const { row, events } = await dig([answer])
  expect(row.status).toBe('failed')
  expect(events).toEqual(['dig_started', 'dig_moved', ...ending])
  expectClean(row)
})
