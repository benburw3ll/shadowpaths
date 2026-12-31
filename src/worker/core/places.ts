// The place rules: how a place is made, how a fact about it is set, and how it moves between its
// states (docs/adr/0003, decisions 5, 9, 12 and 13; docs/adr/0004, decision 5). FROZEN after wave 1.
//
// A rule is a pure function. It takes a draft (the place as it stands, with what is waiting to be
// written) and answers a new draft; `writesOf()` turns a draft into the rows to write. So a request
// and a bulk command on the owner's machine share one set of rules:
//
//   In the Worker:  await changePlace(env.DB, id, at, (d) => setFact(d, { ... }))
//   In a command:   const d = recheckState(setFact(createPlace({ ... }), { ... }), at)
//                   writes.push(...writesOf(d))
//
// `changePlace()` always ends with `recheckState()`. A command that builds drafts calls it itself.
import {
  type Access,
  type CardPeople,
  type CheckFact,
  type Dogs,
  type IsolatedCards,
  type IsolatedGuess,
  type Lack,
  type LandKind,
  type LatLon,
  type ParkingKind,
  type ParkingState,
  type Reach,
  type RetiredReason,
  sourceRank,
} from '../../shared/contracts/core.ts'
import { newId } from '../../shared/ids.ts'
import { distanceM } from './geo.ts'
import { isUsableSpot } from './pickable.ts'
import { type Db, type RowOf, type Write, applyWrites, changedColumns, deleteRows, insertRow, updateRow } from './writes.ts'

export type PlaceRow = RowOf<'places'>
export type SpotRow = RowOf<'parking_spots'>
export type CheckRow = RowOf<'checks'>

/** What one card said about people, for the isolated answer. */
export interface PeopleAnswer {
  people: CardPeople
  walked_on: string | null
  created_at: string
}

/** A place as it stands, with what is waiting to be written. Never changed in place. */
export interface PlaceDraft {
  /** The rows as they are in the database, or null for a place that is being made. */
  readonly stored: { readonly place: PlaceRow; readonly spots: readonly SpotRow[] } | null
  readonly place: PlaceRow
  readonly spots: readonly SpotRow[]
  /** The facts that have a `checks` row behind them, and whether the owner ever set each. */
  readonly facts: ReadonlyMap<CheckFact, { readonly by_owner: boolean }>
  /** The people answers of the place's cards. The last three are enough. */
  readonly people: readonly PeopleAnswer[]
  /** New `checks` rows. */
  readonly checks: readonly CheckRow[]
  /** Other statements: tags, sources, walks that move. */
  readonly also: readonly Write[]
}

/** A rule was asked for something it never does. The message holds no name and no place. */
export class PlaceRuleError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PlaceRuleError'
  }
}

// ---------------------------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------------------------

/** A draft of a place already in the list, from its rows. */
export function draftOf(rows: { place: PlaceRow; spots: readonly SpotRow[]; checks: readonly Pick<CheckRow, 'fact' | 'source'>[]; people?: readonly PeopleAnswer[] }): PlaceDraft {
  const facts = new Map<CheckFact, { by_owner: boolean }>()
  for (const row of rows.checks) facts.set(row.fact, { by_owner: row.source === 'owner' || (facts.get(row.fact)?.by_owner ?? false) })
  return { stored: { place: rows.place, spots: rows.spots }, place: rows.place, spots: rows.spots, facts, people: rows.people ?? [], checks: [], also: [] }
}

/** The rows a draft writes: the place and its spots by what changed, then the rows that point at them. */
export function writesOf(draft: PlaceDraft): Write[] {
  const writes: Write[] = []
  if (draft.stored === null) {
    writes.push(insertRow('places', draft.place))
  } else {
    const changes = changedColumns(draft.stored.place, draft.place)
    if (Object.keys(changes).length > 0) writes.push(updateRow('places', { id: draft.place.id }, changes))
  }
  for (const spot of draft.spots) {
    const before = draft.stored?.spots.find((s) => s.id === spot.id)
    if (!before) {
      writes.push(insertRow('parking_spots', spot))
      continue
    }
    const changes = changedColumns(before, spot)
    if (Object.keys(changes).length > 0) writes.push(updateRow('parking_spots', { id: spot.id }, changes))
  }
  for (const row of draft.checks) writes.push(insertRow('checks', row))
  return [...writes, ...draft.also]
}

function withPlace(draft: PlaceDraft, changes: Partial<PlaceRow>, at: string): PlaceDraft {
  return { ...draft, place: { ...draft.place, ...changes, updated_at: at } }
}

function withSpot(draft: PlaceDraft, spotId: string, changes: Partial<SpotRow>, at: string): PlaceDraft {
  return { ...draft, spots: draft.spots.map((spot) => (spot.id === spotId ? { ...spot, ...changes, updated_at: at } : spot)) }
}

function spotOf(draft: PlaceDraft, spotId: string): SpotRow {
  const spot = draft.spots.find((s) => s.id === spotId)
  if (!spot) throw new PlaceRuleError('That parking spot does not belong to this place.')
  return spot
}

// ---------------------------------------------------------------------------------------------
// Making a place
// ---------------------------------------------------------------------------------------------

export interface NewPlace {
  /** Made by whoever creates the place: the phone for one typed in on a walk. */
  id?: string
  name: string
  summary?: string | null
  /** The source key that brings the place in. */
  source: string
  /** That source's own id for it. With one, a `place_sources` row is written too. */
  source_ref?: string | null
  url?: string | null
  /** Where the thing worth seeing is. Without one the place is `unlocated`. */
  at_point?: LatLon | null
  /** The moment, in UTC. */
  at: string
}

/**
 * A new place. With a point it is a `candidate`; with a name alone it is `unlocated`, which only
 * the seed and the owner may do. Its access and dogs are `unknown` and it has no parking spot, so
 * it can't be picked. A place with no name is refused: no name is ever made up (hard rule 7).
 */
export function createPlace(input: NewPlace): PlaceDraft {
  const name = input.name.trim()
  if (name === '') throw new PlaceRuleError('A place needs a name.')
  const point = input.at_point ?? null
  if (point === null && input.source !== 'seed' && input.source !== 'owner') {
    throw new PlaceRuleError('Only the seed and the owner may add a place with no location.')
  }
  const place: PlaceRow = {
    id: input.id ?? newId(),
    name,
    summary: input.summary ?? null,
    lat: null,
    lon: null,
    state: 'unlocated',
    retired_reason: null,
    merged_into_id: null,
    access: 'unknown',
    access_source: null,
    access_checked_at: null,
    dogs: 'unknown',
    dogs_source: null,
    dogs_checked_at: null,
    dogs_note: null,
    land_kind: null,
    walk_m: null,
    walk_m_source: null,
    isolated_guess: 'unknown',
    isolated_cards: null,
    standout: 0,
    source: input.source,
    source_ref: input.source_ref ?? null,
    created_at: input.at,
    updated_at: input.at,
  }
  let draft: PlaceDraft = { stored: null, place, spots: [], facts: new Map(), people: [], checks: [], also: [] }
  if (input.source_ref) draft = seenBy(draft, { source: input.source, source_ref: input.source_ref, name, url: input.url ?? null, at: input.at })
  if (point) draft = setFact(draft, { fact: 'location', value: point, source: input.source, checked_at: input.at, evidence_url: input.url ?? null })
  return draft
}

/** A source knows this place: adds its record, or moves on the day it was last seen. */
export function seenBy(draft: PlaceDraft, record: { source: string; source_ref: string; name?: string | null; url?: string | null; at: string }): PlaceDraft {
  const write: Write = {
    sql: `INSERT INTO place_sources (source, source_ref, place_id, name, url, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (source, source_ref) DO UPDATE SET
            name = coalesce(excluded.name, name), url = coalesce(excluded.url, url), last_seen_at = excluded.last_seen_at`,
    params: [record.source, record.source_ref, draft.place.id, record.name ?? null, record.url ?? null, record.at, record.at],
  }
  return { ...draft, also: [...draft.also, write] }
}

/**
 * Tags a place. A tag that has no row in `tags` is dropped and counted, never added (docs/adr/0003,
 * decision 4). `known` is the slugs that have one.
 */
export function tagPlace(draft: PlaceDraft, slugs: readonly string[], options: { source: string; at: string; known: ReadonlySet<string> }): { draft: PlaceDraft; dropped: number } {
  const wanted = [...new Set(slugs)]
  const kept = wanted.filter((slug) => options.known.has(slug))
  const writes = kept.map((slug) => insertRow('place_tags', { place_id: draft.place.id, tag_slug: slug, source: options.source, created_at: options.at }, 'ignore'))
  return { draft: { ...draft, also: [...draft.also, ...writes] }, dropped: wanted.length - kept.length }
}

export function untagPlace(draft: PlaceDraft, slugs: readonly string[]): PlaceDraft {
  return { ...draft, also: [...draft.also, ...slugs.map((slug) => deleteRows('place_tags', { place_id: draft.place.id, tag_slug: slug }))] }
}

export interface PlaceDescription {
  name?: string
  summary?: string | null
  land_kind?: LandKind | null
  standout?: boolean
}

/**
 * Sets what is not a checked fact. The owner's words always land. A data set never renames a place
 * and never writes over a summary, unless the summary is the very line named in `replaces` (one the
 * loader itself built from the kind). It leaves `standout` alone where the owner decided the access.
 */
export function describePlace(draft: PlaceDraft, words: PlaceDescription, by: { source: string; at: string; replaces?: string }): PlaceDraft {
  const owner = by.source === 'owner'
  const changes: Partial<PlaceRow> = {}
  if (words.name !== undefined && owner) {
    if (words.name.trim() === '') throw new PlaceRuleError('A place needs a name.')
    changes.name = words.name.trim()
  }
  if (words.summary !== undefined && (owner || draft.place.summary === null || draft.place.summary === by.replaces)) changes.summary = words.summary
  if (words.land_kind !== undefined) changes.land_kind = words.land_kind
  if (words.standout !== undefined && (owner || draft.place.access_source !== 'owner')) changes.standout = words.standout ? 1 : 0
  return Object.keys(changes).length > 0 ? withPlace(draft, changes, by.at) : draft
}

// ---------------------------------------------------------------------------------------------
// Facts
// ---------------------------------------------------------------------------------------------

/** Where a fact came from and when: every fact keeps both (hard rule 7). */
export interface Evidence {
  /** The source key. */
  source: string
  /** When it was found, in UTC. */
  checked_at: string
  evidence_url?: string | null
  /** A line on what the evidence says, in our own words. For a card, the walk's id. */
  evidence_note?: string | null
}

export type Fact =
  | { fact: 'location'; value: LatLon }
  | { fact: 'access'; value: Access }
  | { fact: 'dogs'; value: Dogs; note?: string | null }
  | { fact: 'walk-m'; value: number }
  /** From a card it is what the cards found (`null`: no card speaks); from anything else, the guess. */
  | { fact: 'isolated'; value: IsolatedGuess | null }
  | { fact: 'parking'; spot_id: string; value: ParkingState }
  | { fact: 'reach'; spot_id: string; value: Reach; walk_to_place_m?: number | null; way_in?: WayIn | null }

export interface WayIn {
  lat: number
  lon: number
  note?: string | null
}

/** The least walking a place holds (docs/adr/0003, decision 11). */
export const LEAST_WALK_M = 200

/**
 * Sets a fact and always adds a `checks` row that says who found it and when.
 *
 * The value in force changes only when the source may change it (`mayReplace`). When it may not, the
 * `checks` row is still added, so what the source said can be seen, and the place stays as it was.
 */
export function setFact(draft: PlaceDraft, fact: Fact & Evidence): PlaceDraft {
  const noted = withCheck(draft, fact, valueText(fact), 'spot_id' in fact ? fact.spot_id : null)
  if (!maySet(draft, fact)) return noted
  const { source, checked_at: at } = fact
  switch (fact.fact) {
    case 'location':
      // A location is what an unlocated place was missing (decision 9).
      return withPlace(forgetReach(noted, fact.value, fact), { lat: fact.value.lat, lon: fact.value.lon, ...(draft.place.state === 'unlocated' ? { state: 'candidate' as const } : {}) }, at)
    case 'access':
      return withPlace(noted, { access: fact.value, access_source: source, access_checked_at: at }, at)
    case 'dogs':
      return withPlace(noted, { dogs: fact.value, dogs_source: source, dogs_checked_at: at, dogs_note: fact.note ?? null }, at)
    case 'walk-m':
      return withPlace(noted, { walk_m: Math.max(LEAST_WALK_M, Math.round(fact.value)), walk_m_source: source }, at)
    case 'isolated':
      if (source === 'card') return withPlace(noted, { isolated_cards: fact.value === 'unknown' ? null : fact.value }, at)
      return withPlace(noted, { isolated_guess: fact.value ?? 'unknown' }, at)
    case 'parking':
      return withSpot(noted, fact.spot_id, { state: fact.value, checked_at: at }, at)
    case 'reach': {
      const known = fact.value !== 'unknown'
      return withSpot(
        noted,
        fact.spot_id,
        {
          reach: fact.value,
          walk_to_place_m: known ? roundOrNull(fact.walk_to_place_m ?? spotOf(draft, fact.spot_id).walk_to_place_m) : null,
          ...(fact.way_in === undefined ? {} : wayInColumns(fact.way_in)),
          checked_at: at,
        },
        at,
      )
    }
  }
}

/** A pin that moves further than this may be across a river or a road from where it was. */
const SAME_SPOT_M = 150

/**
 * The way on foot from a parking spot was found for the old pin. When the new one is further off,
 * no spot is known to reach the place until each is checked again (hard rule 5), the owner's own
 * `confirmed` ones too.
 */
function forgetReach(draft: PlaceDraft, to: LatLon, { source, checked_at }: Evidence): PlaceDraft {
  const { lat, lon } = draft.place
  if (lat === null || lon === null || distanceM({ lat, lon }, to) <= SAME_SPOT_M) return draft
  return draft.spots.reduce(
    (next, spot) =>
      withSpot(withCheck(next, { fact: 'reach', source, checked_at, evidence_note: 'the place moved' }, 'unknown', spot.id), spot.id, { reach: 'unknown', walk_to_place_m: null }, checked_at),
    draft,
  )
}

/**
 * Says that a fact still holds, without changing it or whose word it is: the date moves on and a
 * `checks` row is added. A card with no access problem confirms the access this way, and "parking
 * as described" confirms the spot.
 */
export function confirmFact(draft: PlaceDraft, fact: ({ fact: 'access' } | { fact: 'dogs' } | { fact: 'parking'; spot_id: string } | { fact: 'reach'; spot_id: string }) & Evidence): PlaceDraft {
  const at = fact.checked_at
  if (fact.fact === 'access') return withPlace(withCheck(draft, fact, draft.place.access, null), { access_checked_at: at }, at)
  if (fact.fact === 'dogs') return withPlace(withCheck(draft, fact, draft.place.dogs, null), { dogs_checked_at: at }, at)
  const spot = spotOf(draft, fact.spot_id)
  return withSpot(withCheck(draft, fact, fact.fact === 'parking' ? spot.state : spot.reach, spot.id), spot.id, { checked_at: at }, at)
}

function withCheck(draft: PlaceDraft, fact: { fact: CheckFact } & Evidence, value: string, spotId: string | null): PlaceDraft {
  const row: CheckRow = {
    id: newId(),
    place_id: draft.place.id,
    parking_spot_id: spotId,
    fact: fact.fact,
    value,
    source: fact.source,
    evidence_url: fact.evidence_url ?? null,
    evidence_note: fact.evidence_note ?? null,
    checked_at: fact.checked_at,
  }
  const facts = new Map(draft.facts)
  facts.set(fact.fact, { by_owner: fact.source === 'owner' || (facts.get(fact.fact)?.by_owner ?? false) })
  return { ...draft, facts, checks: [...draft.checks, row] }
}

function valueText(fact: Fact): string {
  if (fact.fact === 'location') return `${fact.value.lat.toFixed(5)},${fact.value.lon.toFixed(5)}`
  if (fact.fact === 'walk-m') return String(Math.max(LEAST_WALK_M, Math.round(fact.value)))
  return fact.value ?? 'unknown'
}

const roundOrNull = (metres: number | null) => (metres === null ? null : Math.round(metres))

function wayInColumns(wayIn: WayIn | null): Pick<SpotRow, 'entrance_lat' | 'entrance_lon' | 'entrance_note'> {
  return { entrance_lat: wayIn?.lat ?? null, entrance_lon: wayIn?.lon ?? null, entrance_note: wayIn?.note ?? null }
}

/** Whether the owner's word, typed or on a card, stands behind what is set now. */
export const isOwnWord = (source: string | null) => source !== null && sourceRank(source) > 1

function maySet(draft: PlaceDraft, fact: Fact & Evidence): boolean {
  if (fact.source === 'owner') return true
  if ('spot_id' in fact) {
    const spot = spotOf(draft, fact.spot_id)
    if (isOwnWord(fact.source)) return true
    // A reach of `confirmed` and a state other than `ok` are the owner's word on that spot.
    if (isOwnWord(spot.source) || spot.reach === 'confirmed') return false
    return fact.fact === 'reach' || spot.state === 'ok'
  }
  // A place found posted or fenced stays private until the owner says otherwise (hard rule 6).
  if (fact.fact === 'access' && draft.place.retired_reason === 'private') return false
  // What the cards found about isolated has a column of its own, which only cards write.
  if (fact.fact === 'isolated' && fact.source === 'card') return true
  return mayReplace(fact.fact, holderOf(draft, fact.fact), { value: fact.value, source: fact.source, at: fact.checked_at })
}

/** What somebody said of a fact of a place, and when. */
export interface Word {
  value: unknown
  source: string | null
  at: string | null
}

/**
 * Whether a new word may take the place of the one that holds: a data set never writes over the
 * owner or a card, nor loosens what a dig read, and a card never writes over a later word of the
 * owner's. The one rule for a word that comes in and for the history that is gone through again when
 * a card is taken back (../features/walks/card-effects.ts), so that the two always agree.
 */
export function mayReplace(fact: CheckFact, held: Word, word: Word & { source: string; at: string }): boolean {
  if (word.source === 'owner') return true
  if (loosens(fact, held, word)) return false
  if (!isOwnWord(held.source)) return true
  if (!isOwnWord(word.source)) return false
  // A card against the owner's own correction: the later of the two is what the owner knows now.
  return held.source === 'card' || held.at === null || Date.parse(word.at) > Date.parse(held.at)
}

/**
 * Whether a data set's word would undo what a dig read on a page: that dogs are banned, or that the
 * place is only to look at. No map knows of a sign or a fence, so only the owner, on the place's own
 * page or by a card, says otherwise (hard rules 5 and 6). Found private, it is private all the same.
 */
function loosens(fact: CheckFact, held: Word, word: Word): boolean {
  if (held.source !== 'dig' || word.source === 'dig' || isOwnWord(word.source)) return false
  if (fact === 'access') return held.value === 'view-only' && word.value !== 'private'
  return fact === 'dogs' && held.value === 'banned'
}

/** The word in force. */
function holderOf(draft: PlaceDraft, fact: 'location' | 'access' | 'dogs' | 'walk-m' | 'isolated'): Word {
  const { place } = draft
  if (fact === 'access') return { value: place.access, source: place.access_source, at: place.access_checked_at }
  if (fact === 'dogs') return { value: place.dogs, source: place.dogs_source, at: place.dogs_checked_at }
  if (fact === 'walk-m') return { value: place.walk_m, source: place.walk_m_source, at: null }
  // A location and a guess have no column for their source: once the owner has set one, it is theirs.
  return { value: null, source: draft.facts.get(fact)?.by_owner ? 'owner' : null, at: null }
}

// ---------------------------------------------------------------------------------------------
// Parking spots
// ---------------------------------------------------------------------------------------------

export interface NewSpot extends Evidence {
  id?: string
  lat: number
  lon: number
  kind: ParkingKind
  /** `unknown` when the spot is only near: it is kept for the owner to confirm and does not count. */
  reach: Reach
  walk_to_place_m?: number | null
  way_in?: WayIn | null
  note?: string | null
  /** The source's own id for the spot. A second one with the same id is the same spot. */
  source_ref?: string | null
}

/**
 * Adds a parking spot, or brings the one this source already gave up to date. Its kind, its state
 * and how a person walks from it are written with a `checks` row each for `parking` and `reach`.
 */
export function putSpot(draft: PlaceDraft, input: NewSpot): PlaceDraft {
  if (draft.place.lat === null) throw new PlaceRuleError('A place with no location has no parking spots.')
  const evidence: Evidence = { source: input.source, checked_at: input.checked_at, evidence_url: input.evidence_url, evidence_note: input.evidence_note }
  const known = input.source_ref ? draft.spots.find((s) => s.source === input.source && s.source_ref === input.source_ref) : undefined
  if (known) {
    let next = draft
    const mine = maySet(draft, { fact: 'reach', spot_id: known.id, value: input.reach, ...evidence })
    if (mine) next = withSpot(next, known.id, { lat: input.lat, lon: input.lon, kind: input.kind, note: input.note ?? null }, input.checked_at)
    // A stored drive goes to where the pin was, so a moved pin has none and gets a new one.
    if (mine && (known.lat !== input.lat || known.lon !== input.lon)) next = { ...next, also: [...next.also, deleteRows('drive_times', { parking_spot_id: known.id })] }
    if (known.state === 'ok') next = confirmFact(next, { fact: 'parking', spot_id: known.id, ...evidence })
    return setFact(next, { fact: 'reach', spot_id: known.id, value: input.reach, walk_to_place_m: input.walk_to_place_m, way_in: input.way_in ?? null, ...evidence })
  }
  const spot: SpotRow = {
    id: input.id ?? newId(),
    place_id: draft.place.id,
    lat: input.lat,
    lon: input.lon,
    kind: input.kind,
    state: 'ok',
    reach: input.reach,
    walk_to_place_m: input.reach === 'unknown' ? null : roundOrNull(input.walk_to_place_m ?? null),
    ...wayInColumns(input.way_in ?? null),
    preferred: 0,
    note: input.note ?? null,
    source: input.source,
    source_ref: input.source_ref ?? null,
    checked_at: input.checked_at,
    created_at: input.checked_at,
    updated_at: input.checked_at,
  }
  const added = { ...draft, spots: [...draft.spots, spot] }
  return withCheck(withCheck(added, { fact: 'parking', ...evidence }, spot.state, spot.id), { fact: 'reach', ...evidence }, spot.reach, spot.id)
}

/** Marks the one spot the owner would rather use. */
export function preferSpot(draft: PlaceDraft, spotId: string, at: string): PlaceDraft {
  spotOf(draft, spotId)
  return draft.spots.reduce((next, spot) => (spot.preferred === (spot.id === spotId ? 1 : 0) ? next : withSpot(next, spot.id, { preferred: spot.id === spotId ? 1 : 0 }, at)), draft)
}

/** Sets where the walk starts from a spot (a gate, a gap in the fence), or clears it. */
export function setWayIn(draft: PlaceDraft, spotId: string, wayIn: WayIn | null, at: string): PlaceDraft {
  spotOf(draft, spotId)
  return withSpot(draft, spotId, wayInColumns(wayIn), at)
}

// ---------------------------------------------------------------------------------------------
// States (docs/adr/0003, decision 9)
// ---------------------------------------------------------------------------------------------

/** What the check still lacks. Each of the five points needs its value and a `checks` row behind it. */
export function lacksOf(draft: PlaceDraft): Lack[] {
  const { place, spots, facts } = draft
  const lacks: Lack[] = []
  if (place.lat === null || place.lon === null || !facts.has('location')) lacks.push('location')
  if (!spots.some(isUsableSpot) || !facts.has('parking') || !facts.has('reach')) lacks.push('parking')
  if ((place.access !== 'walkable' && place.access !== 'view-only') || place.access_source === null || !facts.has('access')) lacks.push('access')
  // Any of the three answers will do, once the rule has been looked up.
  if (place.dogs_checked_at === null || !facts.has('dogs')) lacks.push('dogs')
  if (place.walk_m === null || !facts.has('walk-m')) lacks.push('walk-m')
  return lacks
}

/**
 * Puts a place in the state its facts give it: `checked` when nothing is lacking, else `candidate`.
 * A place found `private` is retired for good (hard rule 6). A retired place stays retired.
 */
export function recheckState(draft: PlaceDraft, at: string): PlaceDraft {
  const { place } = draft
  if (place.state === 'retired') return draft
  if (place.access === 'private') return withPlace(draft, { state: 'retired', retired_reason: 'private' }, at)
  const state = place.lat === null ? 'unlocated' : lacksOf(draft).length === 0 ? 'checked' : 'candidate'
  return state === place.state ? draft : withPlace(draft, { state }, at)
}

/**
 * Retires a place for good, with a `checks` row that says on whose word (a card's names its walk). A
 * place already retired keeps its first reason. `private` also sets the access, with its evidence. A
 * duplicate is retired by `mergeInto()`.
 */
export function retire(draft: PlaceDraft, reason: Exclude<RetiredReason, 'duplicate'>, by: Evidence): PlaceDraft {
  if (draft.place.state === 'retired') return draft
  const next = reason === 'private' && draft.place.access !== 'private' ? setFact(draft, { fact: 'access', value: 'private', ...by }) : draft
  return withPlace(withCheck(next, { ...by, fact: 'state' }, 'retired', null), { state: 'retired', retired_reason: reason }, by.checked_at)
}

/**
 * Two rows turned out to be one place. The first is retired as a duplicate that points at the
 * second, and its walks, its sources and its tags move there. The second's isolated answer is
 * worked out again from both sets of cards.
 */
export function mergeInto(from: PlaceDraft, into: PlaceDraft, at: string): { from: PlaceDraft; into: PlaceDraft } {
  const [old, kept] = [from.place.id, into.place.id]
  if (old === kept) throw new PlaceRuleError('A place can not be merged into itself.')
  if (from.place.state === 'retired') throw new PlaceRuleError('A retired place can not be merged. Bring it back first.')
  if (into.place.retired_reason === 'duplicate') throw new PlaceRuleError('That place was itself merged into another. Merge into that one.')
  if (into.place.state === 'unlocated' && from.place.lat !== null) throw new PlaceRuleError('Merge the place with no location into the one that has it.')

  const moves: Write[] = [
    { sql: 'UPDATE walks SET place_id = ? WHERE place_id = ?', params: [kept, old] },
    { sql: 'UPDATE place_sources SET place_id = ? WHERE place_id = ?', params: [kept, old] },
    {
      sql: 'INSERT OR IGNORE INTO place_tags (place_id, tag_slug, source, created_at) SELECT ?, tag_slug, source, created_at FROM place_tags WHERE place_id = ?',
      params: [kept, old],
    },
    // Whatever was merged into the first now points at the second, so one step always finds it.
    { sql: 'UPDATE places SET merged_into_id = ?, updated_at = ? WHERE merged_into_id = ?', params: [kept, at, old] },
  ]
  const retired = withPlace({ ...from, people: [], also: [...from.also, ...moves] }, { state: 'retired', retired_reason: 'duplicate', merged_into_id: kept, isolated_cards: null }, at)

  let next: PlaceDraft = { ...into, people: [...into.people, ...from.people] }
  const isolated = isolatedFromCards(next.people)
  if (isolated !== into.place.isolated_cards) next = setFact(next, { fact: 'isolated', value: isolated, source: 'card', checked_at: at })
  return { from: retired, into: next }
}

/**
 * The owner's own undo of a retirement. The place goes back to the state its facts give it. One
 * that was private comes back with its access `unknown` on the owner's word, so nothing but the
 * owner can make it walkable again. Walks that a merge moved stay where they are. A `checks` row
 * holds the state it came back to.
 */
export function bringBack(draft: PlaceDraft, at: string): PlaceDraft {
  if (draft.place.state !== 'retired') return draft
  let next = draft
  if (draft.place.access === 'private' || draft.place.retired_reason === 'private') next = setFact(next, { fact: 'access', value: 'unknown', source: 'owner', checked_at: at, evidence_note: 'brought back by the owner' })
  next = withPlace(next, { state: next.place.lat === null ? 'unlocated' : 'candidate', retired_reason: null, merged_into_id: null }, at)
  next = recheckState(next, at)
  return withCheck(next, { fact: 'state', source: 'owner', checked_at: at, evidence_note: 'brought back by the owner' }, next.place.state, null)
}

// ---------------------------------------------------------------------------------------------
// Isolated, from the cards (docs/adr/0003, decision 12)
// ---------------------------------------------------------------------------------------------

/** The last walk first: by its day, then by when it was logged. A walk with no day comes last. */
function byLatest(a: PeopleAnswer, b: PeopleAnswer): number {
  return (b.walked_on ?? '').localeCompare(a.walked_on ?? '') || b.created_at.localeCompare(a.created_at)
}

/**
 * What the owner found: from the last three cards that have a people answer, `no` when at least
 * half say crowded, else `yes`. With no such card there is no answer.
 */
export function isolatedFromCards(answers: readonly PeopleAnswer[]): IsolatedCards | null {
  const last = [...answers].sort(byLatest).slice(0, 3)
  if (last.length === 0) return null
  return last.filter((answer) => answer.people === 'crowded').length * 2 >= last.length ? 'no' : 'yes'
}

// ---------------------------------------------------------------------------------------------
// The thin wrappers over D1
// ---------------------------------------------------------------------------------------------

/** Reads a place with all the rules need to know, or null when there is none. */
export async function loadPlace(db: Db, id: string): Promise<PlaceDraft | null> {
  const [place, spots, checks, people] = await Promise.all([
    db.prepare('SELECT * FROM places WHERE id = ?').bind(id).first<PlaceRow>(),
    db.prepare('SELECT * FROM parking_spots WHERE place_id = ? ORDER BY created_at, id').bind(id).all<SpotRow>(),
    db.prepare('SELECT DISTINCT fact, source FROM checks WHERE place_id = ?').bind(id).all<Pick<CheckRow, 'fact' | 'source'>>(),
    db
      .prepare(
        `SELECT c.people, w.walked_on, w.created_at FROM cards c JOIN walks w ON w.id = c.walk_id
          WHERE w.place_id = ? AND c.people IS NOT NULL ORDER BY w.walked_on DESC, w.created_at DESC LIMIT 3`,
      )
      .bind(id)
      .all<PeopleAnswer>(),
  ])
  return place ? draftOf({ place, spots: spots.results, checks: checks.results, people: people.results }) : null
}

/** What a request changes: one rule after another over the same draft. */
export type PlaceMove = (draft: PlaceDraft) => PlaceDraft

/**
 * Reads a place, runs the moves, puts it in the state its facts give it, and writes the lot in one
 * transaction with any other writes handed in (a walk and its card, say). Null when there is no
 * such place, and then nothing is written.
 */
export async function changePlace(db: Db, id: string, at: string, moves: PlaceMove | readonly PlaceMove[], others: readonly Write[] = []): Promise<PlaceDraft | null> {
  const loaded = await loadPlace(db, id)
  if (loaded === null) return null
  const list = typeof moves === 'function' ? [moves] : moves
  const draft = recheckState(
    list.reduce<PlaceDraft>((next, move) => move(next), loaded),
    at,
  )
  await applyWrites(db, [...others, ...writesOf(draft)])
  return draft
}

/** `mergeInto()` over the database. Null when either place is missing. */
export async function mergePlaces(db: Db, fromId: string, intoId: string, at: string): Promise<{ from: PlaceDraft; into: PlaceDraft } | null> {
  const [from, into] = await Promise.all([loadPlace(db, fromId), loadPlace(db, intoId)])
  if (from === null || into === null) return null
  const merged = mergeInto(from, into, at)
  const kept = recheckState(merged.into, at)
  await applyWrites(db, [...writesOf(kept), ...writesOf(merged.from)])
  return { from: merged.from, into: kept }
}
