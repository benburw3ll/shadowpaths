// What the open map and the land's record would hold about Sample County: the check's two outside
// services answer from this in `pnpm dev` and in tests. It is drawn from the invented places
// themselves (fixtures/sample-county/places.ts), so checking one of them finds what its row says:
// its parking, a way on foot as long as the row has it, a stream where a spot is cut off, and paths
// that add up to its walk. The set dig's new places (fixtures/digs) are on it too.
import { METRES_PER_DEGREE, type Offset, offsetBy } from './offset.ts'
import { SET_DIG_SPECS } from '../digs/places.ts'
import { PLACE_SPECS } from '../sample-county/places.ts'
import type { PlaceSpec, SpotSpec } from '../sample-county/build.ts'
import type { LatLon } from '../../src/shared/contracts/core.ts'
import type { DogRule } from '../../src/worker/features/check/dogs.ts'
import type { FakeLand } from '../../src/worker/seams/land-data/fake.ts'
import type { LandAccess } from '../../src/worker/seams/land-data/types.ts'
import type { MapFeature } from '../../src/worker/seams/map-data/types.ts'

export { offsetBy } from './offset.ts'

/** The invented state's dog rules, one row for each kind of land it has a rule for. */
export const DOG_RULES_ZZ: readonly DogRule[] = [
  { state: 'zz', land_kind: 'state-park', dogs: 'allowed', note: 'on a lead of 6 feet or less; a vehicle permit is needed', url: 'https://example.com/zz-parks/dogs/state-park' },
  { state: 'zz', land_kind: 'state-forest', dogs: 'allowed', note: 'on a lead', url: 'https://example.com/zz-parks/dogs/state-forest' },
  { state: 'zz', land_kind: 'state-wildlife-area', dogs: 'allowed', note: 'on a lead from 16 April to 14 July', url: 'https://example.com/zz-parks/dogs/state-wildlife-area' },
  { state: 'zz', land_kind: 'state-natural-area', dogs: 'banned', note: null, url: 'https://example.com/zz-parks/dogs/state-natural-area' },
]

/** The map's own word for each tag, as a feature of that kind carries it. */
const KIND_TAGS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  ruins: { historic: 'ruins' },
  abandoned: { abandoned: 'yes' },
  industrial: { man_made: 'kiln' },
  'rail-bed': { railway: 'abandoned' },
  'ghost-town': { 'abandoned:place': 'hamlet' },
  quirky: { man_made: 'tower' },
  cemetery: { historic: 'cemetery' },
  water: { historic: 'dam' },
}

const straight = (a: Offset, b: Offset) => Math.hypot(a.north - b.north, a.east - b.east)

/** A point beside the line `a`-`b` that makes the way through it `metres` long. */
function bend(a: Offset, b: Offset, metres: number): Offset[] {
  const gap = straight(a, b)
  if (metres <= gap + 1) return []
  const out = Math.sqrt((metres / 2) ** 2 - (gap / 2) ** 2)
  return [{ north: (a.north + b.north) / 2 - ((b.east - a.east) / gap) * out, east: (a.east + b.east) / 2 + ((b.north - a.north) / gap) * out }]
}

/** Which way the paths lead: away from the parking, and never over a stream. */
function openSide(spots: readonly SpotSpec[]): number {
  const cut = spots.filter((spot) => spot.reach === 'unknown')
  const [north, east] = (cut.length > 0 ? cut : spots).reduce(([n, e], spot) => [n + spot.north, e + spot.east], [0, 0])
  return north === 0 && east === 0 ? 0 : Math.atan2(-east!, -north!)
}

/** A path that folds back and forth beside the place until it is `metres` long. */
function foldedPath(metres: number, facing: number): Offset[] {
  const across = 200
  const folds = Math.max(1, Math.ceil(metres / across))
  const wide = metres / folds
  const step = Math.min(20, 300 / folds)
  const path: Offset[] = [{ north: 0, east: 0 }]
  for (let i = 1; i <= folds; i++) {
    const [ahead, beside] = [i * step, i % 2 === 0 ? 0 : Math.sqrt(wide ** 2 - step ** 2)]
    path.push({ north: ahead * Math.cos(facing) - beside * Math.sin(facing), east: ahead * Math.sin(facing) + beside * Math.cos(facing) })
  }
  return path
}

function featuresOf(spec: PlaceSpec): MapFeature[] {
  if (!spec.at) return []
  const { n, at, spots = [] } = spec
  const from = (offset: Offset) => offsetBy(at, offset)
  const line = (ref: string, tags: Record<string, string>, along: readonly Offset[]): MapFeature => ({ ref, tags, shape: { type: 'line', along: along.map(from) } })
  const point = (ref: string, tags: Record<string, string>, where: Offset): MapFeature => ({ ref, tags, shape: { type: 'point', at: from(where) } })
  const here = { north: 0, east: 0 }
  const features: MapFeature[] = []

  const kinds = Object.assign({}, ...(spec.tags ?? []).map((tag) => KIND_TAGS[tag] ?? {})) as Record<string, string>
  const rule = DOG_RULES_ZZ.find((row) => row.land_kind === spec.land)?.dogs ?? 'unknown'
  const dog = spec.dogs === undefined || spec.dogs === rule || spec.dogs === 'unknown' ? undefined : spec.dogs === 'banned' ? 'no' : spec.dogs_note === undefined ? 'yes' : 'leashed'
  features.push(point(`fixture-${n}`, { name: spec.name, ...kinds, ...(dog && { dog }) }, here))

  // A path made for walkers is what makes a public way walkable.
  const walkers: Record<string, string> = spec.land === 'public-way' ? { foot: 'designated' } : {}
  let approach = 0
  spots.forEach((spot, i) => {
    const ref = `fixture-${n}-${i + 1}`
    features.push(point(ref, { amenity: 'parking', ...(spot.kind === 'pull-off' ? { parking: 'layby' } : spot.kind === 'street' ? { parking: 'street_side' } : {}) }, spot))
    if (spot.reach === 'unknown') {
      // A stream between the two, halfway and square to the line that joins them.
      const middle = { north: spot.north / 2, east: spot.east / 2 }
      const away = straight(spot, here)
      const bank = (metres: number) => ({ north: middle.north - (spot.east / away) * metres, east: middle.east + (spot.north / away) * metres })
      features.push(line(`${ref}-stream`, { waterway: 'stream' }, [bank(-1500), bank(1500)]))
      return
    }
    const gate = spot.way_in
    const before = gate ? straight(spot, gate) : 0
    const last = gate ?? spot
    const walk = spot.walk ?? straight(spot, here)
    features.push(line(`${ref}-path`, { highway: 'path', ...walkers }, [spot, ...(gate ? [gate] : []), ...bend(last, here, walk - before), here]))
    if (gate) features.push(point(`${ref}-gate`, { barrier: 'entrance' }, gate))
    approach += walk
  })
  const rest = (spec.walk_m ?? 0) - approach
  if (rest > 0) features.push(line(`fixture-${n}-paths`, { highway: 'path', ...walkers }, foldedPath(rest, openSide(spots))))
  // The road that the place is looked at from, across from its parking.
  if (spec.access === 'view-only') features.push(line(`fixture-${n}-road`, { highway: 'residential', name: 'Example Street' }, [{ north: 35, east: -600 }, { north: 35, east: 600 }]))
  return features
}

/** Everywhere that the map and the land's record know of: the places, and what the set dig finds. */
const mapped = (): readonly PlaceSpec[] => [...PLACE_SPECS, ...SET_DIG_SPECS]

/** The border of the invented state, which is the whole region. */
const STATE: MapFeature = {
  ref: 'fixture-state',
  tags: { boundary: 'administrative', admin_level: '4', 'ISO3166-2': 'US-ZZ', name: 'Sample State' },
  shape: {
    type: 'area',
    outline: [
      { lat: 30, lon: -40 },
      { lat: 31, lon: -40 },
      { lat: 31, lon: -39 },
      { lat: 30, lon: -39 },
      { lat: 30, lon: -40 },
    ],
  },
}

let map: MapFeature[] | undefined
/** Everything the open map holds of the region. */
export function sampleMap(): readonly MapFeature[] {
  return (map ??= [STATE, ...mapped().flatMap(featuresOf)])
}

/** What the land's record says for a place's row. Land that is private, or nobody's, has no record. */
function landAccess(spec: PlaceSpec): LandAccess | null {
  if (spec.land === undefined || spec.land === 'public-way' || spec.access_by !== undefined) return null
  return spec.access === 'walkable' ? 'open' : spec.access === 'private' ? 'closed' : null
}

/** Every unit of public land in the region, one round each place that stands on some. */
export function sampleLand(): FakeLand[] {
  return mapped().flatMap((spec) => {
    const access = landAccess(spec)
    return access === null || !spec.at ? [] : [landRound(spec.at, 1100, { name: `${spec.name} land`, ref: `fixture-${spec.n}`, land_kind: spec.land!, access })]
  })
}

/** A square unit of land, reaching so many metres each way from a point. */
export function landRound(at: LatLon, metres: number, unit: Partial<FakeLand['unit']> = {}): FakeLand {
  const north = metres / METRES_PER_DEGREE
  const east = offsetBy(at, { north: 0, east: metres }).lon - at.lon
  return {
    unit: { source: 'padus', ref: 'unit-1', name: 'Example Unit', manager: null, land_kind: 'state-forest', access: 'open', access_by_kind: false, url: 'https://example.com/padus', ...unit },
    box: { south: at.lat - north, north: at.lat + north, west: at.lon - east, east: at.lon + east },
  }
}
