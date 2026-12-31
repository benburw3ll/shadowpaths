// What the open map and the land's record hold of the set dig's two new places (./index.ts), so a dig
// in `pnpm dev` goes through the real check: one passes it, and one has nowhere mapped to park.
import type { PlaceSpec } from '../sample-county/build.ts'

export const SET_DIG_SPECS: readonly PlaceSpec[] = [
  {
    n: 40,
    name: 'Placeholder Pump House',
    at: { lat: 30.62, lon: -39.71 },
    source: 'osm',
    tags: ['ruins'],
    land: 'state-forest',
    access: 'walkable',
    dogs: 'allowed',
    walk_m: 4800,
    spots: [{ kind: 'lot', reach: 'routed', north: -130, east: 80, walk: 170 }],
  },
  {
    n: 41,
    name: 'Imaginary Glass Works',
    at: { lat: 30.37, lon: -39.28 },
    source: 'osm',
    tags: ['ruins'],
    land: 'state-forest',
    access: 'walkable',
    dogs: 'allowed',
    walk_m: 1200,
  },
]
