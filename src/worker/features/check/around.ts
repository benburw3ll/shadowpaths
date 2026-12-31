// The map around one place, read once and sorted by what each thing is for the check: a way a person
// may walk, something nobody can walk across, a road, a parking spot, a gate, a park
// (docs/adr/0004, decision 6). Everything after this works on metres, not on tags.
import type { LatLon } from '../../../shared/contracts/core.ts'
import { distanceM } from '../../core/geo.ts'
import type { MapFeature } from '../../seams/map-data/types.ts'
import { type Frame, SegmentGrid, type XY, frameAt, gap, inside, meet, nearestOn, nearestOnLine } from './geometry.ts'

export type Tags = Readonly<Record<string, string>>

/** A feature with its points in metres. An area's outline is closed: its last point is its first. */
export interface Thing {
  ref: string
  tags: Tags
  form: 'point' | 'line' | 'area'
  pts: readonly XY[]
}

export interface Around {
  frame: Frame
  things: readonly Thing[]
  /** Ways a person may walk, roads included: never a motorway or a trunk road, never a private way. */
  walkable: readonly Thing[]
  /** Paths and tracks: what a walk is made of. A part of `walkable`. */
  paths: readonly Thing[]
  /** Rivers, water, highways and rail lines, cut in segments: a straight line across one is no way to walk. */
  barriers: SegmentGrid<string>
  /** Motorways, trunk roads and their ramps, where stopping is banned. */
  fast: readonly Thing[]
  /** Every other road a car may use, private ones too. */
  roads: readonly Thing[]
  /** Points on a way that let nobody through. */
  shut: readonly XY[]
  /** Gates, entrances and trailheads a person may go through. */
  waysIn: readonly Thing[]
  /** Parks and reserves with a whole outline. */
  parks: readonly Thing[]
}

/** The grid's squares: about as long as a stretch off the ways may be. */
const CELL_M = 150

const FAST = /^(motorway|trunk)(_link)?$/
/** A main road is not a road to step across from a parked car, though a person may walk along one. */
const HIGHWAY = /^(motorway|trunk|primary)(_link)?$/
const PATH = /^(path|footway|track|bridleway|cycleway|steps|pedestrian)$/
const ROAD = /^(primary|secondary|tertiary|unclassified|residential|living_street|road|service)(_link)?$/
const PUBLIC_ROAD = /^(primary|secondary|tertiary|unclassified|residential|living_street|road)(_link)?$/
const WATER_LINE = /^(river|canal|stream|tidal_channel)$/
const RAIL = /^(rail|light_rail|narrow_gauge|preserved|subway|monorail)$/
const PARK = /^(park|nature_reserve)$/
const RESERVE = /^(protected_area|national_park)$/

const NO_ENTRY = /^(private|no)$/
const OPEN_TO_WALKERS = /^(yes|designated|permissive|official)$/

/** Whether the map says nobody may enter: private or no entry, unless walkers are let in by name. */
export function saysPrivate(tags: Tags): boolean {
  if (tags.foot !== undefined) return NO_ENTRY.test(tags.foot)
  return NO_ENTRY.test(tags.access ?? '')
}

const underground = (tags: Tags) => (tags.tunnel !== undefined && tags.tunnel !== 'no') || tags.location === 'underground'

export const isPath = (tags: Tags) => PATH.test(tags.highway ?? '')
export const isPublicRoad = (tags: Tags) => PUBLIC_ROAD.test(tags.highway ?? '') && !NO_ENTRY.test(tags.access ?? '')

/** A public way by designation: a path or a trail the map tags for walkers. */
export const isForWalkers = (tags: Tags) => isPath(tags) && /^(designated|yes|official)$/.test(tags.foot ?? '')

function isWalkable(tags: Tags): boolean {
  if (!isPath(tags) && !ROAD.test(tags.highway ?? '')) return false
  if (saysPrivate(tags) || tags.foot === 'use_sidepath') return false
  // A house's own drive is nobody's way in, tagged or not.
  return !(tags.service === 'driveway' && !OPEN_TO_WALKERS.test(tags.foot ?? tags.access ?? ''))
}

function isBarrier(thing: Pick<Thing, 'tags' | 'form'>): boolean {
  const { tags, form } = thing
  if (form === 'point' || underground(tags)) return false
  return HIGHWAY.test(tags.highway ?? '') || RAIL.test(tags.railway ?? '') || (form === 'line' && WATER_LINE.test(tags.waterway ?? '')) || tags.natural === 'water' || tags.waterway === 'riverbank' || tags.natural === 'coastline'
}

const GATE = /^(gate|entrance|lift_gate|swing_gate|kissing_gate|stile|turnstile|cattle_grid|cycle_barrier|bollard)$/
/** Somewhere a walk can start: a gate, a gap, a door or a trailhead. */
const isWayIn = (tags: Tags) => GATE.test(tags.barrier ?? '') || tags.entrance !== undefined || tags.highway === 'trailhead'

function thingOf(feature: MapFeature, frame: Frame): Thing {
  const { shape } = feature
  const points = shape.type === 'point' ? [shape.at] : shape.type === 'line' ? shape.along : shape.outline
  const closed = shape.type === 'area' && points.length > 2 && distanceM(points[0]!, points.at(-1)!) > 0.01 ? [...points, points[0]!] : points
  return { ref: feature.ref, tags: feature.tags, form: shape.type, pts: closed.map(frame.xy) }
}

/** Sorts what the map holds around a point. The point is the middle of the frame. */
export function aroundOf(point: LatLon, features: readonly MapFeature[]): Around {
  const frame = frameAt(point)
  const around = {
    frame,
    things: [] as Thing[],
    walkable: [] as Thing[],
    paths: [] as Thing[],
    barriers: new SegmentGrid<string>(CELL_M),
    fast: [] as Thing[],
    roads: [] as Thing[],
    shut: [] as XY[],
    waysIn: [] as Thing[],
    parks: [] as Thing[],
  }
  for (const feature of features) {
    const thing = thingOf(feature, frame)
    if (thing.pts.length === 0) continue
    const { tags, form } = thing
    around.things.push(thing)
    if (tags.highway !== undefined && form !== 'point') {
      if (FAST.test(tags.highway)) around.fast.push(thing)
      else if (ROAD.test(tags.highway)) around.roads.push(thing)
      if (isWalkable(tags)) {
        around.walkable.push(thing)
        if (isPath(tags) && tags.footway !== 'sidewalk' && tags.footway !== 'crossing') around.paths.push(thing)
      }
    }
    if (isBarrier(thing)) for (let i = 1; i < thing.pts.length; i++) around.barriers.add(thing.pts[i - 1]!, thing.pts[i]!, thing.ref)
    if (form === 'point') {
      if ((tags.barrier !== undefined || tags.entrance !== undefined) && saysPrivate(tags)) around.shut.push(thing.pts[0]!)
      else if (isWayIn(tags) && !saysPrivate(tags)) around.waysIn.push(thing)
    }
    if (form === 'area' && (PARK.test(tags.leisure ?? '') || RESERVE.test(tags.boundary ?? ''))) around.parks.push(thing)
  }
  return around
}

/** A stretch off the ways that passes this near a private gate goes round it. */
const BY_THE_GATE_M = 15

/**
 * Whether a straight line between two points crosses a river, water, a highway or a rail line, or
 * slips round a private gate. `ownBarrier` is the one that does not count: the place itself.
 */
export function isCut(around: Around, a: XY, b: XY, ownBarrier: string | null): boolean {
  if (around.shut.some((gate) => gap(gate, nearestOn(gate, a, b)) <= BY_THE_GATE_M)) return true
  for (const line of around.barriers.near(a, b, 0)) if (line.of !== ownBarrier && meet(a, b, line.a, line.b)) return true
  return false
}

/** The nearest road to a point, of any kind, with how far it is. */
export function nearestRoad(around: Around, at: XY, among: readonly Thing[]): { thing: Thing; gap_m: number } | null {
  let best: { thing: Thing; gap_m: number } | null = null
  for (const thing of among) {
    const { gap_m } = nearestOnLine(at, thing.pts)
    if (best === null || gap_m < best.gap_m) best = { thing, gap_m }
  }
  return best
}

/** How far a thing is from a point: nothing when the point is inside it. */
export function gapTo(thing: Thing, at: XY): number {
  return thing.form === 'area' && inside(at, thing.pts) ? 0 : nearestOnLine(at, thing.pts).gap_m
}

/** The state a point lies in, by the map's own border or its answer for that point. */
export function stateAt(around: Around): string | null {
  const here = { x: 0, y: 0 }
  for (const thing of around.things) {
    if (thing.tags.admin_level !== '4') continue
    const key = /^US-([A-Z]{2})$/.exec(thing.tags['ISO3166-2'] ?? '')?.[1]?.toLowerCase()
    if (key !== undefined && gapTo(thing, here) < 1) return key
  }
  return null
}

/** The page on the open map for a feature, or null for one the map does not hold. */
export function mapPage(ref: string | null): string | null {
  return ref !== null && /^(node|way|relation)\/-?\d+$/.test(ref) ? `https://www.openstreetmap.org/${ref}` : null
}
