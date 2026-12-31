// A small map drawn by hand for one test, in metres from one invented point. The ids are negative,
// which the open map never uses, so none of them names a real thing.
import type { LatLon } from '../../src/shared/contracts/core.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'
import { offsetBy } from './offset.ts'

/** Where every scene is: the middle of Sample County. */
export const HERE: LatLon = { lat: 30.5, lon: -39.5 }

/** Metres north, then metres east. */
export type At = readonly [north: number, east: number]

export const at = ([north, east]: At, from: LatLon = HERE): LatLon => offsetBy(from, { north, east })

type Tags = Record<string, string>

export const node = (id: number, where: At, tags: Tags): MapFeature => ({ ref: `node/-${id}`, tags, shape: { type: 'point', at: at(where) } })
export const way = (id: number, tags: Tags, ...along: At[]): MapFeature => ({ ref: `way/-${id}`, tags, shape: { type: 'line', along: along.map((point) => at(point)) } })
export const area = (id: number, tags: Tags, ...outline: At[]): MapFeature => ({ ref: `way/-${id}`, tags, shape: { type: 'area', outline: [...outline, outline[0]!].map((point) => at(point)) } })
/** A square of ground, so many metres each way from a middle. */
export const square = (id: number, tags: Tags, [north, east]: At, metres: number): MapFeature =>
  area(id, tags, [north - metres, east - metres], [north - metres, east + metres], [north + metres, east + metres], [north + metres, east - metres])

export const lot = (id: number, where: At, tags: Tags = {}): MapFeature => node(id, where, { amenity: 'parking', ...tags })
export const path = (id: number, ...along: At[]): MapFeature => way(id, { highway: 'path' }, ...along)
export const ruins = (tags: Tags = {}): MapFeature => node(1, [0, 0], { historic: 'ruins', name: 'Example Ruins', ...tags })
