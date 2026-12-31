// Drives with a guess to fall back on (docs/adr/0005, decision 1): one call to the service, and an
// estimate from the straight line for whatever it does not answer.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { estimateDriveMin } from '../../core/geo.ts'
import type { Drive, DriveTimeSeam } from '../../seams/drive-time/index.ts'

/**
 * The drives in the order asked, each marked with how it was worked out. With no `seam` no call is
 * made. `answered` is false when a call was made and failed: there is no second one.
 */
export async function drivesOrEstimates(seam: DriveTimeSeam | null, from: LatLon, to: readonly LatLon[], settings: Settings): Promise<{ drives: Drive[]; answered: boolean }> {
  const assume = { detour: settings['drive.estimate_detour'], kmh: settings['drive.estimate_kmh'] }
  const guess = (point: LatLon): Drive => ({ drive_min: estimateDriveMin(from, point, assume), drive_m: null, method: 'estimate' })
  if (seam === null || to.length === 0) return { drives: to.map(guess), answered: seam !== null }
  try {
    const found = await seam.matrix(from, to)
    return { drives: to.map((point, i) => found[i] ?? guess(point)), answered: true }
  } catch {
    return { drives: to.map(guess), answered: false }
  }
}
