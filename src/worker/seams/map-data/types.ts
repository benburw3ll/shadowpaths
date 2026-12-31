// The map-data seam (docs/adr/0004, decision 6): the open map around a few points. The check asks
// it for one place or for a dig's finds, and reads parking, ways, water, roads, rail lines and
// names from the answer. The check lane owns this folder.
import type { LatLon, RefPoint } from '../../../shared/contracts/core.ts'

/** One thing on the map, as the open map holds it: its tags are the map's own words. */
export interface MapFeature {
  /** The map's own id: `node/1`, `way/2` or `relation/3`. */
  ref: string
  tags: Readonly<Record<string, string>>
  shape: MapShape
}

/** A point, a line along its points, or an area inside its outline (the last point closes it). */
export type MapShape = { type: 'point'; at: LatLon } | { type: 'line'; along: readonly LatLon[] } | { type: 'area'; outline: readonly LatLon[] }

export interface MapDataSeam {
  /**
   * Everything on the map within `radius_m` of any of the points, in one query for all of them. It
   * throws when the service does not answer: the points are then "not checked", never "fine".
   */
  around(points: readonly RefPoint[], radius_m: number): Promise<MapFeature[]>
}
