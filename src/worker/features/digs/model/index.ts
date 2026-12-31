// The one door to the model (docs/adr/0006, decision 5; hard rule 3). Nothing else in the app calls
// a model, and nothing gets past this without a row in the ledger that fits under the month's cap.
// It answers with what the model wrote and saves nothing as a place.
import type { DigBudget, DigRefusal } from '../../../../shared/contracts/digs.ts'
import type { Env } from '../../../env.ts'
import { logLine } from '../../../lib/log.ts'
import { loadSettings } from '../../../lib/settings.ts'
import { callsForReal } from '../../../seams/real.ts'
import { setDigAnswer } from '../set-dig.ts'
import { hasKey, providerClient } from './client.ts'
import { fakeModelClient } from './fake.ts'
import { budgetOf, costOf, holdFor, refusalFor, settle, spentOn } from './ledger.ts'
import { type ModelAnswer, ModelCallError, type ModelClient, type ModelRequest, type ModelUsage } from './types.ts'

export { PATIENCE_MS } from './ledger.ts'
export type { ModelAnswer, ModelRequest } from './types.ts'

/**
 * Which client answers. A build has the provider's and nothing else. Tests and `pnpm dev` have the
 * fake, unless the local file that git ignores holds a key and also names `model` in
 * `REAL_SERVICES`: a key alone must not make a browser test spend money.
 */
function clientFor(env: Env): ModelClient | null {
  if (!import.meta.env.DEV) return providerClient(env)
  return answersAreSet(env) ? fakeModelClient([setDigAnswer]) : providerClient(env)
}

/** Whether a dig brings back the set dig of fixtures/digs, and so what the map says is set too. */
export function answersAreSet(env: Env): boolean {
  if (!import.meta.env.DEV) return false
  return !hasKey(env) || !callsForReal(env, 'model')
}

export type CallResult =
  | { ok: true; answer: ModelAnswer; cost_micro_usd: number }
  /** Not sent: a rule of the ledger said no. */
  | { ok: false; sent: false; reason: DigRefusal }
  /** Sent, and no whole answer came. */
  | { ok: false; sent: true; code: string }

export interface CallOptions {
  /** A test hands in its fake. */
  client?: ModelClient
  now?: () => Date
  /** How long to wait for the whole answer. */
  timeout_ms?: number
}

const NOTHING: ModelUsage = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, web_searches: 0, web_fetches: 0 }

/**
 * Sends one request for one dig, once, and counts it against `ai.monthly_cap_usd`. The ledger's row
 * is written before the request goes and settled after the answer. A row whose answer never came
 * goes on counting for the rest of the month.
 */
export async function callModel(env: Env, digId: string, request: ModelRequest, options: CallOptions = {}): Promise<CallResult> {
  const now = options.now ?? (() => new Date())
  const refuse = (reason: DigRefusal): CallResult => {
    logLine('model_refused', { dig: digId, reason })
    return { ok: false, sent: false, reason }
  }
  const client = options.client ?? clientFor(env)
  if (client === null) return refuse('no-key')
  const held = await holdFor(env.DB, await loadSettings(env.DB), digId, request, now())
  if (typeof held === 'string') return refuse(held)

  const started = Date.now()
  try {
    const answer = await client.send(request, { timeout_ms: options.timeout_ms ?? 10 * 60_000 })
    const cost_micro_usd = costOf(answer.usage, held.price)
    await settleOrKeep(digId, () => settle(env.DB, held.id, answer.usage, cost_micro_usd, answer.request_id, now()))
    logLine('model_answered', { dig: digId, stop: answer.stop, ...answer.usage, cost_micro_usd, ms: Date.now() - started, request_id: answer.request_id })
    return { ok: true, answer, cost_micro_usd }
  } catch (error) {
    if (!(error instanceof ModelCallError)) throw error
    if (error.turned_away) await settleOrKeep(digId, () => settle(env.DB, held.id, NOTHING, 0, error.request_id, now()))
    logLine('model_failed', { dig: digId, code: error.code, settled: error.turned_away, held_micro_usd: held.held_micro_usd, ms: Date.now() - started, request_id: error.request_id })
    return { ok: false, sent: true, code: error.code }
  }
}

/**
 * The answer is paid for, so a database that stumbles once does not lose it. If the row can't be
 * settled at all it stays pending, and goes on counting the most this request could cost.
 */
async function settleOrKeep(digId: string, write: () => Promise<void>): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await write()
    } catch {
      if (tries < 3) continue
      logLine('model_not_settled', { dig: digId })
      return
    }
  }
}

/** Whether a dig may start now. */
export async function canStartDig(env: Env, now = new Date()): Promise<{ ok: true } | { ok: false; reason: DigRefusal }> {
  const reason = (await refusalFor(env.DB, await loadSettings(env.DB), now)) ?? (clientFor(env) === null ? 'no-key' : null)
  return reason === null ? { ok: true } : { ok: false, reason }
}

/** What one dig has cost so far. */
export const costOfDig = (env: Env, digId: string): Promise<number> => spentOn(env.DB, digId)

/** What is left this month, about how many digs that is, and whether one would start. */
export async function budget(env: Env, now = new Date()): Promise<Omit<DigBudget, 'running_id' | 'last_id'>> {
  const settings = await loadSettings(env.DB)
  const [money, start] = await Promise.all([budgetOf(env.DB, settings, now), canStartDig(env, now)])
  return { ...money, refusal: start.ok ? null : start.reason }
}
