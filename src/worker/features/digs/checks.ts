// The nine checks (docs/adr/0006, decision 4). A find is a claim, and code checks it against the
// map, the land records and the list before anything is saved. The model's word never makes a place
// walkable, a parking spot usable or dogs allowed: it can only make them more cautious.
import {
  Access,
  type Ask,
  type AssessPoint,
  type Assessment,
  Dogs,
  type DigFindOutcome,
  type DriveMinutes,
  type LatLon,
  ParkingKind,
  type RefPoint,
} from '../../../shared/contracts/core.ts'
import { type DigDrop, DigFind, type DigRegion } from '../../../shared/contracts/digs.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { distanceM } from '../../core/geo.ts'
import { findDuplicate } from '../../core/duplicates.ts'
import { type PlaceDraft, changePlace, createPlace, describePlace, lacksOf, putSpot, recheckState, retire, seenBy, setFact, tagPlace, writesOf } from '../../core/places.ts'
import { type NewRowOf, type Write, applyWrites, insertRow } from '../../core/writes.ts'
import type { Env } from '../../env.ts'
import { logLine } from '../../lib/log.ts'
import { loadSettings } from '../../lib/settings.ts'
import { type MapFeature, type MapShape, mapDataSeam } from '../../seams/map-data/index.ts'
import { assessPlaces } from '../check/index.ts'
import { driveMinutesFor } from '../drive/index.ts'
import { pagesRead } from './answer.ts'
import type { Kind } from './request.ts'

/** A find as the model wrote it, with the id its row will have. */
export interface RawFind {
  id: string
  raw: unknown
}

export interface CheckInput {
  dig_id: string
  ask: Ask
  /** The box that was sent. */
  region: DigRegion
  kinds: readonly Kind[]
  finds: readonly RawFind[]
  /** Every address the tools returned in this dig. */
  read: readonly string[]
}

/** What the checks ask of the rest of the app. A test hands in fakes. */
export interface CheckDeps {
  assess: (env: Env, points: readonly AssessPoint[]) => Promise<Assessment[]>
  drive: (env: Env, startPointId: string, points: readonly RefPoint[]) => Promise<DriveMinutes[] | null>
  /** The map around a few points: only for whether a claimed spot is on a motorway or a trunk road. */
  around: (env: Env, points: readonly RefPoint[], radius_m: number) => Promise<MapFeature[]>
}

/** The real ones: the check, the drive times and the map. */
export const REAL: CheckDeps = { assess: assessPlaces, drive: driveMinutesFor, around: (env, points, radius_m) => mapDataSeam(env).around(points, radius_m) }

export type CheckCounts = Record<DigFindOutcome, number>

/** What an outside service was asked. Plain data: a step of the job keeps it. */
interface Answered {
  /** It did not answer. The job waits and asks again before it gives up on the finds. */
  unread: boolean
}

/** What the map and the land records said of a few finds. */
export interface LookedAt extends Answered {
  assessed: Assessment[]
  /** Other finds still wait for their look. */
  more: boolean
}

/** All that was seen of a dig's finds. */
export interface Looked extends Answered {
  assessed: Assessment[]
  minutes: DriveMinutes[]
  /** The finds whose claimed spot is known not to be on a motorway or a trunk road. */
  off_fast_roads: string[]
}

/**
 * How many finds are looked at in one step of the job. Reading the map around a find is the most
 * work a dig does, and the free plan gives each step little time for it.
 */
export const FINDS_AT_ONCE = 2

/** Checks 1 and 2 and half of 3, which need no map, for every find in order. */
function parse(input: CheckInput, settings: Settings): Parsed[] {
  const wasRead = pagesRead(input.read)
  return input.finds.map(({ id, raw }, i) => first(id, i >= settings['ai.dig_max_finds'] ? null : raw, raw, input, wasRead))
}

const isStanding = (find: Parsed): find is Standing => find.drop === null

/** The finds that still stand, each with its point on the map. */
async function standingPoints(env: Env, input: CheckInput): Promise<(AssessPoint & { find: DigFind })[]> {
  const slugOf = new Map(input.kinds.map((kind) => [kind.label, kind.slug]))
  const standing = parse(input, await loadSettings(env.DB)).filter(isStanding)
  return standing.map(({ id, find }) => ({ ref: id, name: find.name, kind: slugOf.get(find.kind) ?? null, lat: find.lat, lon: find.lon, find }))
}

/** Asks the map and the land records about the next few finds that still stand, and saves nothing. */
export async function lookAtFinds(env: Env, input: CheckInput, deps: CheckDeps = REAL, from = 0): Promise<LookedAt> {
  const all = await standingPoints(env, input)
  const points = all.slice(from, from + FINDS_AT_ONCE).map(({ find: _, ...point }) => point)
  const assessed = points.length === 0 ? [] : ((await orNull(() => deps.assess(env, points))) ?? [])
  return { assessed, more: from + FINDS_AT_ONCE < all.length, unread: points.length > 0 && !assessed.some((one) => one.checked) }
}

/**
 * Asks how far the finds that are on the map are, and which roads their claimed spots are on: one
 * call to each service for all of them together. It saves nothing.
 */
export async function drivesToFinds(env: Env, input: CheckInput, assessed: Assessment[], deps: CheckDeps = REAL): Promise<Looked> {
  const located = (await standingPoints(env, input)).filter(({ ref }) => isLocated(byRef(assessed, ref), input.region))
  if (located.length === 0) return { assessed, minutes: [], off_fast_roads: [], unread: false }
  const minutes = await orNull(() => deps.drive(env, input.ask.start_point_id, located.map(({ ref, lat, lon }) => ({ ref, lat, lon }))))
  // Without its drive time no find can be checked, so nothing else is asked.
  if (minutes === null) return { assessed, minutes: [], off_fast_roads: [], unread: true }

  const wasRead = pagesRead(input.read)
  const claimed = located.flatMap(({ ref, find }) => {
    const spot = claimedSpot(find, wasRead)
    return spot === null ? [] : [{ ref, lat: spot.lat, lon: spot.lon }]
  })
  const roads = claimed.length === 0 ? null : await orNull(() => deps.around(env, claimed, ON_ROAD_M))
  // With no answer from the map nobody knows what road it is on, and the spot is not kept.
  return { assessed, minutes, off_fast_roads: roads === null ? [] : claimed.filter((spot) => !onFastRoad(spot, roads)).map(({ ref }) => ref), unread: false }
}

/**
 * Settles every find, in order, from what was seen: one transaction for each, with its `dig_finds`
 * row in it. A find whose row is there already is left alone, so a step that runs twice saves
 * nothing twice. It calls nothing outside.
 */
export async function saveFinds(env: Env, input: CheckInput, looked: Looked): Promise<CheckCounts> {
  const started = Date.now()
  const settings = await loadSettings(env.DB)
  const { results } = await env.DB.prepare('SELECT id FROM dig_finds WHERE dig_id = ?').bind(input.dig_id).all<{ id: string }>()
  const done = new Set(results.map((row) => row.id))
  for (const find of parse(input, settings).filter(({ id }) => !done.has(id))) {
    if (isStanding(find)) await settleFind(env, input, find, looked, settings, pagesRead(input.read))
    else await applyWrites(env.DB, [rowFor(input.dig_id, find, 'dropped', find.drop, null)])
  }
  const counts = await countFinds(env, input.dig_id)
  logLine('dig_checked', { dig: input.dig_id, finds: input.finds.length, ...counts, ms: Date.now() - started })
  return counts
}

/** The nine checks from end to end. */
export async function checkFinds(env: Env, input: CheckInput, deps: CheckDeps = REAL): Promise<CheckCounts> {
  const assessed: Assessment[] = []
  for (let from = 0, more = true; more; from += FINDS_AT_ONCE) {
    const looked = await lookAtFinds(env, input, deps, from)
    assessed.push(...looked.assessed)
    more = looked.more
  }
  return saveFinds(env, input, await drivesToFinds(env, input, assessed, deps))
}

interface Fallen {
  id: string
  raw: unknown
  find: DigFind | null
  drop: DigDrop
}
interface Standing {
  id: string
  raw: unknown
  find: DigFind
  drop: null
}
type Parsed = Fallen | Standing

/** Checks 1 and 2, and whether the point is in the box that was sent. */
function first(id: string, given: unknown, raw: unknown, input: CheckInput, wasRead: WasRead): Parsed {
  const shape = DigFind.safeParse(given)
  if (!shape.success || !input.kinds.some((kind) => kind.label === shape.data.kind)) return { id, raw, find: null, drop: 'bad-shape' }
  const find = shape.data
  if (!find.pages.some((page) => wasRead(page.url))) return { id, raw, find, drop: 'no-evidence' }
  const { south, west, north, east } = input.region
  const inside = find.lat >= south && find.lat <= north && find.lon >= west && find.lon <= east
  return { id, raw, find, drop: inside ? null : 'no-location' }
}

type WasRead = ReturnType<typeof pagesRead>

const byRef = <T extends { ref: string }>(all: readonly T[], ref: string): T | undefined => all.find((one) => one.ref === ref)

/** An outside service that does not answer is "not checked", never "fine". */
async function orNull<T>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask()
  } catch {
    return null
  }
}

/** Check 3: in a state that is on and was sent, with something on the map to show for it. */
const isLocated = (assessment: Assessment | undefined, region: DigRegion): boolean =>
  assessment?.checked === true && assessment.resolves && assessment.state_key !== null && region.states.includes(assessment.state_key)

/** The longest walk from a parking spot that ADR 0004 lets count. A pin past it is not this place's parking. */
const CLAIMED_SPOT_MAX_M = 1000

/** The spot a find claims, when its page was read, its kind is one of the three and it is near the place. */
function claimedSpot(find: DigFind, wasRead: WasRead) {
  const { parking } = find
  const kind = ParkingKind.safeParse(parking?.kind)
  return parking !== null && kind.success && wasRead(parking.page) && distanceM(find, parking) <= CLAIMED_SPOT_MAX_M ? { ...parking, kind: kind.data, page: parking.page } : null
}

/** Checks 3 to 9 for one find, and what becomes of it. */
async function settleFind(env: Env, input: CheckInput, found: Standing, looked: Looked, settings: Settings, wasRead: WasRead): Promise<void> {
  const { id, find } = found
  const drop = (reason: DigDrop) => applyWrites(env.DB, [rowFor(input.dig_id, found, 'dropped', reason, null)])

  const assessment = byRef(looked.assessed, id)
  if (assessment?.checked !== true) return drop('not-checked')
  if (!isLocated(assessment, input.region)) return drop('no-location')
  const drive_min = byRef(looked.minutes, id)?.drive_min
  if (drive_min === undefined) return drop('not-checked')
  if (drive_min > settings['ask.max_drive_min']) return drop('out-of-range')

  const at = new Date().toISOString()
  const pages = find.pages.filter((page) => wasRead(page.url))
  // Every page is a record of its own, so what a dig read of a place can be seen on it.
  const cite = (draft: PlaceDraft) => pages.reduce((next, page, n) => seenBy(next, { source: 'dig', source_ref: `${id}#${n + 1}`, name: page.title || find.name, url: page.url, at }), draft)

  const known = await findDuplicate(env.DB, { name: find.name, lat: find.lat, lon: find.lon, refs: [] })
  if (known !== null) {
    const row = rowFor(input.dig_id, found, 'known', null, known.place.id)
    if (known.place.state === 'retired') return applyWrites(env.DB, [row])
    await changePlace(env.DB, known.place.id, at, cite, [row])
    return
  }

  const slug = input.kinds.find((kind) => kind.label === find.kind)!.slug
  let draft = createPlace({ name: find.name, summary: find.what_is_there, source: 'dig', source_ref: `${id}#1`, url: pages[0]!.url, at_point: { lat: find.lat, lon: find.lon }, at })
  draft = cite(draft)
  draft = tagPlace(draft, [slug], { source: 'dig', at, known: new Set([slug]) }).draft
  draft = withWhatTheMapSays(draft, assessment, at)
  draft = withWhatTheFindClaims(draft, find, { keep_spot: looked.off_fast_roads.includes(id), id, at }, wasRead)
  draft = recheckState(draft, at)

  const lacks = lacksOf(draft)
  const [outcome, reason]: [DigFindOutcome, string | null] =
    draft.place.state === 'retired' ? ['dropped', 'private'] : draft.place.state === 'checked' ? ['checked', fitsAsk(draft, drive_min, input.ask, settings) ? 'fits' : null] : ['candidate', lacks.join(',')]
  await applyWrites(env.DB, [...writesOf(draft), rowFor(input.dig_id, found, outcome, reason, draft.place.id)])
}

/** Checks 6 to 9 as the map and the land records answer them. Each fact keeps its source. */
function withWhatTheMapSays(draft: PlaceDraft, found: Assessment, at: string): PlaceDraft {
  let next = describePlace(draft, { land_kind: found.land_kind, standout: found.standout }, { source: 'osm', at })
  for (const spot of found.spots) {
    if (spot.on_fast_road) continue
    next = putSpot(next, {
      lat: spot.lat,
      lon: spot.lon,
      kind: spot.kind,
      reach: spot.reach,
      walk_to_place_m: spot.walk_to_place_m,
      way_in: spot.entrance_lat === null || spot.entrance_lon === null ? null : { lat: spot.entrance_lat, lon: spot.entrance_lon, note: spot.entrance_note },
      note: spot.note,
      source: spot.source,
      source_ref: spot.source_ref,
      checked_at: at,
    })
  }
  const evidence = (fact: NonNullable<Assessment['access']>) => ({ source: fact.source, checked_at: at, evidence_url: fact.evidence_url, evidence_note: fact.evidence_note })
  const access = Access.safeParse(found.access?.value)
  if (found.access && access.success) next = setFact(next, { fact: 'access', value: access.data, ...evidence(found.access) })
  const dogs = Dogs.safeParse(found.dogs?.value)
  if (found.dogs && dogs.success) next = setFact(next, { fact: 'dogs', value: dogs.data, note: found.dogs_note, ...evidence(found.dogs) })
  const walk_m = Number(found.walk_m?.value ?? Number.NaN)
  if (found.walk_m && Number.isFinite(walk_m)) next = setFact(next, { fact: 'walk-m', value: walk_m, ...evidence(found.walk_m) })
  return setFact(next, { fact: 'isolated', value: found.isolated_guess, source: 'osm', checked_at: at })
}

/** What the model's word may change, each time only with a page that was read, and only to be more careful. */
function withWhatTheFindClaims(draft: PlaceDraft, find: DigFind, { keep_spot, id, at }: { keep_spot: boolean; id: string; at: string }, wasRead: WasRead): PlaceDraft {
  let next = draft
  const spot = claimedSpot(find, wasRead)
  if (spot !== null && keep_spot) {
    // Kept for the owner to confirm. Until then its reach is unknown, and it does not count.
    next = putSpot(next, { lat: spot.lat, lon: spot.lon, kind: spot.kind, reach: 'unknown', note: spot.note || null, source: 'dig', source_ref: id, checked_at: at, evidence_url: spot.page })
  }
  if (find.dogs_claim === 'banned' && wasRead(find.dogs_page)) {
    next = setFact(next, { fact: 'dogs', value: 'banned', source: 'dig', checked_at: at, evidence_url: find.dogs_page })
  }
  if (wasRead(find.access_page)) {
    const evidence = { source: 'dig', checked_at: at, evidence_url: find.access_page, evidence_note: find.access_note || null }
    if (find.access_claim === 'private') next = retire(next, 'private', evidence)
    if (find.access_claim === 'view-only' && next.place.access !== 'private') next = setFact(next, { fact: 'access', value: 'view-only', ...evidence })
  }
  return next
}

/** Whether asking again would find this place: the ask's own band, a walk long enough, and dogs. */
function fitsAsk({ place }: PlaceDraft, drive_min: number, ask: Ask, settings: Settings): boolean {
  const walk_m = ask.walk_min * settings['ask.walk_pace_m_per_min'] * settings['ask.walk_fit_ratio']
  return (
    place.access === 'walkable' &&
    place.dogs !== 'banned' &&
    Math.abs(drive_min - ask.drive_min) <= settings['ask.flex_accept_min'] &&
    (place.walk_m ?? 0) >= walk_m &&
    !(ask.isolated && place.isolated_guess === 'no')
  )
}

/** The record of a find, whatever became of it. A dropped one is kept here and nowhere else. */
function rowFor(dig_id: string, { id, raw, find }: Parsed, outcome: DigFindOutcome, reason: string | null, place_id: string | null): Write {
  const name = find?.name ?? (typeof raw === 'object' && raw !== null && 'name' in raw && typeof raw.name === 'string' ? raw.name.slice(0, 120) : '')
  const row: NewRowOf<'dig_finds'> = { id, dig_id, name, pages_json: JSON.stringify(find?.pages ?? []), outcome, reason, place_id, created_at: new Date().toISOString() }
  if (find === null) return insertRow('dig_finds', row, 'ignore')
  const { what_is_there, lat, lon, kind, parking, access_claim, access_page, access_note, dogs_claim, dogs_page } = find
  return insertRow('dig_finds', { ...row, what_is_there, lat, lon, claims_json: JSON.stringify({ kind, parking, access_claim, access_page, access_note, dogs_claim, dogs_page }) }, 'ignore')
}

export async function countFinds(env: Env, digId: string): Promise<CheckCounts> {
  const { results } = await env.DB.prepare('SELECT outcome, count(*) AS n FROM dig_finds WHERE dig_id = ? GROUP BY outcome').bind(digId).all<{ outcome: DigFindOutcome; n: number }>()
  return { checked: 0, candidate: 0, known: 0, dropped: 0, ...Object.fromEntries(results.map((row) => [row.outcome, row.n])) }
}

// ---------------------------------------------------------------------------------------------
// Is a claimed spot on a motorway or a trunk road? Those never have a parking spot (ADR 0004).
// ---------------------------------------------------------------------------------------------

/** A pin this near the middle of a road is on it, its shoulder or its ramp. */
const ON_ROAD_M = 30
const FAST_ROAD = /^(motorway|trunk)(_link)?$/

function onFastRoad(spot: LatLon, features: readonly MapFeature[]): boolean {
  return features.some((feature) => FAST_ROAD.test(feature.tags.highway ?? '') && metresTo(spot, feature.shape) <= ON_ROAD_M)
}

function metresTo(from: LatLon, shape: MapShape): number {
  if (shape.type === 'point') return distanceM(from, shape.at)
  const points = shape.type === 'line' ? shape.along : shape.outline
  return points.reduce((least, point, i) => Math.min(least, distanceM(from, nearestOn(from, points[i - 1] ?? point, point))), Infinity)
}

/** The point of a short stretch of road nearest to a pin. Over such a distance the ground is flat. */
function nearestOn(from: LatLon, a: LatLon, b: LatLon): LatLon {
  const across = Math.cos((from.lat * Math.PI) / 180)
  const [dx, dy] = [(b.lon - a.lon) * across, b.lat - a.lat]
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((from.lon - a.lon) * across * dx + (from.lat - a.lat) * dy) / length))
  return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) }
}
