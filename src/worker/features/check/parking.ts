// Parking the map holds near a place, and how a person walks from each spot (docs/adr/0004,
// decision 6; hard rule 5). A spot on the far bank of a river is near on a map and no help on foot,
// so being near is stored as `unknown` and never counts.
import type { AssessedSpot, ParkingKind } from '../../../shared/contracts/core.ts'
import { type Around, type Tags, type Thing, isCut, nearestRoad } from './around.ts'
import { type Goal, type OnFoot, waysTo } from './foot.ts'
import { type XY, gap, holdsAlong, inside, middleOf, nearestOnLine } from './geometry.ts'

/** This near to the place, with nothing in between, a spot is beside it. */
export const ADJACENT_M = 75
/** A spot whose nearest road is a motorway or a trunk road this near is on it. */
const ON_THE_ROAD_M = 30
/** Usable spots kept for one place, the nearest first. More would only cost rows. */
export const MOST_SPOTS = 3

const NOT_FOR_US = /^(private|no|customers|permit|employees|residents|delivery|members|tenants|military)$/
const NOT_A_SPOT = /^(garage|garage_boxes|carports|sheds|depot)$/

/** A spot near a place, before it is a row. */
export interface SpotFound {
  ref: string | null
  at: XY
  kind: ParkingKind
  note: string | null
  reach: 'adjacent' | 'routed' | 'unknown'
  walk_to_place_m: number | null
  way_in: { at: XY; note: string } | null
  on_fast_road: boolean
  /** In a straight line. */
  gap_m: number
}

function kindOf(tags: Tags): ParkingKind {
  if (tags.parking === 'layby' || tags.parking === 'lay_by') return 'pull-off'
  return /^(street_side|lane|on_street|on_kerb|half_on_kerb|shoulder)$/.test(tags.parking ?? '') ? 'street' : 'lot'
}

const SURFACES: Readonly<Record<string, string>> = { gravel: 'Gravel', fine_gravel: 'Gravel', compacted: 'Gravel', dirt: 'Dirt', ground: 'Dirt', grass: 'Grass', asphalt: 'Paved', paved: 'Paved', concrete: 'Paved' }

/** What the map says of the spot itself: "Gravel, room for 5 cars. A fee." */
function noteOf(tags: Tags): string | null {
  const room = /^\d{1,4}$/.test(tags.capacity ?? '') ? `room for ${Number(tags.capacity)} ${Number(tags.capacity) === 1 ? 'car' : 'cars'}` : undefined
  const about = [SURFACES[tags.surface ?? ''], room].filter((part) => part !== undefined).join(', ')
  const parts = [about && `${about[0]!.toUpperCase()}${about.slice(1)}.`, tags.fee !== undefined && tags.fee !== 'no' ? 'A fee.' : ''].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : null
}

/** Whether a pin stands on a motorway, a trunk road or a ramp, where stopping is banned. */
export function isOnFastRoad(around: Around, at: XY): boolean {
  const fast = nearestRoad(around, at, around.fast)
  if (fast === null || fast.gap_m > ON_THE_ROAD_M) return false
  // A lot with a road of its own beside the highway is not on the highway.
  const other = nearestRoad(around, at, around.roads)
  return other === null || other.gap_m > fast.gap_m
}

/** Where a straight line to the place ends: the nearest edge of an area, or the point itself. */
export function nearestPart(goal: Goal, from: XY): XY {
  if (goal.outline === null) return goal.at
  return inside(from, goal.outline) ? from : nearestOnLine(from, goal.outline).at
}

/** The last gate, gap or trailhead a way passes, unless it is where the car stands. */
function wayInOf(around: Around, along: readonly XY[]): SpotFound['way_in'] {
  const passed = around.waysIn
    .map((thing) => ({ thing, at: thing.pts[0]!, on: along.findIndex((_, i) => i > 0 && nearestOnLine(thing.pts[0]!, along.slice(i - 1, i + 1)).gap_m < 5) }))
    .filter(({ at, on }) => on > 0 && gap(at, along[0]!) > 20)
    .sort((a, b) => b.on - a.on || gap(b.at, along[0]!) - gap(a.at, along[0]!))[0]
  return passed ? { at: passed.at, note: wayInNote(passed.thing.tags) } : null
}

function wayInNote(tags: Tags): string {
  const name = tags.name === undefined ? '' : `: ${tags.name}`
  if (tags.highway === 'trailhead') return `From the trailhead${name}.`
  if (tags.barrier === 'entrance') return `Through the gap${name}.`
  if (tags.barrier === 'stile') return `Over the stile${name}.`
  return tags.barrier === undefined ? `By the entrance${name}.` : `Through the gate${name}.`
}

export interface ParkingRules {
  /** How far parking is looked for, from the place or its way in. */
  search_m: number
  /** The longest way on foot that counts. */
  walk_max_m: number
  /** Whether a point is on the same unit of public land as the place. */
  sameLand: (at: XY) => boolean
}

/** Every spot near the place, the nearest first, each with how a person walks from it. */
export function parkingFor(around: Around, goal: Goal, rules: ParkingRules, extra: readonly Pick<SpotFound, 'ref' | 'at' | 'kind' | 'note'>[] = []): SpotFound[] {
  // A lot whose edge comes in pieces is still one lot.
  const lots = new Map<string, Thing>()
  for (const thing of around.things) {
    if (thing.tags.amenity !== 'parking' || NOT_FOR_US.test(thing.tags.access ?? '') || NOT_A_SPOT.test(thing.tags.parking ?? '')) continue
    const known = lots.get(thing.ref)
    lots.set(thing.ref, known ? { ...known, pts: [...known.pts, ...thing.pts] } : thing)
  }
  const mapped = [...lots.values()].map(({ ref, tags, pts }) => ({ ref, at: middleOf(pts), kind: kindOf(tags), note: noteOf(tags) }))
  const near = [...mapped, ...extra].map((spot) => ({ ...spot, gap_m: gap(spot.at, nearestPart(goal, spot.at)) })).filter((spot) => spot.gap_m <= rules.search_m)
  if (near.length === 0) return []
  const onFoot = waysTo(around, goal, rules.walk_max_m)
  return near.sort((a, b) => a.gap_m - b.gap_m).map((spot) => judge(around, goal, rules, onFoot, spot))
}

function judge(around: Around, goal: Goal, rules: ParkingRules, onFoot: (from: XY) => OnFoot | null, spot: Pick<SpotFound, 'ref' | 'at' | 'kind' | 'note' | 'gap_m'>): SpotFound {
  const only = { ...spot, reach: 'unknown' as const, walk_to_place_m: null, way_in: null, on_fast_road: isOnFastRoad(around, spot.at) }
  if (only.on_fast_road) return only
  const way = onFoot(spot.at)
  const way_in = way === null ? null : wayInOf(around, way.along)
  const end = nearestPart(goal, spot.at)
  const isClear = () => !isCut(around, spot.at, end, goal.own_barrier)
  const beside = { ...only, reach: 'adjacent' as const, walk_to_place_m: Math.round(spot.gap_m), way_in }
  if (spot.gap_m <= ADJACENT_M && isClear()) return beside
  // Across a park the way the map holds says more than the ground being the same, so it goes first.
  if (way !== null) return { ...only, reach: 'routed', walk_to_place_m: way.walk_m, way_in }
  // The same ground all the way: two parts of one park can have somebody's own field between them.
  return holdsAlong(spot.at, end, rules.sameLand) && isClear() ? beside : only
}

/** What is kept of the spots found: the usable ones with the shortest walk, and the nearest that is only near. */
export function spotsToKeep(spots: readonly SpotFound[]): SpotFound[] {
  const usable = spots.filter((spot) => spot.reach !== 'unknown').sort((a, b) => a.walk_to_place_m! - b.walk_to_place_m!)
  const near = spots.find((spot) => spot.reach === 'unknown' && !spot.on_fast_road)
  return [...usable.slice(0, MOST_SPOTS), ...(near ? [near] : [])]
}

/** A spot as the check answers it, with its pin on the globe. */
export function assessedSpot(around: Around, spot: SpotFound, source: string): AssessedSpot {
  const pin = around.frame.latLon(spot.at)
  const way_in = spot.way_in === null ? null : around.frame.latLon(spot.way_in.at)
  const round = (degrees: number) => Math.round(degrees * 1e6) / 1e6
  return {
    lat: round(pin.lat),
    lon: round(pin.lon),
    kind: spot.kind,
    reach: spot.reach,
    walk_to_place_m: spot.walk_to_place_m,
    entrance_lat: way_in && round(way_in.lat),
    entrance_lon: way_in && round(way_in.lon),
    entrance_note: spot.way_in?.note ?? null,
    note: spot.note,
    source,
    source_ref: spot.ref,
    on_fast_road: spot.on_fast_road,
  }
}
