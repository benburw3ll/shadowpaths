// Reviewing the places the owner already knew: what is ticked, what it may be on the map, and the
// walks no place is known for (docs/adr/0003, decisions 7 and 9). Nothing here calls anything outside.
import type { Rating } from '../../../shared/contracts/core.ts'
import type { SeedMatch, SeedPlace, SetWalked, WalkWithoutPlace } from '../../../shared/contracts/seed.ts'
import { newId } from '../../../shared/ids.ts'
import { foldName } from '../../core/duplicates.ts'
import { WALKED_SQL } from '../../core/pickable.ts'
import { type PeopleAnswer, type PlaceDraft, type PlaceMove, bringBack, changePlace, isolatedFromCards, loadPlace, mergeInto, recheckState, retire, setFact, writesOf } from '../../core/places.ts'
import { type Db, type SqlValue, type Write, applyWrites } from '../../core/writes.ts'
import { TAGS_SQL, slugsOf } from '../places/search.ts'

/** The walk a tick stands for, when a place has several from the seed: one that is rated comes first. */
const TICK_SQL = `SELECT w.id FROM walks w WHERE w.place_id = p.id AND w.origin = 'seed' ORDER BY NOT EXISTS (SELECT 1 FROM cards k WHERE k.walk_id = w.id), w.id LIMIT 1`

/** Known by name alone. One rated never again counts too: the place on the map must stay out as well. */
const BY_NAME_ALONE_SQL = `(p.state = 'unlocated' OR (p.lat IS NULL AND p.retired_reason = 'never-again'))`

/** The words `foldName` leaves out. A test proves it does. */
export const FILLER = ['the', 'a', 'an', 'of', 'at', 'in', 'on', 'and', 'near']

/**
 * A name in SQL with no case, marks, filler words or spaces. It is a first cut that lets one read of
 * the list serve every name at once: `foldName` has the last word. It leaves accents as they are.
 */
export function foldSql(column: string): string {
  const swap = (sql: string, from: string, to: string) => `replace(${sql}, '${from.replaceAll("'", "''")}', '${to}')`
  let sql = ["'", '\u2018', '\u2019'].reduce((text, mark) => swap(text, mark, ''), `lower(${column})`)
  sql = [...'-.,&/()"#!:;+*?[]{}\u2013\u2014\u201c\u201d\u2026'].reduce((text, mark) => swap(text, mark, ' '), sql)
  sql = [...FILLER, ...FILLER].reduce((text, word) => swap(text, ` ${word} `, ' '), swap(swap(`(' ' || ${sql} || ' ')`, '  ', ' '), '  ', ' '))
  return swap(sql, ' ', '')
}
const withoutAccents = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '')

/** "Not the same" is kept as what the owner said of the place's location. */
const refusal = (placeId: string) => `not:${placeId}`

interface NamedPlace {
  id: string
  name: string
}

/** For each place known by name alone, the places on the map that it may be. */
async function matchesFor<Extra extends object>(db: Db, places: readonly NamedPlace[], extraColumns = ''): Promise<Map<string, (NamedPlace & Extra)[]>> {
  if (places.length === 0) return new Map()
  const [near, refused] = await Promise.all([
    // Each side is folded in a step of its own: a fold inside a condition is deeper than D1 takes.
    db
      .prepare(
        `WITH wanted AS MATERIALIZED (SELECT ${foldSql('value')} AS folded FROM json_each(?)),
              named AS MATERIALIZED (SELECT id, ${foldSql('name')} AS folded FROM places WHERE state IN ('candidate', 'checked'))
         SELECT p.id, p.name ${extraColumns} FROM named n JOIN places p ON p.id = n.id WHERE n.folded IN (SELECT folded FROM wanted) ORDER BY p.id`,
      )
      .bind(JSON.stringify([...new Set(places.flatMap((place) => [place.name, withoutAccents(place.name)]))]))
      .all<NamedPlace & Extra>(),
    db.prepare(`SELECT p.id, c.value FROM places p JOIN checks c ON c.place_id = p.id AND c.fact = 'location' WHERE ${BY_NAME_ALONE_SQL}`).bind().all<{ id: string; value: string }>(),
  ])
  const no = new Set(refused.results.map((row) => `${row.id} ${row.value}`))
  // Each name is folded once. Every place against every match would take too long for one request.
  const byName = new Map<string, (NamedPlace & Extra)[]>()
  for (const other of near.results) {
    const name = foldName(other.name)
    const alike = byName.get(name)
    if (alike) alike.push(other)
    else if (name !== '') byName.set(name, [other])
  }
  return new Map(places.map((place) => [place.id, (byName.get(foldName(place.name)) ?? []).filter((other) => !no.has(`${place.id} ${refusal(other.id)}`))]))
}

interface SeedRow {
  ref: string
  seed_name: string | null
  id: string
  name: string
  state: SeedPlace['place']['state']
  retired_reason: SeedPlace['place']['retired_reason']
  lat: number | null
  tick_id: string | null
  walked_on: string | null
  rating: Rating | null
  logged: number
  logged_rating: Rating | null
}

/**
 * Every record of the seed with the place it stands for now, or the records of one place. Looking for
 * matches reads the whole list, so a tick leaves it out: a tick changes none.
 */
export async function seedPlaces(db: Db, placeId?: string, options: { matches: boolean } = { matches: true }): Promise<SeedPlace[]> {
  const params: SqlValue[] = placeId === undefined ? [] : [placeId]
  const { results } = await db
    .prepare(
      `SELECT ps.source_ref AS ref, ps.name AS seed_name, p.id, p.name, p.state, p.retired_reason, p.lat,
              s.id AS tick_id, s.walked_on, c.rating,
              (SELECT count(*) FROM walks w WHERE w.place_id = p.id AND w.origin = 'log') AS logged,
              (SELECT k.rating FROM walks w JOIN cards k ON k.walk_id = w.id WHERE w.place_id = p.id AND w.origin = 'log' ORDER BY w.walked_on DESC, w.id DESC LIMIT 1) AS logged_rating
         FROM place_sources ps
         JOIN places p ON p.id = ps.place_id
         LEFT JOIN walks s ON s.id = (${TICK_SQL})
         LEFT JOIN cards c ON c.walk_id = s.id
        WHERE ps.source = 'seed' ${placeId === undefined ? '' : 'AND p.id = ?'}
        ORDER BY ps.name COLLATE NOCASE, ps.source_ref`,
    )
    .bind(...params)
    .all<SeedRow>()
  const byNameAlone = results.filter((row) => row.lat === null && (row.state === 'unlocated' || row.retired_reason === 'never-again'))
  const matches = options.matches ? await matchesFor(db, byNameAlone) : null
  return results.map((row) => ({
    ref: row.ref,
    name: row.seed_name ?? row.name,
    place: { id: row.id, name: row.name, state: row.state, retired_reason: row.retired_reason, located: row.lat !== null },
    tick: row.tick_id === null ? null : { walked_on: row.walked_on, rating: row.rating },
    logged: row.logged,
    logged_rating: row.logged_rating,
    matches: matches && (matches.get(row.id)?.length ?? 0),
  }))
}

/** The places on the map that a place known by name alone may be. */
export async function seedMatches(db: Db, place: NamedPlace & { lat: number | null }): Promise<SeedMatch[]> {
  if (place.lat !== null) return []
  type Extra = Omit<SeedMatch, 'id' | 'name' | 'tags' | 'walked'> & { tags: string | null; walked: number }
  const found = await matchesFor<Extra>(db, [place], `, p.summary, p.lat, p.lon, p.access, p.dogs, ${TAGS_SQL} AS tags, ${WALKED_SQL} AS walked`)
  return (found.get(place.id) ?? []).map((match) => ({ ...match, tags: slugsOf(match.tags), walked: match.walked === 1 }))
}

// ---------------------------------------------------------------------------------------------
// The tick and the rating
// ---------------------------------------------------------------------------------------------

/** Sets whether the owner walked a place before the app. A walk logged in the app is never touched. */
export async function setWalked(db: Db, placeId: string, { walked, rating, walked_on }: SetWalked, at: string): Promise<PlaceDraft | null> {
  const { results: walks } = await db
    .prepare('SELECT w.id, w.origin, w.memo, w.walked_on, w.created_at, c.rating, c.people FROM walks w LEFT JOIN cards c ON c.walk_id = w.id WHERE w.place_id = ?')
    .bind(placeId)
    .all<{ id: string; origin: string; memo: string | null; walked_on: string | null; created_at: string; rating: Rating | null; people: PeopleAnswer['people'] | null }>()
  const others = walked ? setTick(placeId, { rating, walked_on: walked_on ?? null }, at) : takeTick(placeId)

  // Whether the place is out for good is read from the ratings that will be there.
  const tick = walks.filter((walk) => walk.origin === 'seed').sort((a, b) => Number(a.rating === null) - Number(b.rating === null) || (a.id < b.id ? -1 : 1))[0]
  const left = walks.filter((walk) => (walked ? walk !== tick : walk.origin !== 'seed'))
  const ratings = [...left.map((walk) => walk.rating), walked ? (rating === undefined ? (tick?.rating ?? null) : rating) : null]
  const moves: PlaceMove[] = []
  if (ratings.includes('never-again')) moves.push((draft) => retire(draft, 'never-again', { source: 'owner', checked_at: at }))
  else moves.push((draft) => (draft.place.retired_reason === 'never-again' ? bringBack(draft, at) : draft))
  // A tick that is taken away takes what its card said about people with it.
  if (!walked && walks.some((walk) => walk.origin === 'seed' && walk.people !== null)) {
    const people = left.flatMap((walk) => (walk.people === null ? [] : [{ people: walk.people, walked_on: walk.walked_on, created_at: walk.created_at }]))
    moves.push((draft) => setFact(draft, { fact: 'isolated', value: isolatedFromCards(people), source: 'card', checked_at: at }))
  }
  return changePlace(db, placeId, at, moves, others)
}

/** One walk with no day, whoever presses twice. The rating goes on the walk that is there. */
function setTick(placeId: string, tick: { rating: Rating | null | undefined; walked_on: string | null }, at: string): Write[] {
  const writes: Write[] = [
    {
      sql: `INSERT INTO walks (id, place_id, walked_on, origin, created_at) SELECT ?, ?, ?, 'seed', ? WHERE NOT EXISTS (SELECT 1 FROM walks WHERE place_id = ? AND origin = 'seed')`,
      params: [newId(), placeId, tick.walked_on, at, placeId],
    },
  ]
  if (tick.rating) {
    writes.push({
      sql: `INSERT INTO cards (walk_id, rating, created_at, updated_at) SELECT (${TICK_SQL}), ?, ?, ? FROM places p WHERE p.id = ?
            ON CONFLICT (walk_id) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at`,
      params: [tick.rating, at, at, placeId],
    })
  } else if (tick.rating === null) {
    writes.push({ sql: `DELETE FROM cards WHERE walk_id IN (SELECT id FROM walks WHERE place_id = ? AND origin = 'seed')`, params: [placeId] })
  }
  return writes
}

/** A walk that has its own words goes back to the walks with no place. Any other goes. */
function takeTick(placeId: string): Write[] {
  const gone = `SELECT id FROM walks WHERE place_id = ? AND origin = 'seed' AND memo IS NULL`
  return [
    { sql: `DELETE FROM cards WHERE walk_id IN (${gone})`, params: [placeId] },
    { sql: `DELETE FROM walks WHERE id IN (${gone})`, params: [placeId] },
    { sql: `UPDATE walks SET place_id = NULL, parking_spot_id = NULL WHERE place_id = ? AND origin = 'seed'`, params: [placeId] },
  ]
}

// ---------------------------------------------------------------------------------------------
// Where it is
// ---------------------------------------------------------------------------------------------

/** "Same place": the name is retired as a duplicate and its walks move. A never again goes with them. */
export async function acceptMatch(db: Db, fromId: string, intoId: string, at: string): Promise<void> {
  const [from, into] = await Promise.all([loadPlace(db, fromId), loadPlace(db, intoId)])
  if (from === null || into === null) return
  const neverAgain = from.place.retired_reason === 'never-again'
  const merged = mergeInto(neverAgain ? bringBack(from, at) : from, into, at)
  const kept = recheckState(merged.into, at)
  await applyWrites(db, [...writesOf(neverAgain ? retire(kept, 'never-again', { source: 'owner', checked_at: at }) : kept), ...writesOf(merged.from)])
}

/** "Not the same": it is not offered again. The place keeps its name and still has no location. */
export async function refuseMatch(db: Db, placeId: string, otherId: string, at: string): Promise<void> {
  await applyWrites(db, [
    {
      sql: `INSERT INTO checks (id, place_id, fact, value, source, evidence_note, checked_at) VALUES (?, ?, 'location', ?, 'owner', 'The owner said it is not that place.', ?)`,
      params: [newId(), placeId, refusal(otherId), at],
    },
  ])
}

// ---------------------------------------------------------------------------------------------
// Walks with no place
// ---------------------------------------------------------------------------------------------

export async function walksWithoutPlace(db: Db): Promise<WalkWithoutPlace[]> {
  const { results } = await db.prepare('SELECT w.id, w.memo, w.walked_on, c.rating FROM walks w LEFT JOIN cards c ON c.walk_id = w.id WHERE w.place_id IS NULL ORDER BY w.created_at, w.id').bind().all<WalkWithoutPlace>()
  return results
}

/**
 * Ties a walk of the seed to a place, or with null takes it off the one it has. A walk rated never
 * again retires the place it goes to. The place it leaves comes back, unless another walk there says
 * the same.
 */
export async function moveWalk(db: Db, walk: { id: string; place_id: string | null; rating: Rating | null }, to: string | null, at: string): Promise<void> {
  if (walk.place_id === to) return
  const neverAgain = walk.rating === 'never-again'
  const writes: Write[] = [{ sql: 'UPDATE walks SET place_id = ?, parking_spot_id = NULL WHERE id = ?', params: [to, walk.id] }]
  if (neverAgain && walk.place_id !== null) {
    const [left, another] = await Promise.all([
      loadPlace(db, walk.place_id),
      db.prepare(`SELECT 1 AS yes FROM walks w JOIN cards c ON c.walk_id = w.id WHERE w.place_id = ? AND w.id <> ? AND c.rating = 'never-again' LIMIT 1`).bind(walk.place_id, walk.id).first(),
    ])
    if (left?.place.retired_reason === 'never-again' && another === null) writes.push(...writesOf(bringBack(left, at)))
  }
  if (to === null) await applyWrites(db, writes)
  else await changePlace(db, to, at, (draft) => (neverAgain ? retire(draft, 'never-again', { source: 'owner', checked_at: at }) : draft), writes)
}
