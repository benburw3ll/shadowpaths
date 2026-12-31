// Whether the owner may be at a place: the five rules of docs/adr/0004, decision 6, in their order.
// The first that fits decides. Private land is never walkable (hard rule 6), and a listing in a
// register or an encyclopedia says nothing about whether anybody may go in.
import type { Access, AssessedFact, LandKind } from '../../../shared/contracts/core.ts'
import type { LandAccess, LandUnit } from '../../seams/land-data/types.ts'
import { type Around, type Tags, type Thing, gapTo, isForWalkers, isPath, isPublicRoad, mapPage, nearestRoad, saysPrivate } from './around.ts'
import type { Goal } from './foot.ts'
import { type XY, nearestOnLine } from './geometry.ts'

/** A path that comes this near to a place leads to it. */
const LEADS_TO_M = 30
/** A path this near to a place's point is the place's own path. */
const ON_THE_PATH_M = 15

export interface AccessFound {
  access: AssessedFact & { value: Access }
  land_kind: LandKind | null
  /** The unit of public land that decided, when one did. */
  unit: LandUnit | null
}

/** The strictest first. A unit that does not know its access has nothing to say against another. */
const STRICT: readonly LandAccess[] = ['closed', 'restricted', 'open', 'unknown']

/** A point can lie in several units: the strictest decides, not the first. */
export function strictest(units: readonly LandUnit[]): LandUnit | null {
  return [...units].sort((a, b) => STRICT.indexOf(a.access) - STRICT.indexOf(b.access) || Number(a.land_kind === 'other') - Number(b.land_kind === 'other'))[0] ?? null
}

/** What on the map says nobody may enter the place, or null when nothing does. */
function privateOnTheMap(around: Around, goal: Goal, own: Tags | null): { ref: string | null; what: string } | null {
  if (own !== null && saysPrivate(own)) return { ref: goal.own_ref, what: 'The map marks the place as private.' }
  const ground = around.things.find((thing) => thing.form === 'area' && isGround(thing.tags) && saysPrivate(thing.tags) && gapTo(thing, goal.at) === 0)
  if (ground) return { ref: ground.ref, what: 'The map marks the ground it stands on as private.' }
  // Its way in: every path that leads to it is private, and at least one does.
  const leads = around.things.filter((thing) => thing.form !== 'point' && (isPath(thing.tags) || thing.tags.highway === 'service') && gapToGoal(thing, goal) <= LEADS_TO_M)
  const shut = leads.find((thing) => saysPrivate(thing.tags))
  if (shut && leads.every((thing) => saysPrivate(thing.tags))) return { ref: shut.ref, what: 'The map marks the only way in as private.' }
  return null
}

/** Ground, and not a building, a car park or a pool that happens to cover the point. */
const isGround = (tags: Tags) => (tags.landuse ?? tags.leisure ?? tags.military ?? tags.boundary ?? tags.natural) !== undefined && tags.building === undefined && tags.amenity === undefined

function gapToGoal(thing: Thing, goal: Goal): number {
  const ends: readonly XY[] = goal.outline ?? [goal.at]
  return Math.min(gapTo(thing, goal.at), ...ends.map((end) => nearestOnLine(end, thing.pts).gap_m))
}

/** The path or trail for walkers that the place is, or stands on. */
function publicWay(around: Around, goal: Goal): Thing | null {
  const ways = around.paths.filter((thing) => isForWalkers(thing.tags))
  return ways.find((thing) => thing.ref === goal.own_ref) ?? ways.find((thing) => gapTo(thing, goal.at) <= ON_THE_PATH_M) ?? null
}

export function accessOf(around: Around, goal: Goal, own: Tags | null, units: readonly LandUnit[], rules: { view_only_max_m: number }): AccessFound {
  const unit = strictest(units)
  const land_kind = unit?.land_kind ?? null
  const byLand = (value: Access, note: string): AccessFound => ({
    access: { value, source: unit!.source, evidence_url: unit!.url, evidence_note: unit!.access_by_kind ? `${note} The record goes by the kind of land.` : note },
    land_kind,
    unit,
  })
  const byMap = (value: Access, ref: string | null, note: string, kind: LandKind | null = land_kind): AccessFound => ({ access: { value, source: 'osm', evidence_url: mapPage(ref), evidence_note: note }, land_kind: kind, unit })

  const shut = privateOnTheMap(around, goal, own)
  const open = unit?.access === 'open'

  // 1. Closed by the land's own record, or private on the map with no land record that says open.
  if (unit?.access === 'closed') return byLand('private', 'The land record says it is closed to the public.')
  // Restricted land that the map calls private is not open either, so the map's word stands.
  if (shut !== null && !open) return byMap('private', shut.ref, shut.what)
  // 2. The two disagree, or the land is open only on terms: undecided.
  const disputed = shut !== null ? 'The land record says open and the map says private.' : unit?.access === 'restricted' ? 'The land record says it is open only on terms.' : null
  if (disputed === null) {
    // 3. Open to the public by the land's record.
    if (open) return byLand('walkable', 'The land record says it is open to the public.')
    // 4. A public way by designation, where the land's record is silent.
    const way = publicWay(around, goal)
    if (way !== null) return byMap('walkable', way.ref, 'The map marks this path for walkers.', land_kind ?? 'public-way')
  }
  // 5. Undecided. Beside a public road it can be looked at from there, which is a guess that a card
  // or the owner corrects.
  const why = disputed ?? 'Nothing says whether the public may enter.'
  const road = nearestRoad(around, goal.at, around.roads.filter((thing) => isPublicRoad(thing.tags)))
  const road_m = road === null ? Infinity : Math.min(road.gap_m, ...(goal.outline ?? []).map((edge) => nearestOnLine(edge, road.thing.pts).gap_m))
  if (road !== null && road_m <= rules.view_only_max_m) return byMap('view-only', road.thing.ref, `${why} A public road passes ${Math.round(road_m)} m away.`)
  return byMap('unknown', null, why)
}
