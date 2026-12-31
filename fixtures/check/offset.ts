// Points of the invented region by their distance from another, so a test reads in metres and holds
// no coordinates of its own.
import type { LatLon } from '../../src/shared/contracts/core.ts'

/** Metres north and east of a point. */
export interface Offset {
  north: number
  east: number
}

export const METRES_PER_DEGREE = 111_195

export function offsetBy(from: LatLon, { north, east }: Offset): LatLon {
  const round = (degrees: number) => Math.round(degrees * 1e7) / 1e7
  return { lat: round(from.lat + north / METRES_PER_DEGREE), lon: round(from.lon + east / (METRES_PER_DEGREE * Math.cos((from.lat * Math.PI) / 180))) }
}
