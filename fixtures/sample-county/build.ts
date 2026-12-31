// Turns a short description of an invented place into its rows, through the app's own place rules,
// so a fixture can never be in a state the app itself could not reach. FROZEN after wave 1.
import type { Access, CardPeople, Dogs, IsolatedGuess, LandKind, LatLon, ParkingKind, Rating, Reach, RetiredReason } from '../../src/shared/contracts/core.ts'
import { type PeopleAnswer, type PlaceDraft, createPlace, describePlace, isolatedFromCards, mergeInto, preferSpot, putSpot, recheckState, retire, setFact } from '../../src/worker/core/places.ts'
import type { NewRowOf } from '../../src/worker/core/writes.ts'

/** When every fixture was loaded and checked. */
export const LOADED_AT = '2026-12-01T12:00:00.000Z'

/** The kinds of row an id below can stand for. */
const KINDS = { place: 1, spot: 2, check: 3, walk: 4, start: 5, pull: 6 } as const

/** A fixed id that passes as a UUID version 7, so a test and a screenshot can name a row. */
export function fixtureId(kind: keyof typeof KINDS, n: number, part = 0): string {
  return `01930000-000${KINDS[kind]}-7000-8000-${String(n).padStart(6, '0')}${String(part).padStart(6, '0')}`
}

export interface SpotSpec {
  kind: ParkingKind
  /** `unknown`: it is only near, and does not count. */
  reach: Reach
  /** Metres from the place, north and east. */
  north: number
  east: number
  walk?: number
  note?: string
  /** The way in, in metres from the place, with its line. */
  way_in?: { north: number; east: number; note: string }
  preferred?: boolean
  gone?: boolean
  source?: string
}

export interface WalkSpec {
  /** The day, or null for a seed walk that has none. */
  on: string | null
  /** A card with the rating alone is what the seed brings. */
  rating?: Rating
  parking?: 'as-described' | 'bad'
  people?: CardPeople
  access_problem?: boolean
  would_come_back?: boolean
  note?: string
}

export interface PlaceSpec {
  n: number
  name: string
  what?: string
  /** Where it is. None: it is `unlocated`. */
  at?: LatLon
  source: string
  tags?: string[]
  /** Other sources that know it. */
  also_in?: string[]
  land?: LandKind
  access?: Access
  access_by?: string
  dogs?: Dogs
  dogs_note?: string
  walk_m?: number
  isolated?: IsolatedGuess
  standout?: boolean
  spots?: SpotSpec[]
  walks?: WalkSpec[]
  retired?: Exclude<RetiredReason, 'duplicate' | 'never-again'>
  /** The number of the place this one turned out to be. */
  same_as?: number
}

export interface PlaceRows {
  places: NewRowOf<'places'>[]
  parking_spots: NewRowOf<'parking_spots'>[]
  place_tags: NewRowOf<'place_tags'>[]
  place_sources: NewRowOf<'place_sources'>[]
  checks: NewRowOf<'checks'>[]
  walks: NewRowOf<'walks'>[]
  cards: NewRowOf<'cards'>[]
}

const METRES_PER_DEGREE = 111_195

function offset(from: LatLon, north: number, east: number): LatLon {
  const round = (degrees: number) => Math.round(degrees * 1e5) / 1e5
  return { lat: round(from.lat + north / METRES_PER_DEGREE), lon: round(from.lon + east / (METRES_PER_DEGREE * Math.cos((from.lat * Math.PI) / 180))) }
}

const page = (source: string, n: number) => `https://example.com/${source}/${n}`
const cardTime = (day: string | null) => (day === null ? LOADED_AT : `${day}T22:00:00.000Z`)

function buildDraft(spec: PlaceSpec): PlaceDraft {
  const { n, source } = spec
  const from = (by: string, note: string) => ({ source: by, checked_at: LOADED_AT, evidence_url: page(by, n), evidence_note: note })
  let draft = createPlace({ id: fixtureId('place', n), name: spec.name, summary: spec.what, source, source_ref: `fixture-${n}`, url: page(source, n), at_point: spec.at, at: LOADED_AT })
  draft = describePlace(draft, { land_kind: spec.land ?? null, standout: spec.standout ?? false }, { source: 'zz-parks', at: LOADED_AT })

  spec.spots?.forEach((spot, i) => {
    const pin = offset(spec.at!, spot.north, spot.east)
    draft = putSpot(draft, {
      id: fixtureId('spot', n, i + 1),
      ...pin,
      kind: spot.kind,
      reach: spot.reach,
      walk_to_place_m: spot.walk ?? null,
      way_in: spot.way_in ? { ...offset(spec.at!, spot.way_in.north, spot.way_in.east), note: spot.way_in.note } : null,
      note: spot.note,
      source_ref: `fixture-${n}-${i + 1}`,
      ...from(spot.source ?? 'osm', 'Mapped parking.'),
    })
    if (spot.preferred) draft = preferSpot(draft, fixtureId('spot', n, i + 1), LOADED_AT)
    if (spot.gone) draft = setFact(draft, { fact: 'parking', spot_id: fixtureId('spot', n, i + 1), value: 'gone', source: 'owner', checked_at: LOADED_AT, evidence_note: 'It is fenced off now.' })
  })
  if (spec.access && spec.access !== 'unknown') draft = setFact(draft, { fact: 'access', value: spec.access, ...from(spec.access_by ?? 'padus', 'The land record says so.') })
  if (spec.dogs) draft = setFact(draft, { fact: 'dogs', value: spec.dogs, note: spec.dogs_note, ...from('zz-parks', 'The rule for this kind of land.') })
  if (spec.walk_m) draft = setFact(draft, { fact: 'walk-m', value: spec.walk_m, ...from('osm', 'Measured along mapped paths.') })
  if (spec.isolated) draft = setFact(draft, { fact: 'isolated', value: spec.isolated, ...from('osm', 'A guess from what is around it.') })
  draft = recheckState(draft, LOADED_AT)
  if (spec.retired) draft = retire(draft, spec.retired, from('owner', 'The owner said so.'))
  return draft
}

/** What a card does to its place (docs/adr/0003, decision 13), for the answers the fixtures use. */
function applyCards(draft: PlaceDraft, spec: PlaceSpec): PlaceDraft {
  const people: PeopleAnswer[] = []
  for (const [i, walk] of (spec.walks ?? []).entries()) {
    const at = cardTime(walk.on)
    const card = { source: 'card', checked_at: at, evidence_note: fixtureId('walk', spec.n, i + 1) }
    const spot = draft.spots[0]
    if (spot && walk.parking === 'bad') draft = setFact(draft, { fact: 'parking', spot_id: spot.id, value: 'flagged', ...card })
    if (walk.access_problem) draft = setFact(draft, { fact: 'access', value: 'unknown', ...card })
    if (walk.people) {
      people.push({ people: walk.people, walked_on: walk.on, created_at: at })
      draft = setFact(draft, { fact: 'isolated', value: isolatedFromCards(people), ...card })
    }
    draft = walk.rating === 'never-again' ? retire(draft, 'never-again', card) : recheckState(draft, at)
  }
  return draft
}

/** The rows of every place, with fixed ids. */
export function buildPlaces(specs: readonly PlaceSpec[]): PlaceRows {
  const drafts = new Map(specs.map((spec) => [spec.n, applyCards(buildDraft(spec), spec)]))
  for (const spec of specs) {
    if (spec.same_as === undefined) continue
    const merged = mergeInto(drafts.get(spec.n)!, drafts.get(spec.same_as)!, LOADED_AT)
    drafts.set(spec.n, merged.from)
    drafts.set(spec.same_as, merged.into)
  }
  const rows: PlaceRows = { places: [], parking_spots: [], place_tags: [], place_sources: [], checks: [], walks: [], cards: [] }
  for (const spec of specs) {
    const draft = drafts.get(spec.n)!
    const place_id = draft.place.id
    // What a merge moved belongs to the place it turned out to be.
    const kept_id = spec.same_as === undefined ? place_id : fixtureId('place', spec.same_as)
    rows.places.push(draft.place)
    rows.parking_spots.push(...draft.spots)
    rows.checks.push(...draft.checks.map((row, i) => ({ ...row, id: fixtureId('check', spec.n, i + 1) })))
    rows.place_tags.push(...(spec.tags ?? []).map((tag_slug) => ({ place_id, tag_slug, source: spec.source, created_at: LOADED_AT })))
    for (const source of [spec.source, ...(spec.also_in ?? [])]) {
      rows.place_sources.push({ source, source_ref: `fixture-${spec.n}`, place_id: kept_id, name: spec.name, url: page(source, spec.n), first_seen_at: LOADED_AT, last_seen_at: LOADED_AT })
    }
    for (const [i, walk] of (spec.walks ?? []).entries()) {
      const id = fixtureId('walk', spec.n, i + 1)
      const at = cardTime(walk.on)
      const spot = draft.spots[0]?.id ?? null
      rows.walks.push({ id, place_id: kept_id, parking_spot_id: walk.on === null ? null : spot, walked_on: walk.on, origin: walk.on === null ? 'seed' : 'log', memo: null, created_at: at })
      if (walk.rating) {
        rows.cards.push({
          walk_id: id,
          rating: walk.rating,
          parking: walk.parking ?? null,
          people: walk.people ?? null,
          access_problem: walk.access_problem === undefined ? null : walk.access_problem ? 1 : 0,
          would_come_back: walk.would_come_back === undefined ? null : walk.would_come_back ? 1 : 0,
          note: walk.note ?? null,
          created_at: at,
          updated_at: at,
        })
      }
    }
  }
  return rows
}
