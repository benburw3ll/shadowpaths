// The rules for the money (docs/adr/0006, decision 5). Every request is a row in `ai_ledger` before
// it is sent and settled after, and a row with no answer keeps counting. Money is counted in whole
// millionths of a dollar, and every rounding goes against spending.
import type { DigBudget, DigRefusal } from '../../../../shared/contracts/digs.ts'
import type { ModelPrice } from '../../../../shared/settings/ai.ts'
import type { Settings } from '../../../../shared/settings/index.ts'
import { newId } from '../../../../shared/ids.ts'
import { type Db, applyWrites, updateRow } from '../../../core/writes.ts'
import type { ModelRequest, ModelUsage } from './types.ts'

/** The calendar month in UTC. A new one starts at zero, and nothing carries over. */
export const monthOf = (at: Date): string => at.toISOString().slice(0, 7)

/** Rounds up, past the noise that decimal fractions leave behind. */
const up = (value: number) => Math.ceil(Number(value.toFixed(6)))

/** What one request cost. A price for a million tokens in dollars is a millionth of a dollar each. */
export function costOf(usage: ModelUsage, price: ModelPrice): number {
  return up(
    usage.input_tokens * price.input_per_mtok_usd +
      usage.output_tokens * price.output_per_mtok_usd +
      // With no price of their own, a read costs as much as any input, and a write twice that.
      usage.cache_read_tokens * (price.cache_read_per_mtok_usd ?? price.input_per_mtok_usd) +
      usage.cache_write_tokens * (price.cache_write_per_mtok_usd ?? 2 * price.input_per_mtok_usd) +
      usage.web_searches * price.web_search_per_1000_usd * 1000,
  )
}

/** The cap in force, or null when it is missing, unreadable or not above zero (rule 1). */
export function capOf(settings: Settings): number | null {
  const cap = settings['ai.monthly_cap_usd']
  return cap !== undefined && cap > 0 ? Math.floor(cap * 1_000_000) : null
}

/** What one whole dig may cost. */
export const reserveOf = (settings: Settings): number => up(settings['ai.dig_reserve_usd'] * 1_000_000)

/** The price of a model, or null when it has none: it is then never called (rule 6). */
export function priceOf(settings: Settings, model: string): ModelPrice | null {
  const { models } = settings['ai.prices']
  return Object.hasOwn(models, model) ? models[model]! : null
}

/** Spent in a month: what is settled, and what is held for a request with no answer (rules 2 and 5). */
export async function spentIn(db: Db, month: string): Promise<number> {
  const row = await db.prepare('SELECT coalesce(sum(cost_micro_usd), 0) AS spent FROM ai_ledger WHERE month = ?').bind(month).first<{ spent: number }>()
  return row?.spent ?? 0
}

/** What one dig has cost so far, with what is held for a request that has no answer. */
export async function spentOn(db: Db, digId: string): Promise<number> {
  const row = await db.prepare('SELECT coalesce(sum(cost_micro_usd), 0) AS spent FROM ai_ledger WHERE dig_id = ?').bind(digId).first<{ spent: number }>()
  return row?.spent ?? 0
}

/** The most one dig has cost, over every month. */
async function dearestDig(db: Db): Promise<number> {
  const row = await db
    .prepare("SELECT coalesce(max(cost), 0) AS dearest FROM (SELECT sum(cost_micro_usd) AS cost FROM ai_ledger WHERE state = 'settled' GROUP BY dig_id)")
    .bind()
    .first<{ dearest: number }>()
  return row?.dearest ?? 0
}

/** What the digs that were paid for cost on average. Null until there is one. */
async function averageDig(db: Db): Promise<number | null> {
  const row = await db
    .prepare("SELECT avg(cost) AS average FROM (SELECT sum(cost_micro_usd) AS cost FROM ai_ledger WHERE state = 'settled' GROUP BY dig_id HAVING cost > 0)")
    .bind()
    .first<{ average: number | null }>()
  const average = row?.average ?? null
  return average === null ? null : up(average)
}

/** Every rule that stands whether or not a dig is running. */
async function standing(db: Db, settings: Settings, model: string, mode: string): Promise<DigRefusal | null> {
  const cap = capOf(settings)
  if (cap === null) return 'cap'
  const limit = settings['ai.provider_limit_usd']
  // A limit of nothing at the provider is no limit that was recorded (rule 10).
  if (limit === undefined || limit <= 0 || up(limit * 1_000_000) > cap) return 'no-provider-limit'
  if (priceOf(settings, model) === null) return 'no-price'
  if (mode !== 'direct') return 'no-batch'
  // A dig went past the reserve: no more until the owner sets it above that cost (rule 9).
  const reserve = reserveOf(settings)
  if (reserve <= 0 || (await dearestDig(db)) > reserve) return 'reserve'
  return null
}

/** Past its time a dig is over, but a request that is under way is waited for this long, to know its cost. */
export const PATIENCE_MS = 15 * 60_000

/** Why a dig may not start now, or null when it may (rules 1, 3, 6, 7, 9 and 10). */
export async function refusalFor(db: Db, settings: Settings, at: Date): Promise<DigRefusal | null> {
  const stands = await standing(db, settings, settings['ai.dig_model'], settings['ai.dig_mode'])
  if (stands !== null) return stands
  // A dig that ran out of time still holds the place of the next one while its request may be open.
  const open_since = new Date(at.getTime() - settings['ai.dig_timeout_min'] * 60_000 - PATIENCE_MS).toISOString()
  const running = await db
    .prepare(
      `SELECT 1 AS one FROM digs WHERE status IN ('queued', 'running', 'checking')
          OR (fail_reason = 'timeout' AND created_at > ? AND id IN (SELECT dig_id FROM ai_ledger WHERE state = 'pending')) LIMIT 1`,
    )
    .bind(open_since)
    .first()
  if (running !== null) return 'busy'
  return (await spentIn(db, monthOf(at))) + reserveOf(settings) > capOf(settings)! ? 'cap' : null
}

/** What is left, for the button and the Settings screen (rule 8). */
export async function budgetOf(db: Db, settings: Settings, at: Date): Promise<Omit<DigBudget, 'refusal' | 'running_id' | 'last_id'>> {
  const month = monthOf(at)
  const [spent, average] = await Promise.all([spentIn(db, month), averageDig(db)])
  const cap = capOf(settings)
  const left = Math.max(0, (cap ?? 0) - spent)
  return {
    month,
    cap_micro_usd: cap,
    spent_micro_usd: spent,
    left_micro_usd: left,
    reserve_micro_usd: reserveOf(settings),
    average_micro_usd: average,
    about_digs: average === null ? null : Math.floor(left / average),
    mode: settings['ai.dig_mode'],
  }
}

export interface Held {
  id: string
  price: ModelPrice
  /** What the row holds until the answer comes. */
  held_micro_usd: number
}

/**
 * Writes a request down before it is sent (rule 4). The row holds what is left of the dig's
 * reserve, and it is made only when that is something and still fits under the month's cap. One
 * statement reads and writes, so nothing can come between the two.
 */
export async function holdFor(db: Db, settings: Settings, digId: string, request: ModelRequest, at: Date): Promise<Held | DigRefusal> {
  const stands = await standing(db, settings, request.model, request.mode)
  if (stands !== null) return stands
  const id = newId()
  const month = monthOf(at)
  const row = await db
    .prepare(
      `INSERT INTO ai_ledger (id, dig_id, month, model, mode, state, cost_micro_usd, called_at)
       SELECT ?1, ?2, ?3, ?4, ?5, 'pending', ?6 - dig.used, ?7
       FROM (SELECT coalesce(sum(cost_micro_usd), 0) AS used FROM ai_ledger WHERE dig_id = ?2) AS dig,
            (SELECT coalesce(sum(cost_micro_usd), 0) AS spent FROM ai_ledger WHERE month = ?3) AS month
       WHERE ?6 - dig.used > 0 AND month.spent + ?6 - dig.used <= ?8
       RETURNING cost_micro_usd`,
    )
    .bind(id, digId, month, request.model, request.mode, reserveOf(settings), at.toISOString(), capOf(settings)!)
    .first<{ cost_micro_usd: number }>()
  if (row !== null) return { id, price: priceOf(settings, request.model)!, held_micro_usd: row.cost_micro_usd }
  return reserveOf(settings) - (await spentOn(db, digId)) > 0 ? 'cap' : 'reserve'
}

/** Puts the real cost in place of what was held. */
export async function settle(db: Db, id: string, usage: ModelUsage, cost_micro_usd: number, request_id: string | null, at: Date): Promise<void> {
  await applyWrites(db, [
    updateRow(
      'ai_ledger',
      { id, state: 'pending' },
      {
        state: 'settled',
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
        cache_read_tokens: usage.cache_read_tokens,
        cache_write_tokens: usage.cache_write_tokens,
        web_searches: usage.web_searches,
        cost_micro_usd,
        request_id,
        settled_at: at.toISOString(),
      },
    ),
  ])
}
