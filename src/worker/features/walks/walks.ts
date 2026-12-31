// Reading, saving and removing one walk with its card (docs/adr/0003, decision 7).
import type { CardAnswers, WalkInput, WalkView } from '../../../shared/contracts/walks.ts'
import { type PlaceDraft, type SpotRow, createPlace, loadPlace, writesOf } from '../../core/places.ts'
import { type Db, type RowOf, type Write, applyWrites, changedColumns, deleteRows, insertRow, updateRow } from '../../core/writes.ts'
import { badRequest, conflict, notFound, refused } from '../../lib/errors.ts'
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
  const known = await loadPlace(db, input.place_id!)
  if (known === null) throw notFound('That place is not in the list any more.')
  return known
}

/**
 * Stores a walk and its card as they were sent, or brings a stored one up to date, in one
 * transaction with the place when it is new.
 */
export async function saveWalk(db: Db, id: string, input: WalkInput, now: Date): Promise<WalkView> {
  const at = now.toISOString()
  const before = await stored(db, id)
  const origin = before?.walk.origin ?? 'log'
  if (input.walked_on === null && origin === 'log') throw badRequest('Check these and try again: walked_on.')
  // Somewhere on earth it is tomorrow already. No device shows a later day than that.
  if (input.walked_on !== null && input.walked_on > new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10)) throw badRequest('That day has not come yet.')

  const place = await placeFor(db, input, at)
  if (before && before.walk.place_id !== place.place.id) throw conflict('That walk was at another place. Delete it, and log it again.')
  if (input.parking_spot_id !== null && !place.spots.some((spot) => spot.id === input.parking_spot_id)) throw badRequest('That parking spot does not belong to this place.')

  await applyWrites(db, [...writesOf(place), ...walkWrites(id, place.place.id, input, before, at)])
  return (await readWalk(db, id))!
}

/** The rows of the walk and its card that differ from what is stored. */
function walkWrites(id: string, placeId: string, input: WalkInput, before: { walk: WalkRow; card: CardRow | null } | null, at: string): Write[] {
  const visit = { walked_on: input.walked_on, parking_spot_id: input.parking_spot_id }
  const card = cardColumns(input.card)
  const writes: Write[] = []
  if (!before) writes.push(insertRow('walks', { id, place_id: placeId, ...visit, origin: 'log', memo: null, created_at: at }))
  else {
    const changes = changedColumns(before.walk, { ...before.walk, ...visit })
    if (Object.keys(changes).length > 0) writes.push(updateRow('walks', { id }, changes))
  }
  if (!before?.card) writes.push(insertRow('cards', { walk_id: id, ...card, created_at: at, updated_at: at }))
  else {
    const changes = changedColumns(before.card, { ...before.card, ...card })
    if (Object.keys(changes).length > 0) writes.push(updateRow('cards', { walk_id: id }, { ...changes, updated_at: at }))
  }
  return writes
}

/**
 * Removes a walk that was logged in the app, with its card. A place that came with this walk and
 * holds nothing else goes too, so Undo leaves nothing behind. One that is gone already is done.
 */
export async function removeWalk(db: Db, id: string): Promise<void> {
  const found = await stored(db, id)
  if (found === null) return
  if (found.walk.origin !== 'log') throw refused('That walk came with your history, so it stays.')
  await applyWrites(db, [deleteRows('cards', { walk_id: id }), deleteRows('walks', { id }), ...(await placeThatCameWith(db, found.walk))])
}

async function placeThatCameWith(db: Db, walk: WalkRow): Promise<Write[]> {
  const place = await db
    .prepare(
      `SELECT p.id FROM places p
        WHERE p.id = ? AND p.source = 'owner' AND p.created_at = ? AND p.source_ref IS NULL
          AND NOT EXISTS (SELECT 1 FROM walks x WHERE x.place_id = p.id AND x.id <> ?)
          AND NOT EXISTS (SELECT 1 FROM parking_spots x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM place_tags x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM place_sources x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM ask_picks x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM dig_finds x WHERE x.place_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM places x WHERE x.merged_into_id = p.id)`,
    )
    .bind(walk.place_id, walk.created_at, walk.id)
    .first<{ id: string }>()
  return place ? [deleteRows('checks', { place_id: place.id }), deleteRows('places', { id: place.id })] : []
}
