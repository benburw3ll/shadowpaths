// Reading, saving and removing one walk with its card (docs/adr/0003, decision 7).
import type { CardAnswers, WalkInput, WalkSaved, WalkView } from '../../../shared/contracts/walks.ts'
import { type PlaceDraft, type SpotRow, bringBack, changePlace, createPlace, loadPlace, writesOf } from '../../core/places.ts'
import { type Db, type RowOf, type Write, applyWrites, changedColumns, deleteRows, insertRow, updateRow } from '../../core/writes.ts'
import { badRequest, conflict, notFound, refused } from '../../lib/errors.ts'
import { type History, type Visit, applyCard, changesOf } from './card-effects.ts'
import { FIRST_TAG_SQL, spotView } from './places.ts'

type WalkRow = RowOf<'walks'>
type CardRow = RowOf<'cards'>
type PlaceOfWalk = NonNullable<WalkView['place']>

const DAY_MS = 86_400_000

const yesNo = (answer: boolean | null) => (answer === null ? null : answer ? 1 : 0)
const answer = (stored: 0 | 1 | null) => (stored === null ? null : stored === 1)

const cardOf = (row: CardRow): CardAnswers => ({
  rating: row.rating,
  parking: row.parking,
  people: row.people,
  access_problem: answer(row.access_problem),
  would_come_back: answer(row.would_come_back),
  note: row.note,
})

const cardColumns = (card: CardAnswers) => ({ ...card, access_problem: yesNo(card.access_problem), would_come_back: yesNo(card.would_come_back) }) satisfies Partial<CardRow>

/** A walk and its card as they are stored. */
async function stored(db: Db, id: string): Promise<{ walk: WalkRow; card: CardRow | null } | null> {
  const [walk, card] = await Promise.all([
    db.prepare('SELECT * FROM walks WHERE id = ?').bind(id).first<WalkRow>(),
    db.prepare('SELECT * FROM cards WHERE walk_id = ?').bind(id).first<CardRow>(),
  ])
  return walk && { walk, card }
}

/** One walk as a screen shows it, or null when there is none. */
export async function readWalk(db: Db, id: string): Promise<WalkView | null> {
  const found = await stored(db, id)
  if (found === null) return null
  const { walk, card } = found
  const [place, spot] = await Promise.all([
    db.prepare(`SELECT p.id, p.name, p.state, p.retired_reason, p.lat, p.lon, ${FIRST_TAG_SQL} AS tag FROM places p WHERE p.id = ?`).bind(walk.place_id).first<PlaceOfWalk>(),
    db.prepare('SELECT * FROM parking_spots WHERE id = ?').bind(walk.parking_spot_id).first<SpotRow>(),
  ])
  const { id: walkId, walked_on, origin, memo, created_at } = walk
  return { id: walkId, walked_on, origin, memo, created_at, place, parking_spot: spot && spotView(spot), card: card && cardOf(card) }
}

/** The place a walk is at: one in the list, or a new one on the owner's word. */
async function placeFor(db: Db, input: WalkInput, at: string): Promise<PlaceDraft> {
  if (input.new_place) {
    const { id, name, at: point } = input.new_place
    // A place that is there already was made by an earlier send of the same walk.
    return (await loadPlace(db, id)) ?? createPlace({ id, name, source: 'owner', at_point: point, at })
  }
  let known = await loadPlace(db, input.place_id!)
  // It turned out to be another place since the phone read it.
  if (known?.place.merged_into_id) known = await loadPlace(db, known.place.merged_into_id)
  if (known === null) throw notFound('That place is not in the list any more.')
  return known
}

/** What a walk and its card say, for the rules. A walk with no card says nothing. */
const visitOf = (walk: Pick<WalkRow, 'id' | 'walked_on' | 'parking_spot_id' | 'created_at'>, card: Omit<CardAnswers, 'note'>, at: string): Visit => ({
  walk_id: walk.id,
  walked_on: walk.walked_on,
  logged_at: walk.created_at,
  at,
  parking_spot_id: walk.parking_spot_id,
  rating: card.rating,
  parking: card.parking,
  people: card.people,
  access_problem: card.access_problem,
})

/** What was found about a place, without the walk named. No note is read. */
async function historyOf(db: Db, placeId: string, walkId: string): Promise<History> {
  const [cards, checks] = await Promise.all([
    db
      .prepare(
        `SELECT w.id, w.walked_on, w.parking_spot_id, w.created_at, c.rating, c.parking, c.people, c.access_problem, c.created_at AS at
           FROM walks w JOIN cards c ON c.walk_id = w.id WHERE w.place_id = ? AND w.id <> ?`,
      )
      .bind(placeId, walkId)
      .all<WalkRow & Pick<CardRow, 'rating' | 'parking' | 'people' | 'access_problem'> & { at: string }>(),
    db.prepare(`SELECT fact, value, source, parking_spot_id, checked_at, evidence_note FROM checks WHERE place_id = ? AND fact IN ('parking', 'reach', 'access') ORDER BY rowid`).bind(placeId).all<History['checks'][number]>(),
  ])
  return { others: cards.results.map((row) => visitOf(row, { ...row, access_problem: answer(row.access_problem), would_come_back: null }, row.at)), checks: checks.results }
}

/**
 * Stores a walk and its card as they were sent, or brings a stored one up to date, in one
 * transaction with what the card does to the place (docs/adr/0003, decision 13).
 */
export async function saveWalk(db: Db, id: string, input: WalkInput, now: Date): Promise<WalkSaved> {
  const at = now.toISOString()
  const before = await stored(db, id)
  const origin = before?.walk.origin ?? 'log'
  if (input.walked_on === null && origin === 'log') throw badRequest('Check these and try again: walked_on.')
  // Somewhere on earth it is tomorrow already. No device shows a later day than that.
  if (input.walked_on !== null && input.walked_on > new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10)) throw badRequest('That day has not come yet.')

  const place = await placeFor(db, input, at)
  const placeId = place.place.id
  if (before && before.walk.place_id !== placeId) throw conflict('That walk was at another place. Delete it, and log it again.')
  // A walk that moved here when two places became one keeps the spot it was logged with.
  const newSpot = input.parking_spot_id !== null && input.parking_spot_id !== before?.walk.parking_spot_id
  if (newSpot && !place.spots.some((spot) => spot.id === input.parking_spot_id)) throw badRequest('That parking spot does not belong to this place.')

  const walk: WalkRow = { ...(before?.walk ?? { id, place_id: placeId, origin: 'log', memo: null, created_at: at }), walked_on: input.walked_on, parking_spot_id: input.parking_spot_id }
  const writes = walkWrites(walk, input.card, before, at)
  // The same walk sent again: it is all there already, and so is what it did to the place.
  if (writes.length === 0) return { walk: (await readWalk(db, id))!, changes: [] }
  const draft = applyCard(place, {
    before: before?.card ? visitOf(before.walk, cardOf(before.card), before.card.created_at) : null,
    after: visitOf(walk, input.card, before?.card?.created_at ?? at),
    record: await historyOf(db, placeId, id),
    now: at,
  })
  await applyWrites(db, [...writesOf(draft), ...writes])
  return { walk: (await readWalk(db, id))!, changes: changesOf(draft) }
}

/** The rows of the walk and its card that differ from what is stored. */
function walkWrites(walk: WalkRow, answers: CardAnswers, before: { walk: WalkRow; card: CardRow | null } | null, at: string): Write[] {
  const card = cardColumns(answers)
  const writes: Write[] = []
  if (!before) writes.push(insertRow('walks', walk))
  else {
    const changes = changedColumns(before.walk, walk)
    if (Object.keys(changes).length > 0) writes.push(updateRow('walks', { id: walk.id }, changes))
  }
  if (!before?.card) writes.push(insertRow('cards', { walk_id: walk.id, ...card, created_at: at, updated_at: at }))
  else {
    const changes = changedColumns(before.card, { ...before.card, ...card })
    if (Object.keys(changes).length > 0) writes.push(updateRow('cards', { walk_id: walk.id }, { ...changes, updated_at: at }))
  }
  return writes
}

/**
 * Removes a walk that was logged in the app, with its card and what the card did to the place. A
 * place that came with this walk and holds nothing else goes too, so Undo leaves nothing behind.
 * One that is gone already is done. A place retired by the card stays retired, a new one too, unless
 * the owner asks for it back in the same step (`bringBack`), as Undo does.
 */
export async function removeWalk(db: Db, id: string, { bringBack: wanted }: { bringBack: boolean }, now: Date): Promise<void> {
  const found = await stored(db, id)
  if (found === null) return
  if (found.walk.origin !== 'log') throw refused('That walk came with your history, so it stays.')
  const gone = [deleteRows('cards', { walk_id: id }), deleteRows('walks', { id })]
  const back = wanted && (await tookPlaceOut(db, found.walk))
  const cameWith = await placeThatCameWith(db, found.walk, back)
  if (cameWith !== null) {
    await applyWrites(db, [...gone, deleteRows('checks', { place_id: cameWith }), deleteRows('places', { id: cameWith })])
    return
  }
  const place = found.card && found.walk.place_id ? await loadPlace(db, found.walk.place_id) : null
  if (!place || !found.card) {
    await applyWrites(db, gone)
    return
  }
  const before = visitOf(found.walk, cardOf(found.card), found.card.created_at)
  const at = now.toISOString()
  const draft = applyCard(place, { before, after: null, record: await historyOf(db, place.place.id, id), now: at })
  await applyWrites(db, [...gone, ...writesOf(back ? bringBack(draft, at) : draft)])
}

/** Whether this walk's card is what retired its place, and nobody has brought it back since. */
async function tookPlaceOut(db: Db, walk: WalkRow): Promise<boolean> {
  const last = await db
    .prepare(
      `SELECT c.evidence_note AS walk_id FROM checks c JOIN places p ON p.id = c.place_id
        WHERE p.id = ? AND p.state = 'retired' AND p.retired_reason = 'never-again' AND c.fact = 'state' ORDER BY c.rowid DESC LIMIT 1`,
    )
    .bind(walk.place_id)
    .first<{ walk_id: string | null }>()
  return last?.walk_id === walk.id
}

/**
 * The place that was added with this walk, while nobody has said or found anything else about it. A
 * retired one is kept, so that no source can add it again, unless it is being brought back.
 */
async function placeThatCameWith(db: Db, walk: WalkRow, back: boolean): Promise<string | null> {
  const place = await db
    .prepare(
      `SELECT p.id FROM places p
        WHERE p.id = ? AND p.source = 'owner' AND p.created_at = ? AND p.source_ref IS NULL
          AND (p.state <> 'retired' OR ?) AND p.summary IS NULL AND p.land_kind IS NULL AND p.standout = 0
          AND NOT EXISTS (SELECT 1 FROM walks x WHERE x.place_id = p.id AND x.id <> ?)
          AND NOT EXISTS (SELECT 1 FROM checks x WHERE x.place_id = p.id AND x.source <> 'card' AND x.fact <> 'state' AND x.checked_at <> p.created_at)
          AND NOT EXISTS (SELECT 1 FROM parking_spots x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM place_tags x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM place_sources x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM ask_picks x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM dig_finds x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM places x WHERE x.merged_into_id = p.id)`,
    )
    .bind(walk.place_id, walk.created_at, back ? 1 : 0, walk.id)
    .first<{ id: string }>()
  return place?.id ?? null
}

/** Brings back the place a card retired as never again. Nothing else takes a place out of `retired`. */
export async function bringPlaceBack(db: Db, id: string, now: Date): Promise<WalkSaved> {
  const walk = await readWalk(db, id)
  if (walk === null) throw notFound('That walk is not in the log any more.')
  if (walk.place?.state !== 'retired' || walk.place.retired_reason !== 'never-again') throw conflict('That place is not one you said never again to.')
  const at = now.toISOString()
  const draft = await changePlace(db, walk.place.id, at, (place) => bringBack(place, at))
  return { walk: (await readWalk(db, id))!, changes: draft ? changesOf(draft) : [] }
}
