// What a card does to the place it was walked at (docs/adr/0003, decision 13), and how a changed or
// removed answer is taken back.
//
// Pure rules over a draft, like the ones in core/places.ts, which make every move they can. Taking
// an answer back is not a move any source may make, so `putBack` writes those columns itself: never
// a state, and always with a `checks` row. Only what the one answer did is taken back, and only
// while it stands: a later word from anyone else stays.
import { type Access, type CardParking, type CardPeople, type ParkingState, type Rating, sourceRank } from '../../../shared/contracts/core.ts'
import type { PlaceChange } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { isUsableSpot } from '../../core/pickable.ts'
import { type CheckRow, type Evidence, type PlaceDraft, type PlaceRow, type SpotRow, confirmFact, isolatedFromCards, recheckState, retire, setFact } from '../../core/places.ts'

/** One walk as the rules see it. The note is not in it: nothing reads a note. */
export interface Visit {
  walk_id: string
  walked_on: string | null
  /** When the walk was logged. */
  logged_at: string
  /** The card's time. An answer changed later still speaks of the same visit. */
  at: string
  parking_spot_id: string | null
  rating: Rating
  parking: CardParking | null
  people: CardPeople | null
  access_problem: boolean | null
}

/** What was found about a place before and beside this card. */
export interface History {
  /** The place's other walks, with what their cards say now. */
  others: readonly Visit[]
  /** Its `checks` rows about parking, reach and access, in the order they were written. */
  checks: readonly Pick<CheckRow, 'fact' | 'value' | 'source' | 'parking_spot_id' | 'checked_at' | 'evidence_note'>[]
}

/**
 * Applies a card to its place. `before` is the card as it was stored, or null for a new one; `after`
 * is what it says now, or null when the walk is being removed. Only an answer that changed does
 * anything, and what the old one did is taken back first. `now` is the moment of the change.
 */
export function applyCard(draft: PlaceDraft, change: { before: Visit | null; after: Visit | null; record: History; now: string }): PlaceDraft {
  const { before, after, record, now } = change
  const parking = (visit: Visit | null) => (visit?.parking_spot_id ? visit.parking : null)
  const parkingChanged = parking(before) !== parking(after) || before?.parking_spot_id !== after?.parking_spot_id
  const accessChanged = (before?.access_problem ?? null) !== (after?.access_problem ?? null)

  let next = draft
  if (before && parkingChanged) next = undoParking(next, before, record, now)
  if (before && accessChanged) next = undoAccess(next, before, record, now)
  if (after && parkingChanged) next = applyParking(next, after, record)
  if (after && accessChanged) next = applyAccess(next, after)
  next = applyPeople(next, before, after, record, now)
  // Changing the rating back does not bring the place back: that is an action of its own.
  if (after?.rating === 'never-again' && before?.rating !== 'never-again') next = retire(next, 'never-again', evidenceOf(after))
  return recheckState(next, now)
}

/** Every row a card adds names its walk, so a change can be traced to it. */
const evidenceOf = (visit: Visit, at = visit.at): Evidence => ({ source: 'card', checked_at: at, evidence_note: visit.walk_id })

const time = (at: string | null) => (at === null ? 0 : Date.parse(at))
const isOwnWord = (source: string | null) => source !== null && sourceRank(source) > 1
const latest = (moments: readonly string[]) => moments.reduce<string | null>((last, at) => (time(at) > time(last) ? at : last), null)

// ---------------------------------------------------------------------------------------------
// The answers
// ---------------------------------------------------------------------------------------------

/** The spot a visit used, while it is still there. One that is gone stays gone. */
const spotUsed = (draft: PlaceDraft, visit: Visit) => draft.spots.find((spot) => spot.id === visit.parking_spot_id && spot.state !== 'gone')

function applyParking(draft: PlaceDraft, visit: Visit, record: History): PlaceDraft {
  const spot = spotUsed(draft, visit)
  if (!spot || visit.parking === null) return draft
  const about = { spot_id: spot.id, ...evidenceOf(visit) }
  if (visit.parking === 'bad') {
    // The owner put the spot right after this visit: that is the later word.
    const corrected = record.checks.some((row) => row.fact === 'parking' && row.parking_spot_id === spot.id && row.source === 'owner' && time(row.checked_at) > time(visit.at))
    return corrected ? draft : setFact(draft, { fact: 'parking', value: 'flagged', ...about })
  }
  const confirmed = time(visit.at) > time(spot.checked_at) ? confirmFact(draft, { fact: 'parking', ...about }) : draft
  // The way in came into doubt after this visit, so the visit doesn't speak of it as it is now.
  const word = lastWordOnReach(spot.id, record)
  const doubted = word?.known === false && time(word.at) > time(visit.at)
  return spot.reach === 'unknown' && !doubted ? setFact(confirmed, { fact: 'reach', value: 'confirmed', ...about }) : confirmed
}

/** The note core/places.ts leaves on each spot when the pin moves away from it, whoever moved it. */
const PLACE_MOVED = 'the place moved'

/**
 * The last word on whether a person can walk from a spot, this card's own left out: the owner's, a
 * pin that moved, or another card that found the parking as described. A data set's is not one.
 */
function lastWordOnReach(spotId: string, { checks, others }: History): { at: string; known: boolean } | null {
  const words = [
    ...checks
      .filter((row) => row.fact === 'reach' && row.parking_spot_id === spotId && (row.source === 'owner' || row.evidence_note === PLACE_MOVED))
      .map((row) => ({ at: row.checked_at, known: row.value !== 'unknown' })),
    ...others.filter((other) => other.parking_spot_id === spotId && other.parking === 'as-described').map((other) => ({ at: other.at, known: true })),
  ]
  // Of two at the same moment, the one written last stands.
  return words.reduce<(typeof words)[number] | null>((last, word) => (last === null || time(word.at) >= time(last.at) ? word : last), null)
}

function applyAccess(draft: PlaceDraft, visit: Visit): PlaceDraft {
  if (visit.access_problem === null) return draft
  if (visit.access_problem) return setFact(draft, { fact: 'access', value: 'unknown', ...evidenceOf(visit) })
  return time(visit.at) > time(draft.place.access_checked_at) ? confirmFact(draft, { fact: 'access', ...evidenceOf(visit) }) : draft
}

function applyPeople(draft: PlaceDraft, before: Visit | null, after: Visit | null, { others }: History, now: string): PlaceDraft {
  const answers = [...others, ...(after ? [after] : [])].flatMap((visit) => (visit.people === null ? [] : [{ people: visit.people, walked_on: visit.walked_on, created_at: visit.logged_at }]))
  const value = isolatedFromCards(answers)
  const visit = after ?? before
  if (visit === null || value === draft.place.isolated_cards) return draft
  return setFact(draft, { fact: 'isolated', value, ...evidenceOf(visit, before ? now : visit.at) })
}

// ---------------------------------------------------------------------------------------------
// Taking an answer back
// ---------------------------------------------------------------------------------------------

/** Writes what a fact was before a card spoke, with a `checks` row that names the card's walk. */
function putBack(draft: PlaceDraft, visit: Visit, now: string, was: { place: Partial<PlaceRow> } | { spot: SpotRow; columns: Partial<SpotRow> }, row: Pick<CheckRow, 'fact' | 'value'>): PlaceDraft {
  const spot = 'spot' in was ? was.spot : null
  const { evidence_note = null, source } = evidenceOf(visit)
  const check: CheckRow = { id: newId(), place_id: draft.place.id, parking_spot_id: spot?.id ?? null, ...row, source, evidence_url: null, evidence_note, checked_at: now }
  const checks = [...draft.checks, check]
  if ('place' in was) return { ...draft, place: { ...draft.place, ...was.place, updated_at: now }, checks }
  return { ...draft, spots: draft.spots.map((s) => (s.id === was.spot.id ? { ...s, ...was.columns, updated_at: now } : s)), checks }
}

function undoParking(draft: PlaceDraft, visit: Visit, record: History, now: string): PlaceDraft {
  const spot = spotUsed(draft, visit)
  if (!spot || visit.parking === null) return draft
  const rows = record.checks.filter((row) => row.parking_spot_id === spot.id && row.source !== 'card')
  const cards = record.others.filter((other) => other.parking_spot_id === spot.id && other.parking !== null)
  const checked_at = latest([...rows.map((row) => row.checked_at), ...cards.map((card) => card.at)]) ?? spot.created_at

  if (visit.parking === 'bad') {
    const state = spotStateWithout(rows, cards)
    return spot.state !== 'flagged' || state === 'flagged' ? draft : putBack(draft, visit, now, { spot, columns: { state, checked_at } }, { fact: 'parking', value: state })
  }
  let next = draft
  if (time(spot.checked_at) === time(visit.at)) next = putBack(next, visit, now, { spot, columns: { checked_at } }, { fact: 'parking', value: spot.state })
  // This card is what said a person can walk from here, unless the last word without it says so too.
  const saidSo = record.checks.some((row) => row.fact === 'reach' && row.source === 'card' && row.parking_spot_id === spot.id)
  const saidByOthers = lastWordOnReach(spot.id, record)?.known ?? false
  if (spot.reach === 'confirmed' && saidSo && !saidByOthers) next = putBack(next, visit, now, { spot, columns: { reach: 'unknown', walk_to_place_m: null } }, { fact: 'reach', value: 'unknown' })
  return next
}

/** What the spot's state is by everyone else's word, in the order they gave it. */
function spotStateWithout(rows: History['checks'], cards: readonly Visit[]): ParkingState {
  const words = [
    ...rows.filter((row) => row.fact === 'parking').map((row) => ({ at: row.checked_at, own: isOwnWord(row.source), state: row.value as ParkingState })),
    ...cards.filter((card) => card.parking === 'bad').map((card) => ({ at: card.at, own: true, state: 'flagged' as const })),
  ].sort((a, b) => time(a.at) - time(b.at))
  // A data set never clears a spot that was found bad.
  return words.reduce<ParkingState>((state, word) => (word.own || state === 'ok' ? word.state : state), 'ok')
}

type AccessHeld = Pick<PlaceRow, 'access' | 'access_source' | 'access_checked_at'>

function undoAccess(draft: PlaceDraft, visit: Visit, record: History, now: string): PlaceDraft {
  const { place } = draft
  // A place found posted or fenced stays private (hard rule 6).
  if (visit.access_problem === null || place.access === 'private' || place.retired_reason === 'private') return draft
  const was = accessWithout(record)
  if (visit.access_problem) {
    const stands = place.access === 'unknown' && place.access_source === 'card'
    return stands && was.access_source !== 'card' ? putBack(draft, visit, now, { place: was }, { fact: 'access', value: was.access }) : draft
  }
  if (time(place.access_checked_at) !== time(visit.at)) return draft
  return putBack(draft, visit, now, { place: { access_checked_at: was.access_checked_at } }, { fact: 'access', value: place.access })
}

/** Who holds the access by everyone else's word, in the order they gave it (`maySet` in core/places.ts). */
function accessWithout({ checks, others }: History): AccessHeld {
  const words = [
    ...checks.filter((row) => row.fact === 'access' && row.source !== 'card').map((row) => ({ at: row.checked_at, source: row.source, value: row.value as Access })),
    // A card with no problem confirms what holds.
    ...others.filter((other) => other.access_problem !== null).map((other) => ({ at: other.at, source: 'card', value: other.access_problem ? ('unknown' as const) : null })),
  ].sort((a, b) => time(a.at) - time(b.at))
  return words.reduce<AccessHeld>(
    (held, word) => {
      if (word.value === null) return { ...held, access_checked_at: word.at }
      if (isOwnWord(held.access_source) && !isOwnWord(word.source)) return held
      return { access: word.value, access_source: word.source, access_checked_at: word.at }
    },
    { access: 'unknown', access_source: null, access_checked_at: null },
  )
}

// ---------------------------------------------------------------------------------------------
// What changed
// ---------------------------------------------------------------------------------------------

/** What a draft changes on its place, for the screen to say. */
export function changesOf(draft: PlaceDraft): PlaceChange[] {
  const [was, is] = [draft.stored?.place, draft.place]
  const spots = draft.spots.flatMap((spot) => {
    const before = draft.stored?.spots.find((s) => s.id === spot.id)
    return before ? [{ before, spot }] : []
  })
  const changes: [PlaceChange, boolean][] = [
    ['place-retired', is.state === 'retired' && was?.state !== 'retired'],
    ['place-back', was?.state === 'retired' && is.state !== 'retired'],
    ['spot-flagged', spots.some(({ before, spot }) => before.state !== 'flagged' && spot.state === 'flagged')],
    ['no-spot-left', (draft.stored?.spots.some(isUsableSpot) ?? false) && !draft.spots.some(isUsableSpot)],
    ['spot-cleared', spots.some(({ before, spot }) => before.state === 'flagged' && spot.state === 'ok')],
    ['way-in-confirmed', spots.some(({ before, spot }) => before.reach === 'unknown' && spot.reach === 'confirmed')],
    ['access-unknown', is.access === 'unknown' && is.access_source === 'card' && was?.access_source !== 'card'],
    ['access-back', was?.access === 'unknown' && was.access_source === 'card' && is.access_source !== 'card'],
    ['needs-check', was?.state === 'checked' && is.state === 'candidate'],
    ['isolated', is.isolated_cards === 'yes' && was?.isolated_cards !== 'yes'],
    ['not-isolated', is.isolated_cards === 'no' && was?.isolated_cards !== 'no'],
  ]
  return changes.flatMap(([change, happened]) => (happened ? [change] : []))
}
