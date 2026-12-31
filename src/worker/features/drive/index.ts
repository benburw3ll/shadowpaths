// What other features ask of drive times. A stub from wave 1 with its final names and types: the
// drive-time lane fills in what is behind them (docs/adr/0005, decision 1).
import type { DriveMinutes, LatLon, RefPoint } from '../../../shared/contracts/core.ts'
import { estimateDriveMin } from '../../core/geo.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'

/**
 * Minutes of driving from a start point to points that are not parking spots yet, in the same
 * order, in one call to the service for all of them. It writes nothing. Null when there is no such
 * start point.
 *
 * The stub answers with estimates from the straight line, marked as estimates.
 */
export async function driveMinutesFor(env: Env, startPointId: string, points: readonly RefPoint[]): Promise<DriveMinutes[] | null> {
  const start = await env.DB.prepare('SELECT lat, lon FROM start_points WHERE id = ?').bind(startPointId).first<LatLon>()
  if (start === null) return null
  const settings = await loadSettings(env.DB)
  const assume = { detour: settings['drive.estimate_detour'], kmh: settings['drive.estimate_kmh'] }
  return points.map((point) => ({ ref: point.ref, drive_min: estimateDriveMin(start, point, assume), drive_m: null, method: 'estimate' }))
}
