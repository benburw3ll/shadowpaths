// The land-data seam (docs/adr/0004, decisions 1 and 6): the units of public land at a point, with
// who manages each and whether it is open. The check lane owns this folder.
import type { LandKind, LatLon } from '../../../shared/contracts/core.ts'

/** The land source's public access field, in our words. */
export type LandAccess = 'open' | 'restricted' | 'closed' | 'unknown'

export interface LandUnit {
  /** The source key: `padus`, or a state agency's such as `zz-parks`. */
  source: string
  /** The source's own id for the unit. */
  ref: string
  name: string
  manager: string | null
  land_kind: LandKind
  access: LandAccess
  /** True when the access was set by the kind of land and not looked at for this unit. */
  access_by_kind: boolean
  /** The page or record that says so. */
  url: string | null
}

export interface LandDataSeam {
  /**
   * The units of public land a point lies in, one query for each call. None means "not known to be
   * public", never "open". It throws when the service does not answer.
   */
  unitsAt(point: LatLon): Promise<LandUnit[]>
  /**
   * The units with a piece of land that holds the whole straight line between two points, one query
   * for each call. It throws when the service does not answer.
   */
  unitsAlong(from: LatLon, to: LatLon): Promise<LandUnit[]>
}
