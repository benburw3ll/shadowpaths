// The places the walk form offers: found by name, or by the id a link or the chosen pick holds.
import type { ParkingSpotView } from '../../../shared/contracts/core.ts'
import type { WalkPlace } from '../../../shared/contracts/walks.ts'
import { USABLE_SPOT_SQL } from '../../core/pickable.ts'
import type { SpotRow } from '../../core/places.ts'
import { searchPlaces } from '../../core/search.ts'
import type { Db } from '../../core/writes.ts'

/** The slug of a place's first tag, for its mark. The query names the place `p`. */
export const FIRST_TAG_SQL = `(
      SELECT t.slug FROM place_tags pt JOIN tags t ON t.slug = pt.tag_slug
      WHERE pt.place_id = p.id ORDER BY t.sort, t.slug LIMIT 1
    )`

export function spotView(row: SpotRow): ParkingSpotView {
  const { created_at: _created, updated_at: _updated, source_ref: _ref, preferred, ...spot } = row
  return { ...spot, preferred: preferred === 1 }
}

const marks = (ids: readonly string[]) => ids.map(() => '?').join(', ')

/** The places with these ids, in this order, each with the parking spots a person can walk from. */
async function walkPlaces(db: Db, ids: readonly string[]): Promise<WalkPlace[]> {
  if (ids.length === 0) return []
  const [places, spots] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.name, p.state, ${FIRST_TAG_SQL} AS tag, count(w.id) AS walks, max(CASE WHEN w.origin = 'log' THEN w.created_at END) AS last_logged_at
           FROM places p LEFT JOIN walks w ON w.place_id = p.id
          WHERE p.id IN (${marks(ids)}) GROUP BY p.id`,
      )
      .bind(...ids)
      .all<Omit<WalkPlace, 'spots'>>(),
    db
      .prepare(
        `SELECT s.* FROM parking_spots s WHERE s.place_id IN (${marks(ids)}) AND ${USABLE_SPOT_SQL}
          ORDER BY s.preferred DESC, s.walk_to_place_m IS NULL, s.walk_to_place_m, s.id`,
      )
      .bind(...ids)
      .all<SpotRow>(),
  ])
  return ids.flatMap((id) => {
    const place = places.results.find((row) => row.id === id)
    return place ? [{ ...place, spots: spots.results.filter((spot) => spot.place_id === id).map(spotView) }] : []
  })
}

/** Up to ten places whose name holds every word typed. Retired ones are left out. */
export async function findWalkPlaces(db: Db, name: string): Promise<WalkPlace[]> {
  const found = await searchPlaces(db, name, { limit: 10 })
  return walkPlaces(
    db,
    found.map((place) => place.id),
  )
}

/** One place by its id, or the one it turned out to be. */
export async function walkPlace(db: Db, id: string): Promise<WalkPlace | null> {
  const row = await db.prepare('SELECT coalesce(merged_into_id, id) AS id FROM places WHERE id = ?').bind(id).first<{ id: string }>()
  return row === null ? null : ((await walkPlaces(db, [row.id]))[0] ?? null)
}
