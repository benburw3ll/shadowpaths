// How much walking a place holds, and whether it looks quiet (docs/adr/0004, decision 6;
// docs/adr/0003, decisions 11 and 12). Both are a start: the owner's word and the cards win.
import type { IsolatedGuess, LandKind } from '../../../shared/contracts/core.ts'
import { type Around, type Tags, type Thing, gapTo, isPath } from './around.ts'
import type { Goal } from './foot.ts'
import { type XY, gap, inside, lengthOf, lengthWhere, nearestOnLine, spotKey } from './geometry.ts'

/** Paths joined to the way in count this far from the place. */
const PATHS_WITHIN_M = 400
/** A path this near to the place or its way in is joined to it. */
const JOINED_M = 30

/** The paths a person can follow from the place or its way in, one joined to the next. */
function joinedPaths(paths: readonly Thing[], from: readonly XY[]): Thing[] {
  const byPoint = new Map<number, Thing[]>()
  for (const path of paths) {
    for (const at of path.pts) {
      const there = byPoint.get(spotKey(at))
      if (there) there.push(path)
      else byPoint.set(spotKey(at), [path])
    }
  }
  const waiting = paths.filter((path) => from.some((at) => nearestOnLine(at, path.pts).gap_m <= JOINED_M))
  const joined = new Set(waiting)
  for (let path = waiting.pop(); path !== undefined; path = waiting.pop()) {
    for (const at of path.pts) {
      for (const next of byPoint.get(spotKey(at)) ?? []) {
        if (joined.has(next)) continue
        joined.add(next)
        waiting.push(next)
      }
    }
  }
  return [...joined]
}

/**
 * The metres of mapped path at a place: all of it inside the place's unit of land when that has an
 * outline, else what is joined to the place or its way in and lies within 400 m. A trail that is
 * itself the place counts whole. Null when no path is mapped there.
 */
export function pathMetres(around: Around, goal: Goal, own: Thing | null, wayIn: XY | null, unit: readonly XY[] | null): number | null {
  const from = [goal.at, ...(wayIn === null ? [] : [wayIn])]
  const near = joinedPaths(around.paths, from).reduce((sum, path) => sum + lengthWhere(path.pts, (at) => gap(at, goal.at) <= PATHS_WITHIN_M), 0)
  const within = unit === null ? 0 : around.paths.reduce((sum, path) => sum + lengthWhere(path.pts, (at) => inside(at, unit)), 0)
  const whole = own !== null && own.form !== 'point' && isPath(own.tags) ? lengthOf(own.pts) : 0
  const metres = Math.round(Math.max(near, within, whole))
  return metres > 0 ? metres : null
}

/** This near, a visitor centre, a campground or a playground means people. */
const PEOPLE_WITHIN_M = 300
/** Further than this from a town's edge, an odd place is likely empty. */
const TOWN_WITHIN_M = 1000
/** This many streets of houses is a town, with or without a border on the map. */
const TOWN_STREETS = 4

const drawsPeople = (tags: Tags) =>
  tags.leisure === 'playground' || tags.leisure === 'swimming_area' || /^(camp_site|caravan_site|theme_park|zoo|museum)$/.test(tags.tourism ?? '') || (tags.tourism === 'information' && /^(office|visitor_centre)$/.test(tags.information ?? ''))
const isTown = (tags: Tags) => /^(residential|commercial|retail)$/.test(tags.landuse ?? '') || /^(city|town|village|suburb|neighbourhood|quarter)$/.test(tags.place ?? '')

export function isolatedGuess(around: Around, goal: Goal, land_kind: LandKind | null, odd: boolean): { value: IsolatedGuess; note: string } {
  if (land_kind === 'state-park' || land_kind === 'national-park') return { value: 'no', note: 'A state or national park.' }
  if (around.things.some((thing) => drawsPeople(thing.tags) && gapTo(thing, goal.at) <= PEOPLE_WITHIN_M)) return { value: 'no', note: 'A campground, a playground or a visitor centre is close by.' }
  if (land_kind === 'state-wildlife-area' || land_kind === 'state-forest') return { value: 'yes', note: 'A wildlife area or a state forest.' }
  if (!odd) return { value: 'unknown', note: 'Nothing on the map tells.' }
  const streets = around.roads.filter((thing) => thing.tags.highway === 'residential' && gapTo(thing, goal.at) <= TOWN_WITHIN_M).length
  const town = streets >= TOWN_STREETS || around.things.some((thing) => isTown(thing.tags) && gapTo(thing, goal.at) <= TOWN_WITHIN_M)
  return town ? { value: 'unknown', note: 'A town is close by.' } : { value: 'yes', note: 'More than a kilometre from any town.' }
}
