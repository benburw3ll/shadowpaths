// Finding places by name. FROZEN after wave 1.
//
// What the owner typed arrives in a request's body, never in an address, and is never logged.
import type { Access, Dogs, PlaceState } from '../../shared/contracts/core.ts'
import type { Db, SqlValue } from './writes.ts'

export interface FoundPlace {
  id: string
  name: string
  summary: string | null
  state: PlaceState
  lat: number | null
  lon: number | null
  access: Access
  dogs: Dogs
  walked: boolean
}

/** Most words a search reads. The rest are left out. */
const MAX_WORDS = 8

/**
 * The condition that a place's name holds every word typed, in any order, for a query of your own
 * that names the place `p`. Null when nothing was typed. Case is ignored for plain letters.
 */
export function nameCondition(text: string): { sql: string; params: SqlValue[] } | null {
  const words = text.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WORDS)
  if (words.length === 0) return null
  return {
    sql: words.map(() => `p.name LIKE ? ESCAPE '\\'`).join(' AND '),
    params: words.map((word) => `%${escapeLike(word)}%`),
  }
}

/** `%` and `_` are what the owner typed, not wildcards. */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/**
 * Places whose name holds every word typed, the ones that start with the text first. Retired
 * places are left out unless `states` asks for them. Nothing typed finds nothing.
 */
export async function searchPlaces(db: Db, text: string, options: { limit?: number; states?: readonly PlaceState[] } = {}): Promise<FoundPlace[]> {
  const name = nameCondition(text)
  if (name === null) return []
  const states = options.states ?? (['checked', 'candidate', 'unlocated'] satisfies PlaceState[])
  if (states.length === 0) return []
  const { results } = await db
    .prepare(
      `SELECT p.id, p.name, p.summary, p.state, p.lat, p.lon, p.access, p.dogs,
              EXISTS (SELECT 1 FROM walks w WHERE w.place_id = p.id) AS walked
         FROM places p
        WHERE ${name.sql} AND p.state IN (${states.map(() => '?').join(', ')})
        ORDER BY p.name LIKE ? ESCAPE '\\' DESC, p.name COLLATE NOCASE, p.id
        LIMIT ?`,
    )
    .bind(...name.params, ...states, `${escapeLike(text.trim())}%`, options.limit ?? 10)
    .all<Omit<FoundPlace, 'walked'> & { walked: number }>()
  return results.map((row) => ({ ...row, walked: row.walked === 1 }))
}
