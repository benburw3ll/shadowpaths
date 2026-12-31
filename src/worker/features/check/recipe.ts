// The recipe from candidate to checked, for one place (docs/adr/0004, decision 6). It is plain
// arithmetic over the map around the place and the units of public land there: it asks nobody and
// writes nothing, so a request in the Worker, a dig's find and a pull on the owner's machine are
// all judged by the same code.
//
//   const judged = judge(subject, aroundOf(subject.at, features), units, rules)
//   const found = finish(judged, judged.spots)
//
// In between, the Worker asks the walking service about the spots it would count (./index.ts).
import type { AssessedFact, AssessedSpot, IsolatedGuess, LandKind, Lack, LatLon } from '../../../shared/contracts/core.ts'
import { likeNames } from '../../core/duplicates.ts'
import type { LandUnit } from '../../seams/land-data/types.ts'
import { type AccessFound, accessOf } from './access.ts'
import { type Around, type Thing, gapTo, mapPage, saysPrivate } from './around.ts'
import { type DogRule, type DogsFound, dogsAt } from './dogs.ts'
import type { Goal } from './foot.ts'
import { type XY, inside, middleOf } from './geometry.ts'
import { type KindRow, kindsClaimed, kindsOf } from './kinds.ts'
import { type SpotFound, assessedSpot, parkingFor, spotsToKeep } from './parking.ts'
import { isolatedGuess, pathMetres } from './size.ts'

/** A place, or a point that may become one. */
export interface Subject {
  at: LatLon
  name: string | null
  /** The kind claimed for it, in the map's words or as a tag's name. */
  kind: string | null
  /** The map's id for the feature that is the place, when that is known. */
  own_ref: string | null
  /** On a register, or with an encyclopedia article of its own. */
  notable: boolean
  /** Where its way in is, for a line such as a rail bed. */
  way_in?: LatLon | null
  /** Spots already known from the owner's own list, to be judged like the mapped ones. */
  spots?: readonly { ref: string; at: LatLon; kind: AssessedSpot['kind']; note: string | null }[]
}

export interface Rules {
  parking_search_m: number
  parking_walk_max_m: number
  view_only_max_m: number
  /** The state whose dog rules hold, when it is known. */
  state: string | null
  dogs: readonly DogRule[]
  kinds: readonly KindRow[]
  /** Whether a point is on the place's own unit of land, for a pull that holds the land's outlines. */
  onUnit?: ((at: LatLon) => boolean) | null
}

export interface Judged {
  around: Around
  goal: Goal
  own: Thing | null
  /** The map has it: a feature with a like name, or of the kind claimed, within 300 m. */
  resolves: boolean
  /** Whether a point is on the place's own unit of land, or null when it stands on none. */
  onUnit: ((at: XY) => boolean) | null
  way_in: XY | null
  notable: boolean
  spots: SpotFound[]
  access: AccessFound
  dogs: DogsFound
  isolated: { value: IsolatedGuess; note: string }
}

/** What the check found for one place. Every fact keeps its source and its evidence (hard rule 7). */
export interface Found {
  spots: AssessedSpot[]
  access: AssessedFact
  dogs: AssessedFact
  dogs_note: string | null
  land_kind: LandKind | null
  walk_m: AssessedFact
  isolated: AssessedFact & { value: IsolatedGuess }
  standout: boolean
  /** The map's own page for the place, when it has one. */
  page: string | null
}

/** A place's own feature may be this far from its pin, and no further. */
export const RESOLVES_M = 300
/** A thing of the right kind this near is the place itself. */
const SAME_THING_M = 75
/** Only a place whose pin is on a river is the river. Any further off it lies on one of its banks. */
const ON_IT_M = 1
/** A place that has no path is a stop beside a road: the walk is there and back, and never less. */
const LEAST_WALK_M = 200

const NAMES = ['name', 'old_name', 'alt_name', 'official_name', 'loc_name', 'short_name']
const isNamed = (thing: Thing, name: string) => NAMES.some((key) => (thing.tags[key] ?? '').split(';').some((known) => likeNames(known, name)))

/** Finds the map's feature for a subject, by its id, then its name, then its kind. */
function findOwn(around: Around, subject: Subject, kinds: readonly KindRow[]): { own: Thing | null; resolves: boolean } {
  const here = { x: 0, y: 0 }
  const byFar = around.things.map((thing) => ({ thing, far: gapTo(thing, here) })).sort((a, b) => a.far - b.far)
  // A big thing comes in pieces, all under its one id: the nearest piece speaks for it.
  const known = subject.own_ref === null ? undefined : byFar.find(({ thing }) => thing.ref === subject.own_ref)
  if (known) return { own: known.thing, resolves: true }
  const near = byFar.filter(({ thing, far }) => far <= RESOLVES_M && thing.tags.admin_level === undefined)
  const named = subject.name === null ? [] : near.filter(({ thing }) => isNamed(thing, subject.name!))
  // Of two things with the name, the odd one is the place and the other is the road to it.
  const byName = named.find(({ thing }) => kindsOf(thing.tags, kinds).length > 0) ?? named[0]
  if (byName) return { own: byName.thing, resolves: true }
  const claimed = subject.kind === null ? [] : kindsClaimed(subject.kind, kinds)
  const byKind = near.find(({ thing }) => kindsOf(thing.tags, claimed).length > 0)
  return { own: byKind && byKind.far <= SAME_THING_M ? byKind.thing : null, resolves: byKind !== undefined }
}

/** A river, a road or a rail line: it runs past more places than one that share its name. */
function runsPast({ tags, form }: Thing): boolean {
  if (tags.waterway !== undefined || /^(river|stream|canal)$/.test(tags.water ?? '')) return true
  return form === 'line' && tags.natural !== 'water'
}

export function judge(subject: Subject, around: Around, units: readonly LandUnit[], rules: Rules): Judged {
  const here = { x: 0, y: 0 }
  const { own, resolves } = findOwn(around, subject, rules.kinds)
  const itself = own !== null && (!runsPast(own) || gapTo(own, here) <= ON_IT_M)
  const outline = itself && own.form === 'area' && gapTo(own, here) <= SAME_THING_M ? own.pts : null
  const goal: Goal = { at: here, outline, own_ref: own?.ref ?? null, own_barrier: itself ? own.ref : null }
  const way_in = subject.way_in ? around.frame.xy(subject.way_in) : null

  // The place's unit of land: by the land's own outlines, or the park the map draws round it.
  const parks = around.parks.filter((park) => park.ref !== own?.ref && !saysPrivate(park.tags) && inside(here, park.pts))
  const byRecord = rules.onUnit
  const onUnit = !byRecord && parks.length === 0 ? null : (at: XY) => parks.some((park) => inside(at, park.pts)) || (byRecord?.(around.frame.latLon(at)) ?? false)

  const access = accessOf(around, goal, own?.tags ?? null, units, rules)
  const spots = parkingFor(
    around,
    goal,
    { search_m: rules.parking_search_m, walk_max_m: rules.parking_walk_max_m, sameLand: onUnit ?? (() => false) },
    (subject.spots ?? []).map((spot) => ({ ...spot, at: around.frame.xy(spot.at) })),
  )
  const odd = own !== null && kindsOf(own.tags, rules.kinds).length > 0
  return {
    around,
    goal,
    own,
    resolves,
    onUnit,
    way_in,
    notable: subject.notable || own?.tags['ref:nrhp'] !== undefined || own?.tags.wikipedia !== undefined,
    spots,
    access,
    dogs: dogsAt(around, goal, own?.tags ?? null, units, rules.state, rules.dogs),
    isolated: isolatedGuess(around, goal, access.land_kind, odd),
  }
}

/** The facts, once the way on foot from each spot is settled. */
export function finish(judged: Judged, spots: readonly SpotFound[]): Found {
  const { around, goal, own, access, dogs, isolated } = judged
  const kept = spotsToKeep(spots)
  const nearest = kept.find((spot) => spot.reach !== 'unknown')
  const paths = pathMetres(around, goal, own, judged.way_in ?? nearest?.way_in?.at ?? null, judged.onUnit)
  const metres = Math.max(LEAST_WALK_M, paths ?? 2 * (nearest?.walk_to_place_m ?? 0))
  return {
    spots: kept.map((spot) => assessedSpot(around, spot, 'osm')),
    access: access.access,
    dogs: dogs.dogs,
    dogs_note: dogs.note,
    land_kind: access.land_kind,
    walk_m: { value: String(metres), source: 'osm', evidence_url: null, evidence_note: paths === null ? 'No path is mapped here: there and back from the parking.' : 'Measured along the mapped paths.' },
    isolated: { value: isolated.value, source: access.unit !== null && isolated.value !== 'unknown' ? access.unit.source : 'osm', evidence_url: null, evidence_note: isolated.note },
    // Only what a register or an encyclopedia knows is worth a stop just to look (hard rule 6).
    standout: access.access.value === 'view-only' && judged.notable,
    page: mapPage(own?.ref ?? null),
  }
}

/** What a finding lacks of the check's five points, for a point that is not a place yet. */
export function lacksOfFound(found: Found, located: boolean): Lack[] {
  const lacks: Lack[] = located ? [] : ['location']
  if (!found.spots.some((spot) => spot.reach !== 'unknown')) lacks.push('parking')
  if (found.access.value !== 'walkable' && found.access.value !== 'view-only') lacks.push('access')
  return lacks
}

/** The middle of a feature, for a pin. */
export function pinOf(around: Around, thing: Thing): LatLon {
  return around.frame.latLon(middleOf(thing.pts))
}
