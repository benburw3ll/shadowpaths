// The place list, a page at a time, by what the owner asked to see.
import { PLACE_STATES } from '../../../shared/contracts/core.ts'
import type { PlaceRowView, PlaceSearch, PlaceSearchAnswer } from '../../../shared/contracts/places.ts'
import { WALKED_SQL } from '../../core/pickable.ts'
import { nameCondition } from '../../core/search.ts'
import type { Db, SqlValue } from '../../core/writes.ts'
import { maybeDoubles } from './near.ts'

/** A place's tags as one text of slugs, in the order the tags are shown. */
export const TAGS_SQL = `(SELECT group_concat(slug) FROM (SELECT g.slug FROM place_tags pt JOIN tags g ON g.slug = pt.tag_slug WHERE pt.place_id = p.id ORDER BY g.sort, g.slug))`
export const slugsOf = (text: string | null): string[] => (text ? text.split(',') : [])

/** D1 takes a pattern of 50 bytes at most. A longer word is looked for by how it starts. */
const LONGEST_WORD = 14

const marks = (values: readonly unknown[]) => values.map(() => '?').join(', ')

/** What narrows the list, for a query that names the place `p`. */
function conditionsOf(search: PlaceSearch): { sql: string; params: SqlValue[] } {
  const states = search.states.length > 0 ? search.states : PLACE_STATES.filter((state) => state !== 'retired')
  const parts = [{ sql: `p.state IN (${marks(states)})`, params: [...states] as SqlValue[] }]
  const text = search.text
    .split(/\s+/)
    .map((word) => [...word].slice(0, LONGEST_WORD).join(''))
    .join(' ')
  const name = nameCondition(text)
  if (name) parts.push(name)
  if (search.tags.length > 0) parts.push({ sql: `EXISTS (SELECT 1 FROM place_tags t WHERE t.place_id = p.id AND t.tag_slug IN (${marks(search.tags)}))`, params: search.tags })
  if (search.sources.length > 0) {
    const among = marks(search.sources)
    parts.push({ sql: `(p.source IN (${among}) OR EXISTS (SELECT 1 FROM place_sources ps WHERE ps.place_id = p.id AND ps.source IN (${among})))`, params: [...search.sources, ...search.sources] })
  }
  if (search.walked !== null) parts.push({ sql: search.walked ? WALKED_SQL : `NOT ${WALKED_SQL}`, params: [] })
  return { sql: parts.map((part) => part.sql).join('\n  AND '), params: parts.flatMap((part) => part.params) }
}

/** One page, by name. The cursor is the last place of the page before. */
export async function searchPage(db: Db, search: PlaceSearch): Promise<PlaceSearchAnswer> {
  const where = conditionsOf(search)
  if (search.doubles) {
    where.sql += ' AND p.id IN (SELECT value FROM json_each(?))'
    where.params.push(JSON.stringify(await maybeDoubles(db)))
  }
  const after = search.cursor === null ? { sql: '', params: [] } : { sql: 'AND (p.name COLLATE NOCASE, p.id) > (SELECT c.name, c.id FROM places c WHERE c.id = ?)', params: [search.cursor] }
  const { results } = await db
    .prepare(
      `SELECT p.id, p.name, p.summary, p.state, p.retired_reason, p.access, p.dogs, ${WALKED_SQL} AS walked, ${TAGS_SQL} AS tags
         FROM places p
        WHERE ${where.sql} ${after.sql}
        ORDER BY p.name COLLATE NOCASE, p.id
        LIMIT ?`,
    )
    .bind(...where.params, ...after.params, search.limit + 1)
    .all<Omit<PlaceRowView, 'walked' | 'tags'> & { walked: number; tags: string | null }>()
  const page = results.slice(0, search.limit).map((row) => ({ ...row, walked: row.walked === 1, tags: slugsOf(row.tags) }))
  return { places: page, next: results.length > search.limit ? page.at(-1)!.id : null }
}
