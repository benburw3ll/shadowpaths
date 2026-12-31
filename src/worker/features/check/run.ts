// The check in the Worker: it reads the map and the land's record for one place or for a dig's
// finds, judges them by the recipe (./recipe.ts), and asks the walking service about the spots it
// would count. The outside services are handed in, so a test hands in their fakes.
//
// Calls are few on purpose: one map query for all the points together, asked once more when it
// fails, and for each point one land query and at most two walking checks (docs/adr/0006, decision
// 9). A service that does not answer leaves a point "not checked", never "fine".
import { type AssessPoint, type Assessment, type CheckResult, LACKS, type LatLon, type StateKey } from '../../../shared/contracts/core.ts'
import { boxAround, distanceM } from '../../core/geo.ts'
import { type PlaceDraft, type SpotRow, changePlace, describePlace, lacksOf, loadPlace, putSpot, setFact } from '../../core/places.ts'
import type { Db } from '../../core/writes.ts'
import type { DriveTimeSeam } from '../../seams/drive-time/types.ts'
import type { LandDataSeam, LandUnit } from '../../seams/land-data/types.ts'
import type { MapDataSeam, MapFeature } from '../../seams/map-data/types.ts'
import { aroundOf, isCut, mapPage, stateAt } from './around.ts'
import type { DogRule } from './dogs.ts'
import type { KindRow } from './kinds.ts'
import { type SpotFound, nearestPart } from './parking.ts'
import { type Found, type Judged, type Rules, type Subject, finish, judge, lacksOfFound } from './recipe.ts'

/** What the check needs from outside itself. */
export interface CheckParts {
  map: MapDataSeam
  land: LandDataSeam
  foot: Pick<DriveTimeSeam, 'footRoute'>
  /** Waits before the map is asked again. */
  pause: (ms: number) => Promise<void>
  settings: { states: readonly StateKey[]; parking_search_m: number; parking_walk_max_m: number; view_only_max_m: number }
  kinds: readonly KindRow[]
  dogs: readonly DogRule[]
}

/** A busy map server asks to be left alone for a while. */
const MAP_RETRY_MS = 10_000
/** Walking checks for one place. The nearest spots matter, and each one is a call. */
const MOST_WALKING_CHECKS = 2
/** Spots of one place whose own land is looked up. */
const MOST_LAND_CHECKS = 2

const radiusOf = ({ settings }: CheckParts) => Math.max(settings.parking_search_m, settings.parking_walk_max_m)

/** The map around the points, or null when it could not be read. */
async function readMap(parts: CheckParts, points: readonly AssessPoint[]): Promise<MapFeature[] | null> {
  for (const wait of [0, MAP_RETRY_MS]) {
    if (wait > 0) await parts.pause(wait)
    try {
      return await parts.map.around(points, radiusOf(parts))
    } catch {
      // Asked once more below, and then the points are "not checked".
    }
  }
  return null
}

const readLand = (parts: CheckParts, point: LatLon): Promise<LandUnit[] | null> => parts.land.unitsAt(point).catch(() => null)

/** The features that come near a point, so that finds far apart are not judged by each other's map. */
export function featuresNear(features: readonly MapFeature[], point: LatLon, radius_m: number): MapFeature[] {
  const box = boxAround(point, radius_m)
  return features.filter(({ shape }) => {
    if (shape.type === 'point') return shape.at.lat >= box.south && shape.at.lat <= box.north && shape.at.lon >= box.west && shape.at.lon <= box.east
    let [south, north, west, east] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const { lat, lon } of shape.type === 'line' ? shape.along : shape.outline) {
      south = Math.min(south, lat)
      north = Math.max(north, lat)
      west = Math.min(west, lon)
      east = Math.max(east, lon)
    }
    return south <= box.north && north >= box.south && west <= box.east && east >= box.west
  })
}

/**
 * Asks the walking service about the spots the map's own ways reach. It can only say no: a way that
 * the map does not hold never makes a spot usable. When the service is down, the map's ways stand.
 */
async function confirmOnFoot(parts: CheckParts, judged: Judged): Promise<SpotFound[]> {
  const { around, goal } = judged
  const asked = judged.spots
    .filter((spot) => spot.reach === 'routed')
    .sort((a, b) => a.walk_to_place_m! - b.walk_to_place_m!)
    .slice(0, MOST_WALKING_CHECKS)
  const refused = new Set<SpotFound>()
  await Promise.all(
    asked.map(async (spot) => {
      try {
        const route = await parts.foot.footRoute(around.frame.latLon(spot.at), around.frame.latLon(nearestPart(goal, spot.at)))
        if (route === null || route.walk_m > parts.settings.parking_walk_max_m) refused.add(spot)
      } catch {
        // Down, or no key is set: what the map holds is all there is to go by.
      }
    }),
  )
  return judged.spots.map((spot) => (refused.has(spot) ? { ...spot, reach: 'unknown', walk_to_place_m: null, way_in: null } : spot))
}

function rulesOf(parts: CheckParts, state: StateKey | null): Rules {
  const { settings, dogs, kinds } = parts
  return { ...settings, state, dogs, kinds }
}

// ---------------------------------------------------------------------------------------------
// Points that need not be places yet
// ---------------------------------------------------------------------------------------------

function notChecked(ref: string): Assessment {
  return { ref, checked: false, resolves: false, state_key: null, spots: [], access: null, dogs: null, dogs_note: null, land_kind: null, walk_m: null, isolated_guess: 'unknown', standout: false, lacks: [...LACKS] }
}

export async function assessWith(parts: CheckParts, points: readonly AssessPoint[]): Promise<Assessment[]> {
  if (points.length === 0) return []
  const features = await readMap(parts, points)
  if (features === null) return points.map(({ ref }) => notChecked(ref))
  return Promise.all(
    points.map(async (point) => {
      const units = await readLand(parts, point)
      if (units === null) return notChecked(point.ref)
      const around = aroundOf(point, featuresNear(features, point, radiusOf(parts)))
      const state = stateAt(around)
      const subject: Subject = { at: point, name: point.name, kind: point.kind, own_ref: null, notable: false }
      const judged = judge(subject, around, units, rulesOf(parts, state))
      const found = finish(judged, await confirmOnFoot(parts, judged))
      const state_key = state !== null && parts.settings.states.includes(state) ? state : null
      return {
        ref: point.ref,
        checked: true,
        resolves: judged.resolves,
        state_key,
        spots: found.spots,
        access: found.access,
        dogs: found.dogs,
        dogs_note: found.dogs_note,
        land_kind: found.land_kind,
        walk_m: found.walk_m,
        isolated_guess: found.isolated.value,
        standout: found.standout,
        lacks: lacksOfFound(found, judged.resolves && state_key !== null),
      }
    }),
  )
}

// ---------------------------------------------------------------------------------------------
// One place in the list
// ---------------------------------------------------------------------------------------------

/** A register's listing, or an encyclopedia article of its own, makes a place worth a stop just to look. */
const isNotable = ({ source, url }: { source: string; url: string | null }) => source === 'nrhp' || /^https:\/\/[a-z-]+\.wikipedia\.org\//.test(url ?? '')
/** Spots whose pin or whose way in is somebody's word, which only the owner can settle. */
const NOT_OURS_TO_JUDGE = new Set(['dig', 'owner', 'card'])

const refOf = (spot: SpotRow) => (spot.source === 'osm' ? spot.source_ref : `spot:${spot.id}`)

/** What the recipe is asked about a place in the list, by its row, its spots and who knows it. */
export function subjectOf(draft: PlaceDraft, sources: readonly { source: string; source_ref: string; url: string | null }[]): Subject {
  return {
    at: { lat: draft.place.lat!, lon: draft.place.lon! },
    name: draft.place.name,
    kind: null,
    // The second way in on one long way has a number after the way's id.
    own_ref: sources.find(({ source }) => source === 'osm')?.source_ref.replace(/^(\w+\/-?\d+)\/\d+$/, '$1') ?? null,
    notable: sources.some(isNotable),
    spots: draft.spots.filter((spot) => spot.source !== 'osm' && !NOT_OURS_TO_JUDGE.has(spot.source)).map((spot) => ({ ref: refOf(spot)!, at: spot, kind: spot.kind, note: spot.note })),
  }
}

export async function checkWith(parts: CheckParts, db: Db, placeId: string, at: string): Promise<CheckResult | null> {
  const draft = await loadPlace(db, placeId)
  if (draft === null) return null
  const { place } = draft
  const answer = (now: PlaceDraft, checked: boolean): CheckResult => ({ place_id: placeId, state: now.place.state, retired_reason: now.place.retired_reason, lacks: lacksOf(now), checked })
  // A place with no point can't be looked up, and a retired one stays as it is.
  if (place.lat === null || place.lon === null || place.state === 'retired') return answer(draft, false)

  const point = { ref: placeId, name: place.name, kind: null, lat: place.lat, lon: place.lon }
  const [features, units, sources] = await Promise.all([
    readMap(parts, [point]),
    readLand(parts, point),
    db.prepare('SELECT source, source_ref, url FROM place_sources WHERE place_id = ?').bind(placeId).all<{ source: string; source_ref: string; url: string | null }>(),
  ])
  if (features === null || units === null) return answer(draft, false)

  const around = aroundOf(point, featuresNear(features, point, radiusOf(parts)))
  const judged = judge(subjectOf(draft, sources.results), around, units, rulesOf(parts, stateAt(around)))
  const spots = await onTheSameLand(parts, judged, await confirmOnFoot(parts, judged), units)
  const found = finish(judged, spots)
  const changed = await changePlace(db, placeId, at, (now) => writeFound(now, found, { judged, spots, at, search_m: parts.settings.parking_search_m }))
  return changed && answer(changed, true)
}

/**
 * A spot inside the same unit of public land as the place is beside it, however far apart they are
 * (docs/adr/0004, decision 6). The map does not always draw the unit, so the land's own record is
 * asked, for the nearest few spots that nothing else settled. It is asked for a unit that holds the
 * whole line between the two: one unit can be in parts, with private land in between.
 */
async function onTheSameLand(parts: CheckParts, judged: Judged, spots: SpotFound[], units: readonly LandUnit[]): Promise<SpotFound[]> {
  const ours = new Set(units.filter((unit) => unit.access === 'open').map((unit) => unit.ref))
  if (ours.size === 0) return spots
  const { around, goal } = judged
  const open = spots.filter((spot) => spot.reach === 'unknown' && !spot.on_fast_road && !isCut(around, spot.at, nearestPart(goal, spot.at), goal.own_barrier)).slice(0, MOST_LAND_CHECKS)
  const same = await Promise.all(
    open.map(async (spot) => {
      const units = await parts.land.unitsAlong(around.frame.latLon(spot.at), around.frame.latLon(nearestPart(goal, spot.at))).catch(() => [])
      return units.some((unit) => ours.has(unit.ref))
    }),
  )
  const beside = new Set(open.filter((_, i) => same[i]))
  return spots.map((spot) => (beside.has(spot) ? { ...spot, reach: 'adjacent', walk_to_place_m: Math.round(spot.gap_m) } : spot))
}

/** Writes what was found over a place, each fact with where it came from and the day. */
export function writeFound(draft: PlaceDraft, found: Found, by: { judged: Judged; spots: readonly SpotFound[]; at: string; search_m: number }): PlaceDraft {
  const { judged, at } = by
  const from = (fact: { source: string; evidence_url: string | null; evidence_note: string | null }) => ({ source: fact.source, checked_at: at, evidence_url: fact.evidence_url, evidence_note: fact.evidence_note })
  const map = (ref: string | null, note: string) => from({ source: 'osm', evidence_url: mapPage(ref), evidence_note: note })
  let next = draft
  const here = { lat: draft.place.lat!, lon: draft.place.lon! }
  if (judged.resolves) next = setFact(next, { fact: 'location', value: here, ...map(judged.own?.ref ?? null, 'The map has it here.') })

  for (const spot of found.spots) {
    const known = draft.spots.find((row) => row.source !== 'osm' && refOf(row) === spot.source_ref)
    const way_in = spot.entrance_lat === null || spot.entrance_lon === null ? null : { lat: spot.entrance_lat, lon: spot.entrance_lon, note: spot.entrance_note }
    const evidence = map(known ? null : spot.source_ref, REACH_NOTES[spot.reach as SpotFound['reach']])
    // A spot of the owner's own list keeps its words and its way in: only how it is reached is judged.
    if (known) next = setFact(next, { fact: 'reach', spot_id: known.id, value: spot.reach, walk_to_place_m: spot.walk_to_place_m, ...(way_in ? { way_in } : {}), ...evidence })
    else next = putSpot(next, { ...spot, way_in, ...evidence })
  }
  // A spot already in the list that was not kept above: judged again, or gone from the map.
  const kept = new Set(found.spots.map((spot) => spot.source_ref))
  for (const row of draft.spots) {
    const ref = refOf(row)
    if (kept.has(ref) || NOT_OURS_TO_JUDGE.has(row.source) || row.reach === 'unknown') continue
    // The map was read only this far, so it says nothing about a spot beyond it.
    if (distanceM(here, row) > by.search_m) continue
    const again = by.spots.find((spot) => spot.ref === ref)
    if (again && again.reach !== 'unknown') next = setFact(next, { fact: 'reach', spot_id: row.id, value: again.reach, walk_to_place_m: again.walk_to_place_m, ...map(row.source === 'osm' ? ref : null, REACH_NOTES[again.reach]) })
    else next = setFact(next, { fact: 'reach', spot_id: row.id, value: 'unknown', ...map(null, again ? REACH_NOTES.unknown : 'The map no longer has it.') })
  }

  next = setFact(next, { fact: 'access', value: judged.access.access.value, ...from(found.access) })
  next = setFact(next, { fact: 'dogs', value: judged.dogs.dogs.value, note: found.dogs_note, ...from(found.dogs) })
  next = setFact(next, { fact: 'walk-m', value: Number(found.walk_m.value), ...from(found.walk_m) })
  next = setFact(next, { fact: 'isolated', value: found.isolated.value, ...from(found.isolated) })
  return describePlace(next, { ...(found.land_kind === null ? {} : { land_kind: found.land_kind }), standout: found.standout }, { source: found.access.source, at })
}

const REACH_NOTES: Readonly<Record<SpotFound['reach'], string>> = {
  adjacent: 'Beside the place, with nothing in between.',
  routed: 'The map holds a way on foot from here to the place.',
  unknown: 'Near the place, and the map holds no way on foot from here.',
}
