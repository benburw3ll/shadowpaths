// Start points, walks and cards. `docs/adr/0003-place-model.md`, decisions 6 and 7. FROZEN after wave 1.
import { sql } from 'drizzle-orm'
import { check, index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { CARD_PARKING, CARD_PEOPLE, RATINGS, START_POINT_KINDS, WALK_ORIGINS } from '../../../shared/contracts/core.ts'
import { type YesNo, oneOf, oneOfOrNull, yesNo, yesNoOrNull } from './helpers.ts'
import { parkingSpots, places } from './places.ts'

/**
 * Where drive times are measured from. Home is the one row with `kind` `home` and `active` 1.
 * Moving Home adds a row and turns the old one off. A start point is never in git, a log, a web
 * address or an error message.
 */
export const startPoints = sqliteTable(
  'start_points',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: START_POINT_KINDS }).notNull(),
    label: text('label').notNull(),
    address_text: text('address_text'),
    lat: real('lat').notNull(),
    lon: real('lon').notNull(),
    active: integer('active').$type<YesNo>().notNull().default(1),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    check('start_points_kind_check', oneOf(t.kind, START_POINT_KINDS)),
    check('start_points_active_check', yesNo(t.active)),
    check('start_points_lat_range_check', sql`${t.lat} >= -90 AND ${t.lat} <= 90`),
    check('start_points_lon_range_check', sql`${t.lon} >= -180 AND ${t.lon} <= 180`),
    // Only one active Home, ever.
    uniqueIndex('start_points_one_home_idx')
      .on(t.kind)
      .where(sql`${t.kind} = 'home' AND ${t.active} = 1`),
  ],
)

/** One row for one visit. A place is walked when at least one row points at it. */
export const walks = sqliteTable(
  'walks',
  {
    id: text('id').primaryKey(),
    place_id: text('place_id').references(() => places.id),
    parking_spot_id: text('parking_spot_id').references(() => parkingSpots.id),
    walked_on: text('walked_on'),
    origin: text('origin', { enum: WALK_ORIGINS }).notNull(),
    memo: text('memo'),
    created_at: text('created_at').notNull(),
  },
  (t) => [
    check('walks_origin_check', oneOf(t.origin, WALK_ORIGINS)),
    // Only a seed record may lack its day or its place.
    check('walks_day_check', sql`${t.origin} = 'seed' OR ${t.walked_on} IS NOT NULL`),
    check('walks_place_check', sql`${t.origin} = 'seed' OR ${t.place_id} IS NOT NULL`),
    // A walk with no place keeps its own words on what the walk was.
    check('walks_memo_check', sql`${t.place_id} IS NOT NULL OR ${t.memo} IS NOT NULL`),
    check('walks_walked_on_check', sql`${t.walked_on} IS NULL OR ${t.walked_on} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
    index('walks_place_idx').on(t.place_id),
    index('walks_walked_on_idx').on(t.walked_on),
  ],
)

/** The short form filled in after a walk: at most one for a walk. No model ever reads `note`. */
export const cards = sqliteTable(
  'cards',
  {
    walk_id: text('walk_id')
      .primaryKey()
      .references(() => walks.id),
    rating: text('rating', { enum: RATINGS }).notNull(),
    parking: text('parking', { enum: CARD_PARKING }),
    people: text('people', { enum: CARD_PEOPLE }),
    access_problem: integer('access_problem').$type<YesNo>(),
    would_come_back: integer('would_come_back').$type<YesNo>(),
    note: text('note'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [
    check('cards_rating_check', oneOf(t.rating, RATINGS)),
    check('cards_parking_check', oneOfOrNull(t.parking, CARD_PARKING)),
    check('cards_people_check', oneOfOrNull(t.people, CARD_PEOPLE)),
    check('cards_access_problem_check', yesNoOrNull(t.access_problem)),
    check('cards_would_come_back_check', yesNoOrNull(t.would_come_back)),
  ],
)
