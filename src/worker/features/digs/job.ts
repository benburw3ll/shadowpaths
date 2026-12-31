// A dig from the press to its result (docs/adr/0006, decision 9). Each step writes what it came to
// and the dig's status before the next one starts, so the screen can be left and come back to. The
// steps are plain functions: `workflow.ts` runs them on Cloudflare, and a test runs them in line.
import { Ask, type Assessment, type DigStatus } from '../../../shared/contracts/core.ts'
import type { DigFailure, DigRefusal, DigRegion } from '../../../shared/contracts/digs.ts'
import { newId } from '../../../shared/ids.ts'
import type { Env } from '../../env.ts'
import { logLine } from '../../lib/log.ts'
import { loadSettings } from '../../lib/settings.ts'
import { findsIn, research } from './answer.ts'
import { type CheckDeps, type CheckInput, FINDS_AT_ONCE, type RawFind, drivesToFinds, lookAtFinds, saveFinds } from './checks.ts'
import { type CallOptions, PATIENCE_MS, costOfDig } from './model/index.ts'
import { type Kind, buildDigRequest } from './request.ts'

const MINUTE = 60_000

/** How a step is run. Cloudflare's `WorkflowStep` keeps what a step answered; a test runs it in line. */
export interface Steps {
  do<T>(name: string, config: { retries: { limit: number; delay: number }; timeout: number }, work: () => Promise<T>): Promise<T>
  sleep(name: string, ms: number): Promise<void>
}

/** What a test hands in. */
export interface JobOptions extends Pick<CallOptions, 'client'> {
  deps?: CheckDeps
  now?: () => Date
}

/** The model step runs once and never again: a second run would be a second bill. */
const ONCE = { retries: { limit: 0, delay: 0 }, timeout: 150 * MINUTE }
/** Reading and writing the database can be tried again: nothing is saved twice. */
const AGAIN = { retries: { limit: 2, delay: 5000 }, timeout: 5 * MINUTE }
/** How long a dig waits, once, for a service that did not answer, before it asks again. */
const LOOK_WAIT_MS = MINUTE

type Asked = { ok: true; ask: Ask; region: DigRegion; kinds: Kind[]; read: string[]; finds: RawFind[] } | { ok: false; reason: DigFailure | DigRefusal }

/**
 * Runs one dig to its end. Whatever goes wrong, the dig ends as `failed`: here, or by
 * `endLateDigs()` when not even that could be written.
 */
export async function runDig(env: Env, digId: string, steps: Steps, options: JobOptions = {}): Promise<void> {
  try {
    const asked = await steps.do('ask', ONCE, () => ask(env, digId, options))
    if (!asked.ok) return await steps.do('fail', AGAIN, () => fail(env, digId, asked.reason))

    const input: CheckInput = { dig_id: digId, ...asked }
    const { deps } = options
    // One wait in a whole dig, and only what was not answered is asked again: that keeps a dig to the
    // 50 outside calls the free plan gives it.
    let waited = false
    const patiently = async <T extends { unread: boolean }>(name: string, work: () => Promise<T>): Promise<T> => {
      const answer = await steps.do(name, ONCE, work)
      if (!answer.unread || waited) return answer
      waited = true
      await steps.sleep('wait', LOOK_WAIT_MS)
      return steps.do(`${name} again`, ONCE, work)
    }
    const assessed: Assessment[] = []
    for (let n = 1, more = true; more; n++) {
      const few = await patiently(`look ${n}`, () => lookAtFinds(env, input, deps, (n - 1) * FINDS_AT_ONCE))
      assessed.push(...few.assessed)
      more = few.more
    }
    const looked = await patiently('drives', () => drivesToFinds(env, input, assessed, deps))
    await steps.do('save', AGAIN, async () => {
      // A dig that ran out of time while the map was slow has been shown as failed, and stays so.
      if ((await statusOf(env, digId)) !== 'checking') return
      await saveFinds(env, input, looked)
      await move(env, digId, ['checking'], 'done')
    })
  } catch {
    // The reason may hold what was asked, so only the dig's id is logged.
    logLine('dig_broke', { dig: digId })
    await steps.do('give up', AGAIN, () => fail(env, digId, 'interrupted'))
  }
}

/** Steps 1 and 2: builds the request and asks the model, once in the life of the dig. */
async function ask(env: Env, digId: string, options: JobOptions): Promise<Asked> {
  const now = options.now ?? (() => new Date())
  const row = await env.DB.prepare('SELECT d.ask_json, d.created_at, s.lat, s.lon FROM digs d LEFT JOIN start_points s ON s.id = json_extract(d.ask_json, \'$.start_point_id\') WHERE d.id = ?')
    .bind(digId)
    .first<{ ask_json: string; created_at: string; lat: number | null; lon: number | null }>()
  if (row === null || row.lat === null || row.lon === null) return { ok: false, reason: 'interrupted' }
  const settings = await loadSettings(env.DB)
  const { results: tags } = await env.DB.prepare('SELECT slug, label FROM tags WHERE active = 1 ORDER BY slug').all<Kind>()
  const the_ask = Ask.parse(JSON.parse(row.ask_json))
  const { request, region, kinds } = buildDigRequest(the_ask, { settings, start: { lat: row.lat, lon: row.lon }, tags })
  if (region.states.length === 0) return { ok: false, reason: 'no-states' }

  // The dig is claimed before anything is sent. If this step ever runs again it finds the dig
  // already running, and sends nothing: a second request would be a second bill.
  if (!(await move(env, digId, ['queued'], 'running', { region_json: JSON.stringify(region), started_at: now().toISOString() }))) return { ok: false, reason: 'interrupted' }
  const deadline = Date.parse(row.created_at) + settings['ai.dig_timeout_min'] * MINUTE
  const came = await research(env, digId, request, { client: options.client, now, max_continues: settings['ai.dig_max_continues'], deadline, patience_ms: PATIENCE_MS })
  await env.DB.prepare('UPDATE digs SET searches = ?, fetches = ?, cost_micro_usd = ? WHERE id = ?').bind(came.searches, came.fetches, await costOfDig(env, digId), digId).run()
  if (!came.ok) return { ok: false, reason: came.reason }

  const finds = findsIn(came.text)
  if (finds === null) return { ok: false, reason: 'bad-answer' }
  if (!(await move(env, digId, ['running'], 'checking'))) return { ok: false, reason: 'timeout' }
  return { ok: true, ask: the_ask, region, kinds, read: came.read, finds: finds.map((raw) => ({ id: newId(), raw })) }
}

const statusOf = async (env: Env, digId: string) => (await env.DB.prepare('SELECT status FROM digs WHERE id = ?').bind(digId).first<{ status: DigStatus }>())?.status

/** Moves a dig on, if it still stands where it is thought to. Answers whether it did. */
async function move(env: Env, digId: string, from: readonly DigStatus[], to: DigStatus, more: { region_json?: string; started_at?: string; fail_reason?: string } = {}): Promise<boolean> {
  const over = to === 'done' || to === 'failed' ? { finished_at: new Date().toISOString() } : {}
  const changes = Object.entries({ status: to, ...more, ...over })
  const { meta } = await env.DB.prepare(`UPDATE digs SET ${changes.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ? AND status IN (${from.map(() => '?').join(', ')})`)
    .bind(...changes.map(([, value]) => value), digId, ...from)
    .run()
  if (meta.changes > 0) logLine('dig_moved', { dig: digId, status: to, reason: more.fail_reason })
  return meta.changes > 0
}

const UNDER_WAY: readonly DigStatus[] = ['queued', 'running', 'checking']

/** Ends a dig that is under way. One that has ended keeps its first word. */
export async function fail(env: Env, digId: string, reason: DigFailure | DigRefusal): Promise<void> {
  await move(env, digId, UNDER_WAY, 'failed', { fail_reason: reason })
}

/**
 * Ends every dig that is past its time. Whoever looks at the digs calls it, so a job that died
 * without a word never leaves a dig running for good, and never holds up the next one.
 */
export async function endLateDigs(env: Env, now = new Date()): Promise<void> {
  const { 'ai.dig_timeout_min': minutes } = await loadSettings(env.DB)
  const { results } = await env.DB.prepare("SELECT id FROM digs WHERE status IN ('queued', 'running', 'checking') AND created_at < ?")
    .bind(new Date(now.getTime() - minutes * MINUTE).toISOString())
    .all<{ id: string }>()
  for (const { id } of results) await fail(env, id, 'timeout')
}
