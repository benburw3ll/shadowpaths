// The place list: places, parking spots, tags, sources and the history of every fact.
// `docs/adr/0003-place-model.md`, decisions 2 to 5, column for column. FROZEN after wave 1.
import { sql } from 'drizzle-orm'
import { type AnySQLiteColumn, check, index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import {
  ACCESS_VALUES,
  CHECK_FACTS,
  DOGS_VALUES,
  ISOLATED_CARDS,
  ISOLATED_GUESSES,
  LAND_KINDS,
  PARKING_KINDS,
  PARKING_STATES,
  PLACE_STATES,
  REACH_VALUES,
  RETIRED_REASONS,
  TAG_ADDED_BY,
} from '../../../shared/contracts/core.ts'
import { type YesNo, oneOf, oneOfOrNull, yesNo } from './helpers.ts'

/** One row is one spot worth walking or looking at. */
export const places = sqliteTable(
  'places',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    summary: text('summary'),
    lat: real('lat'),
    lon: real('lon'),
    state: text('state', { enum: PLACE_STATES }).notNull(),
    retired_reason: text('retired_reason', { enum: RETIRED_REASONS }),
    merged_into_id: text('merged_into_id').references((): AnySQLiteColumn => places.id),
    access: text('access', { enum: ACCESS_VALUES }).notNull().default('unknown'),
    access_source: text('access_source'),
    access_checked_at: text('access_checked_at'),
    dogs: text('dogs', { enum: DOGS_VALUES }).notNull().default('unknown'),
    dogs_source: text('dogs_source'),
    dogs_checked_at: text('dogs_checked_at'),
    dogs_note: text('dogs_note'),
    land_kind: text('land_kind', { enum: LAND_KINDS }),
    walk_m: integer('walk_m'),
    walk_m_source: text('walk_m_source'),
    isolated_guess: text('isolated_guess', { enum: ISOLATED_GUESSES }).notNull().default('unknown'),
    isolated_cards: text('isolated_cards', { enum: ISOLATED_CARDS }),
    standout: integer('standout').$type<YesNo>().notNull().default(0),
    source: text('source').notNull(),
    source_ref: text('source_ref'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [
    check('places_state_check', oneOf(t.state, PLACE_STATES)),
    check('places_retired_reason_check', oneOfOrNull(t.retired_reason, RETIRED_REASONS)),
    check('places_access_check', oneOf(t.access, ACCESS_VALUES)),
    check('places_dogs_check', oneOf(t.dogs, DOGS_VALUES)),
    check('places_land_kind_check', oneOfOrNull(t.land_kind, LAND_KINDS)),
    check('places_isolated_guess_check', oneOf(t.isolated_guess, ISOLATED_GUESSES)),
    check('places_isolated_cards_check', oneOfOrNull(t.isolated_cards, ISOLATED_CARDS)),
    check('places_standout_check', yesNo(t.standout)),
    // `retired_reason` is set exactly when the state is `retired`.
    check('places_retired_pair_check', sql`(${t.state} = 'retired') = (${t.retired_reason} IS NOT NULL)`),
    // `merged_into_id` is set exactly when the reason is `duplicate`.
    check('places_merged_pair_check', sql`(${t.retired_reason} IS 'duplicate') = (${t.merged_into_id} IS NOT NULL)`),
    // A location is both numbers or neither; empty while `unlocated`, and never empty otherwise
    // except on a row that was retired from there.
    check('places_lat_lon_pair_check', sql`(${t.lat} IS NULL) = (${t.lon} IS NULL)`),
    check('places_unlocated_check', sql`${t.state} <> 'unlocated' OR ${t.lat} IS NULL`),
    check('places_located_check', sql`${t.state} IN ('unlocated', 'retired') OR ${t.lat} IS NOT NULL`),
    check('places_lat_range_check', sql`${t.lat} IS NULL OR (${t.lat} >= -90 AND ${t.lat} <= 90)`),
    check('places_lon_range_check', sql`${t.lon} IS NULL OR (${t.lon} >= -180 AND ${t.lon} <= 180)`),
    // How much walking a place holds is never less than 200 m (decision 11).
    check('places_walk_m_check', sql`${t.walk_m} IS NULL OR ${t.walk_m} >= 200`),
    index('places_state_idx').on(t.state),
    index('places_source_idx').on(t.source, t.source_ref),
    index('places_lat_lon_idx').on(t.lat, t.lon),
  ],
)

/** One row is one pin where the car goes. A spot belongs to one place. */
export const parkingSpots = sqliteTable(
  'parking_spots',
  {
    id: text('id').primaryKey(),
    place_id: text('place_id')
      .notNull()
      .references(() => places.id),
    lat: real('lat').notNull(),
    lon: real('lon').notNull(),
    kind: text('kind', { enum: PARKING_KINDS }).notNull(),
    state: text('state', { enum: PARKING_STATES }).notNull().default('ok'),
    reach: text('reach', { enum: REACH_VALUES }).notNull().default('unknown'),
    walk_to_place_m: integer('walk_to_place_m'),
    entrance_lat: real('entrance_lat'),
    entrance_lon: real('entrance_lon'),
    entrance_note: text('entrance_note'),
    preferred: integer('preferred').$type<YesNo>().notNull().default(0),
    note: text('note'),
    source: text('source').notNull(),
    source_ref: text('source_ref'),
    checked_at: text('checked_at').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => [
    check('parking_spots_kind_check', oneOf(t.kind, PARKING_KINDS)),
    check('parking_spots_state_check', oneOf(t.state, PARKING_STATES)),
    check('parking_spots_reach_check', oneOf(t.reach, REACH_VALUES)),
    check('parking_spots_preferred_check', yesNo(t.preferred)),
    // The walk's length is empty while the reach is `unknown`.
    check('parking_spots_walk_check', sql`${t.reach} <> 'unknown' OR ${t.walk_to_place_m} IS NULL`),
    check('parking_spots_entrance_pair_check', sql`(${t.entrance_lat} IS NULL) = (${t.entrance_lon} IS NULL)`),
    check('parking_spots_lat_range_check', sql`${t.lat} >= -90 AND ${t.lat} <= 90`),
    check('parking_spots_lon_range_check', sql`${t.lon} >= -180 AND ${t.lon} <= 180`),
    // The EXISTS of the pick rule reads this one.
    index('parking_spots_place_idx').on(t.place_id, t.state, t.reach),
  ],
)

/** The kinds of place the owner filters on. They are rows, never code. */
export const tags = sqliteTable(
  'tags',
  {
    slug: text('slug').primaryKey(),
    label: text('label').notNull(),
    sort: integer('sort').notNull(),
    active: integer('active').$type<YesNo>().notNull().default(1),
    added_by: text('added_by', { enum: TAG_ADDED_BY }).notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [check('tags_active_check', yesNo(t.active)), check('tags_added_by_check', oneOf(t.added_by, TAG_ADDED_BY))],
)

export const placeTags = sqliteTable(
  'place_tags',
  {
    place_id: text('place_id')
      .notNull()
      .references(() => places.id),
    tag_slug: text('tag_slug')
      .notNull()
      .references(() => tags.slug),
    source: text('source').notNull(),
    created_at: text('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.place_id, t.tag_slug] }), index('place_tags_tag_idx').on(t.tag_slug, t.place_id)],
)

/** Which sources know a place. One record of a source can never become two places. */
export const placeSources = sqliteTable(
  'place_sources',
  {
    source: text('source').notNull(),
    source_ref: text('source_ref').notNull(),
    place_id: text('place_id')
      .notNull()
      .references(() => places.id),
    name: text('name'),
    url: text('url'),
    first_seen_at: text('first_seen_at').notNull(),
    last_seen_at: text('last_seen_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.source_ref] }), index('place_sources_place_idx').on(t.place_id)],
)

/** The history of every fact. It is only ever added to (hard rule 7). */
export const checks = sqliteTable(
  'checks',
  {
    id: text('id').primaryKey(),
    place_id: text('place_id')
      .notNull()
      .references(() => places.id),
    parking_spot_id: text('parking_spot_id').references(() => parkingSpots.id),
    fact: text('fact', { enum: CHECK_FACTS }).notNull(),
    value: text('value').notNull(),
    source: text('source').notNull(),
    evidence_url: text('evidence_url'),
    evidence_note: text('evidence_note'),
    checked_at: text('checked_at').notNull(),
  },
  (t) => [
    check('checks_fact_check', oneOf(t.fact, CHECK_FACTS)),
    index('checks_place_idx').on(t.place_id, t.fact, t.checked_at),
    index('checks_parking_spot_idx').on(t.parking_spot_id),
  ],
)
