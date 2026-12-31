// What other features ask of drive times (docs/adr/0005, decision 1).
import type { DriveMinutes, LatLon, RefPoint } from '../../../shared/contracts/core.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'
import { type DriveTimeSeam, driveServiceOf } from '../../seams/drive-time/index.ts'
import { drivesOrEstimates } from './estimate.ts'

export { driveStatus } from './batch.ts'

/**
 * Minutes of driving from a start point to points that are not parking spots yet, in the same
 * order, in one call to the service for all of them. It writes nothing. A point the service has no
 * answer for gets an estimate, marked as one. Null when there is no such start point.
 */
export async function driveMinutesFor(
  env: Env,
  startPointId: string,
  points: readonly RefPoint[],
  seam: DriveTimeSeam | null = driveServiceOf(env),
): Promise<DriveMinutes[] | null> {
  const start = await env.DB.prepare('SELECT lat, lon FROM start_points WHERE id = ?').bind(startPointId).first<LatLon>()
  if (start === null) return null
  const { drives } = await drivesOrEstimates(seam, start, points, await loadSettings(env.DB))
  return drives.map((drive, i) => ({ ref: points[i]!.ref, ...drive }))
}
