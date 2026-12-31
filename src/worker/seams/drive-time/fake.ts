// The drive-time service's fake, for tests and `pnpm dev`. FROZEN after wave 1.
//
// Minutes come from the straight line by the formula of docs/adr/0005, decision 1, so the same
// input always gives the same answer. The invented region has no roads: nothing here is real.
import type { LatLon } from '../../../shared/contracts/core.ts'
import { distanceM, estimateDriveMin } from '../../core/geo.ts'
import type { Drive, DriveTimeSeam, FootRoute } from './types.ts'

export interface FakeDriveTimeOptions {
  /** Answers for ways on foot, looked at first. Null: there is no way. Undefined: work it out. */
  onFoot?: (from: LatLon, to: LatLon) => FootRoute | null | undefined
  /** Makes every call fail, as when the service is down or over its quota. */
  down?: boolean
  /** The formula's two numbers. The defaults are those of `src/shared/settings/drive.ts`. */
  detour?: number
  kmh?: number
}

/** The fake, with a count of the calls made to it. */
export interface FakeDriveTime extends DriveTimeSeam {
  readonly calls: { matrix: number; footRoute: number }
}

export function fakeDriveTime(options: FakeDriveTimeOptions = {}): FakeDriveTime {
  const { detour = 1.3, kmh = 65 } = options
  const calls = { matrix: 0, footRoute: 0 }
  const answering = () => {
    if (options.down) throw new Error('the fake drive-time service is down')
  }
  return {
    calls,
    async matrix(origin, destinations): Promise<(Drive | null)[]> {
      calls.matrix++
      answering()
      return destinations.map((to) => ({ drive_min: estimateDriveMin(origin, to, { detour, kmh }), drive_m: Math.round(distanceM(origin, to) * detour), method: 'routed' }))
    },
    async footRoute(from, to): Promise<FootRoute | null> {
      calls.footRoute++
      answering()
      const set = options.onFoot?.(from, to)
      return set === undefined ? { walk_m: Math.round(distanceM(from, to) * detour) } : set
    },
  }
}
