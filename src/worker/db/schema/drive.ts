// Drive times, worked out once and stored. `docs/adr/0005-drive-time-map-and-address-lookup.md`,
// decision 3. FROZEN after wave 1.
import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { DRIVE_METHODS } from '../../../shared/contracts/core.ts'
import { oneOf } from './helpers.ts'
import { parkingSpots } from './places.ts'
import { startPoints } from './walks.ts'

/** One row for each pair of start point and usable parking spot. The drive ends at the spot. */
export const driveTimes = sqliteTable(
  'drive_times',
  {
    start_point_id: text('start_point_id')
      .notNull()
      .references(() => startPoints.id),
    parking_spot_id: text('parking_spot_id')
      .notNull()
      .references(() => parkingSpots.id),
    drive_min: integer('drive_min').notNull(),
    drive_m: integer('drive_m'),
    method: text('method', { enum: DRIVE_METHODS }).notNull(),
    computed_at: text('computed_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.start_point_id, t.parking_spot_id] }),
    check('drive_times_method_check', oneOf(t.method, DRIVE_METHODS)),
    check('drive_times_drive_min_check', sql`${t.drive_min} >= 0`),
    // Metres by road are empty for an estimate.
    check('drive_times_estimate_check', sql`${t.method} = 'routed' OR ${t.drive_m} IS NULL`),
    // An ask reads the band with this one.
    index('drive_times_band_idx').on(t.start_point_id, t.drive_min),
    index('drive_times_spot_idx').on(t.parking_spot_id),
  ],
)
