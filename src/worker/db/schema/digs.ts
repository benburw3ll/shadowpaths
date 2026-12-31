// A dig, what it found and what it cost. `docs/adr/0006-the-dig.md`, decisions 5 and 10.
// FROZEN after wave 1.
import { sql } from 'drizzle-orm'
import { check, index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { AI_LEDGER_STATES, AI_MODES, DIG_FIND_OUTCOMES, DIG_STATUSES } from '../../../shared/contracts/core.ts'
import { asks } from './asks.ts'
import { oneOf } from './helpers.ts'
import { places } from './places.ts'

/**
 * One AI research run, started by the owner's press for one ask. `ask_json` is the ask as it was
 * and `region_json` the rough box that was sent. `ask_id` is the stored ask the press came from,
 * when there was one, so the result's "Ask again" can open it. It is the one column here that
 * ADR 0006 does not list.
 */
export const digs = sqliteTable(
  'digs',
  {
    id: text('id').primaryKey(),
    ask_id: text('ask_id').references(() => asks.id),
    ask_json: text('ask_json').notNull(),
    region_json: text('region_json').notNull(),
    status: text('status', { enum: DIG_STATUSES }).notNull(),
    fail_reason: text('fail_reason'),
    mode: text('mode', { enum: AI_MODES }).notNull(),
    model: text('model').notNull(),
    searches: integer('searches'),
    fetches: integer('fetches'),
    cost_micro_usd: integer('cost_micro_usd'),
    created_at: text('created_at').notNull(),
    started_at: text('started_at'),
    finished_at: text('finished_at'),
  },
  (t) => [
    check('digs_status_check', oneOf(t.status, DIG_STATUSES)),
    check('digs_mode_check', oneOf(t.mode, AI_MODES)),
    index('digs_status_idx').on(t.status),
    index('digs_created_idx').on(t.created_at),
  ],
)

/**
 * Every find a dig returned, with what became of it. A dropped find stays here as the record of
 * what the dig returned; no screen lists it (hard rule 7).
 */
export const digFinds = sqliteTable(
  'dig_finds',
  {
    id: text('id').primaryKey(),
    dig_id: text('dig_id')
      .notNull()
      .references(() => digs.id),
    name: text('name').notNull(),
    what_is_there: text('what_is_there'),
    lat: real('lat'),
    lon: real('lon'),
    claims_json: text('claims_json'),
    pages_json: text('pages_json').notNull(),
    outcome: text('outcome', { enum: DIG_FIND_OUTCOMES }).notNull(),
    reason: text('reason'),
    place_id: text('place_id').references(() => places.id),
    created_at: text('created_at').notNull(),
  },
  (t) => [check('dig_finds_outcome_check', oneOf(t.outcome, DIG_FIND_OUTCOMES)), index('dig_finds_dig_idx').on(t.dig_id)],
)

/**
 * Every model request, written down before it is sent and settled after. While `pending`,
 * `cost_micro_usd` is the reserve; once `settled`, the real cost, rounded up.
 */
export const aiLedger = sqliteTable(
  'ai_ledger',
  {
    id: text('id').primaryKey(),
    dig_id: text('dig_id')
      .notNull()
      .references(() => digs.id),
    month: text('month').notNull(),
    model: text('model').notNull(),
    mode: text('mode', { enum: AI_MODES }).notNull(),
    state: text('state', { enum: AI_LEDGER_STATES }).notNull(),
    input_tokens: integer('input_tokens'),
    output_tokens: integer('output_tokens'),
    cache_read_tokens: integer('cache_read_tokens'),
    cache_write_tokens: integer('cache_write_tokens'),
    web_searches: integer('web_searches'),
    cost_micro_usd: integer('cost_micro_usd').notNull(),
    request_id: text('request_id'),
    called_at: text('called_at'),
    settled_at: text('settled_at'),
  },
  (t) => [
    check('ai_ledger_mode_check', oneOf(t.mode, AI_MODES)),
    check('ai_ledger_state_check', oneOf(t.state, AI_LEDGER_STATES)),
    check('ai_ledger_month_check', sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'`),
    check('ai_ledger_cost_check', sql`${t.cost_micro_usd} >= 0`),
    index('ai_ledger_month_idx').on(t.month),
    index('ai_ledger_dig_idx').on(t.dig_id),
  ],
)
