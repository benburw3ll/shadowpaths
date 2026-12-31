// Working out the drives from a start point to every parking spot in reach, a batch at a time
// (docs/adr/0005, decision 1). Each is worked out once and stored; an estimate is tried again.
//
// A Worker request has 10 ms of CPU, so the database does the choosing: a batch carries only the
// spots it works out, and their rows go back in one statement.
import type { DriveBatchAnswer, DriveBatchRequest, DriveStatusAnswer } from '../../../shared/contracts/drive.ts'
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { boxAround } from '../../core/geo.ts'
import { USABLE_SPOT_SQL } from '../../core/pickable.ts'
import type { Db, SqlValue } from '../../core/writes.ts'
import { notFound } from '../../lib/errors.ts'
import type { DriveTimeSeam } from '../../seams/drive-time/index.ts'
import { drivesOrEstimates } from './estimate.ts'

/** No road is this fast in a straight line, so a spot further than this for each minute is in no ask. */
const FAR_KM_PER_MIN = 1.9

/**
 * The usable spots in reach of a start point, each with its drive when it has one. The reach is the
 * circle inside the box: near enough for a cut this rough, and only arithmetic for the database.
 */
const SPOTS_IN_REACH_SQL = `FROM parking_spots s
  LEFT JOIN drive_times d ON d.start_point_id = ?1 AND d.parking_spot_id = s.id
  WHERE ${USABLE_SPOT_SQL}
    AND ((s.lat - ?2) / ?3) * ((s.lat - ?2) / ?3) + ((s.lon - ?4) / ?5) * ((s.lon - ?4) / ?5) <= 1`

interface Origin {
  start: LatLon
  /** The first five values of every query here. */
  reach: SqlValue[]
}

async function originOf(db: Db, startPointId: string, settings: Settings): Promise<Origin> {
  const start = await db.prepare('SELECT lat, lon FROM start_points WHERE id = ? AND active = 1').bind(startPointId).first<LatLon>()
  if (start === null) throw notFound('That start point is no longer in use.')
  const metres = (settings['ask.max_drive_min'] + settings['ask.flex_accept_min']) * FAR_KM_PER_MIN * 1000
  const box = boxAround(start, metres)
  return { start, reach: [startPointId, start.lat, box.north - start.lat, start.lon, box.east - start.lon] }
}

type Counts = Omit<DriveStatusAnswer, 'service'>

async function countsOf(db: Db, { reach }: Origin): Promise<Counts> {
  const counts = await db
    .prepare(`SELECT COALESCE(SUM(d.method = 'routed'), 0) AS routed, COALESCE(SUM(d.method = 'estimate'), 0) AS estimated, COALESCE(SUM(d.method IS NULL), 0) AS todo ${SPOTS_IN_REACH_SQL}`)
    .bind(...reach)
    .first<Counts>()
  return counts!
}

export async function driveStatus(db: Db, startPointId: string, settings: Settings): Promise<Counts> {
  return countsOf(db, await originOf(db, startPointId, settings))
}

/** Works out the next lot: spots with no drive first, then the oldest estimates. */
export async function runDriveBatch(db: Db, request: DriveBatchRequest, settings: Settings, seam: DriveTimeSeam | null): Promise<DriveBatchAnswer> {
  const asking = request.estimate_only ? null : seam
  const origin = await originOf(db, request.start_point_id, settings)
  const { results: spots } = await db
    .prepare(`SELECT s.id, s.lat, s.lon, d.method ${SPOTS_IN_REACH_SQL} AND (d.method IS NULL${asking ? " OR d.method = 'estimate'" : ''}) ORDER BY d.method IS NOT NULL, d.computed_at, s.id LIMIT ?6`)
    .bind(...origin.reach, settings['drive.batch_size'])
    .all<LatLon & { id: string; method: string | null }>()

  const { drives, answered } = await drivesOrEstimates(asking, origin.start, spots, settings)
  if (spots.length > 0) {
    const rows = drives.map((drive, i) => [spots[i]!.id, drive.drive_min, drive.drive_m, drive.method])
    // An estimate never takes the place of a time by road that another run has just written.
    await db
      .prepare(
        `INSERT INTO drive_times (start_point_id, parking_spot_id, drive_min, drive_m, method, computed_at)
         SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, ?2 FROM json_each(?3) WHERE true
         ON CONFLICT (start_point_id, parking_spot_id) DO UPDATE
         SET drive_min = excluded.drive_min, drive_m = excluded.drive_m, method = excluded.method, computed_at = excluded.computed_at
         WHERE excluded.method = 'routed' OR drive_times.method = 'estimate'`,
      )
      .bind(request.start_point_id, new Date().toISOString(), JSON.stringify(rows))
      .run()
  }
  const { estimated, todo } = await countsOf(db, origin)
  return {
    done: drives.filter((drive, i) => drive.method === 'routed' || spots[i]!.method === null).length,
    left: asking && answered ? todo + estimated : todo,
    service: seam === null ? 'off' : asking && answered ? 'up' : 'down',
  }
}
