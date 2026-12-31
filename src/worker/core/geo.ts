// Distances and boxes on the ground. Pure arithmetic, with no outside call. FROZEN after wave 1.
import type { LatLon } from '../../shared/contracts/core.ts'

const EARTH_RADIUS_M = 6_371_008.8
const M_PER_DEGREE = (Math.PI * EARTH_RADIUS_M) / 180
const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Metres between two points in a straight line over the ground. */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLat = radians(b.lat - a.lat)
  const dLon = radians(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

export interface Box {
  south: number
  west: number
  north: number
  east: number
}

/**
 * The box that holds every point within `metres` of this one. It is a first cut for an indexed
 * query: measure with `distanceM` after it. Not for points near a pole or the 180th meridian.
 */
export function boxAround(point: LatLon, metres: number): Box {
  const up = metres / M_PER_DEGREE
  // The box is widest in degrees at the edge nearer the pole.
  const across = metres / (M_PER_DEGREE * Math.max(0.01, Math.cos(radians(Math.min(89, Math.abs(point.lat) + up)))))
  return { south: point.lat - up, west: point.lon - across, north: point.lat + up, east: point.lon + across }
}

/** A point with fewer decimals: two is about a kilometre. Used before a start point is sent out. */
export function roundPoint(point: LatLon, decimals: number): LatLon {
  const by = 10 ** decimals
  return { lat: Math.round(point.lat * by) / by, lon: Math.round(point.lon * by) / by }
}

/**
 * Minutes of driving guessed from the straight line (docs/adr/0005, decision 1), rounded up:
 * km × detour ÷ km/h × 60. Whatever shows it says "about".
 */
export function estimateDriveMin(from: LatLon, to: LatLon, assume: { detour: number; kmh: number }): number {
  const km = distanceM(from, to) / 1000
  // Take off the noise of floating point, so an exact answer is not rounded up a minute.
  return Math.ceil(Number(((km * assume.detour * 60) / assume.kmh).toFixed(6)))
}
