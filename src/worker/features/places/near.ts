// Places close to each other under different names. They stay two until the owner says they are one
// (docs/adr/0004, decision 4).
import type { PlaceView } from '../../../shared/contracts/places.ts'
import { NEAR_M, maybeDuplicate, placesNear } from '../../core/duplicates.ts'
import { boxAround } from '../../core/geo.ts'
import type { Db } from '../../core/writes.ts'

interface Pair {
  id: string
  name: string
  lat: number
  lon: number
  other_id: string
  other_name: string
  other_lat: number
  other_lon: number
}

/** A box round a point far north, so its width in degrees is enough for every place in the list. */
const widest = boxAround({ lat: 72, lon: 0 }, NEAR_M) // box:allow
const LAT_SPAN = (widest.north - widest.south) / 2
const LON_SPAN = (widest.east - widest.west) / 2

/** The ids of every place that may be another one. The database finds the pairs by their box; the one rule decides. */
export async function maybeDoubles(db: Db): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.name, p.lat, p.lon, q.id AS other_id, q.name AS other_name, q.lat AS other_lat, q.lon AS other_lon
         FROM places p JOIN places q ON q.lat BETWEEN p.lat AND p.lat + ? AND q.lon BETWEEN p.lon - ? AND p.lon + ? AND q.id <> p.id
        WHERE p.state IN ('candidate', 'checked') AND +q.state IN ('candidate', 'checked')`,
    )
    .bind(LAT_SPAN, LON_SPAN, LON_SPAN)
    .all<Pair>()
  const ids = new Set<string>()
  for (const { id, name, lat, lon, other_id, other_name, other_lat, other_lon } of results) {
    if (maybeDuplicate({ name, lat, lon, refs: [] }, { name: other_name, lat: other_lat, lon: other_lon, refs: [] })) ids.add(id).add(other_id)
  }
  return [...ids]
}

/** What stands close to one place under another name, the nearest first. */
export async function doublesOf(db: Db, place: { id: string; name: string; lat: number | null; lon: number | null }): Promise<PlaceView['near']> {
  if (place.lat === null || place.lon === null) return []
  const near = await placesNear(db, { lat: place.lat, lon: place.lon }, NEAR_M)
  return near.filter((other) => other.id !== place.id && other.state !== 'retired' && maybeDuplicate({ ...place, refs: [] }, other)).map(({ id, name, distance_m }) => ({ id, name, distance_m: Math.round(distance_m) }))
}
