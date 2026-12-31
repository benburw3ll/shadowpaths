// Asks, what was shown for each, saved presets and the owner's corrections to taste. No ADR names
// these four yet (issue #26): the open parts are JSON or rows, so another answer from the owner
// changes no column. ADRs 0007 and 0008 record them. FROZEN after wave 1.
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { ASK_PICK_ROLES, TASTE_VERDICTS } from '../../../shared/contracts/core.ts'
import { oneOf } from './helpers.ts'
import { parkingSpots, places } from './places.ts'
import { startPoints } from './walks.ts'

/** One request for a walk, as it was. `ask_json` is `Ask` of `src/shared/contracts/core.ts`. */
export const asks = sqliteTable(
  'asks',
  {
    id: text('id').primaryKey(),
    start_point_id: text('start_point_id')
      .notNull()
      .references(() => startPoints.id),
    ask_json: text('ask_json').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [index('asks_created_idx').on(t.created_at)],
)

/** Each place shown for an ask, with its role, its rank and why. `chosen_at` marks the one chosen. */
export const askPicks = sqliteTable(
  'ask_picks',
  {
    ask_id: text('ask_id')
      .notNull()
      .references(() => asks.id),
    place_id: text('place_id')
      .notNull()
      .references(() => places.id),
    parking_spot_id: text('parking_spot_id').references(() => parkingSpots.id),
    role: text('role', { enum: ASK_PICK_ROLES }).notNull(),
    rank: integer('rank').notNull(),
    drive_min: integer('drive_min'),
    reason_json: text('reason_json'),
    chosen_at: text('chosen_at'),
  },
  (t) => [primaryKey({ columns: [t.ask_id, t.place_id] }), check('ask_picks_role_check', oneOf(t.role, ASK_PICK_ROLES)), index('ask_picks_place_idx').on(t.place_id)],
)

/** A saved ask the owner fills the dials from with one tap. */
export const askPresets = sqliteTable('ask_presets', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ask_json: text('ask_json').notNull(),
  sort: integer('sort').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
})

/**
 * What the owner corrected on the taste page. `key` is a signal's key, such as `tag:ruins`.
 * Taste itself is worked out from the cards each time it is read; only corrections are stored.
 */
export const tasteCorrections = sqliteTable(
  'taste_corrections',
  {
    key: text('key').primaryKey(),
    verdict: text('verdict', { enum: TASTE_VERDICTS }).notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [check('taste_corrections_verdict_check', oneOf(t.verdict, TASTE_VERDICTS))],
)
