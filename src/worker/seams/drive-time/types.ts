// The drive-time seam (docs/adr/0005, decisions 1 and 8): minutes and metres from one origin to
// many parking spots, and a way on foot between two points. The rest of the app talks to this and
// never to a service. FROZEN after wave 1.
import type { DriveMethod, LatLon } from '../../../shared/contracts/core.ts'

/** The drive to one point. Minutes are whole and rounded up; there is no traffic in them. */
export interface Drive {
  drive_min: number
  /** Metres by road. Null for an estimate. */
  drive_m: number | null
  /** An estimate is always marked "about" on a screen. */
  method: DriveMethod
}

/** A way a person may walk between two points. */
export interface FootRoute {
  walk_m: number
}

export interface DriveTimeSeam {
  /**
   * The drives from one origin to many points, in one call to the service and in the same order.
   * Null for a point no road reaches. It throws when the service is down, slow or over its quota:
   * the caller writes estimates and makes no second call.
   */
  matrix(origin: LatLon, destinations: readonly LatLon[]): Promise<(Drive | null)[]>
  /** The way on foot from one point to another, or null when there is none. One call each time. */
  footRoute(from: LatLon, to: LatLon): Promise<FootRoute | null>
}
