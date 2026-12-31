// The walk log read back: the list, newest first, and the walked places for the map. Rows in the two
// shapes the contract has, and no note among them: a note is read with its own walk.
import type { WalkCursor, WalkInList, WalkList, WalkMap, WalkedPlace } from '../../../shared/contracts/walks.ts'
import type { Db } from '../../core/writes.ts'
import { FIRST_TAG_SQL } from './places.ts'

const PAGE = 50

/** The last walk first: by its day, then by when it was logged. Walks with no day come last. */
const LATEST_FIRST = 'w.walked_on IS NULL, w.walked_on DESC, w.id DESC'

interface ListRow extends Omit<WalkInList, 'place'> {
  place_id: string | null
  place_name: string | null
  place_state: NonNullable<WalkInList['place']>['state'] | null
  place_tag: string | null
  on_map: 0 | 1
}

/** One page of the walks, after the walk a cursor names. */
export async function listWalks(db: Db, after: WalkCursor | null): Promise<WalkList> {
  const [where, params] =
    after === null
      ? ['1', []]
      : after.walked_on === null
        ? ['w.walked_on IS NULL AND w.id < ?', [after.id]]
        : ['(w.walked_on < ? OR (w.walked_on = ? AND w.id < ?) OR w.walked_on IS NULL)', [after.walked_on, after.walked_on, after.id]]
  const [rows, counts] = await Promise.all([
    db
      .prepare(
        `SELECT w.id, w.walked_on, w.origin, w.memo, c.rating, p.id AS place_id, p.name AS place_name, p.state AS place_state, ${FIRST_TAG_SQL} AS place_tag, p.lat IS NOT NULL AS on_map
           FROM walks w LEFT JOIN cards c ON c.walk_id = w.id LEFT JOIN places p ON p.id = w.place_id
          WHERE ${where} ORDER BY ${LATEST_FIRST} LIMIT ?`,
      )
      // One more than a page: with it there is a next one.
      .bind(...params, PAGE + 1)
      .all<ListRow>(),
    db.prepare('SELECT count(*) AS walks, count(DISTINCT place_id) AS places FROM walks').first<WalkList['counts']>(),
  ])
  const walks = rows.results.slice(0, PAGE).map(({ place_id, place_name, place_state, place_tag, on_map, ...walk }): WalkInList => ({
    ...walk,
    place: place_id === null ? null : { id: place_id, name: place_name!, state: place_state!, tag: place_tag, on_map: on_map === 1 },
  }))
  const last = walks.at(-1)
  return { walks, counts: counts!, next: rows.results.length > PAGE && last ? `${last.walked_on ?? 'none'}_${last.id}` : null }
}

/** Every walked place that has a location, with its last walk and that place's last rating. */
export async function mapWalks(db: Db): Promise<WalkMap> {
  const rows = await db
    .prepare(
      `SELECT p.id, p.name, p.lat, p.lon, ${FIRST_TAG_SQL} AS tag,
              (SELECT count(*) FROM walks w WHERE w.place_id = p.id) AS walks,
              (SELECT w.id FROM walks w WHERE w.place_id = p.id ORDER BY ${LATEST_FIRST} LIMIT 1) AS last_walk_id,
              (SELECT c.rating FROM walks w JOIN cards c ON c.walk_id = w.id WHERE w.place_id = p.id ORDER BY ${LATEST_FIRST} LIMIT 1) AS last_rating
         FROM places p
        WHERE p.lat IS NOT NULL AND EXISTS (SELECT 1 FROM walks w WHERE w.place_id = p.id)
        ORDER BY p.id`,
    )
    .all<WalkedPlace>()
  return { places: rows.results }
}
