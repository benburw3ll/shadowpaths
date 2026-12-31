// SQL as text, for wrangler, which takes it no other way: a statement with its values written in, and
// a dump in an order that loads. FROZEN after wave 1.
import type { SqlValue } from '../../src/worker/core/writes.ts'

/** A value as SQL text. Text is quoted, so nothing in it can end the statement. */
export function literal(value: unknown): string {
  if (value === null) return 'NULL'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('a number that is not finite can not be stored')
    return String(value)
  }
  if (typeof value !== 'string') throw new Error('only text, numbers and null can be stored')
  // SQLite ends a text at a zero byte.
  if (value.includes('\0')) throw new Error('text with a zero byte can not be stored')
  return `'${value.replaceAll("'", "''")}'`
}

/** What a mark such as `?` or `;` does not count in: quoted text, quoted names and comments. */
const QUOTED = /'[^']*(?:''[^']*)*'|"[^"]*(?:""[^"]*)*"|`[^`]*(?:``[^`]*)*`|--[^\n]*|\/\*[\s\S]*?\*\//.source
const PLACES = new RegExp(`${QUOTED}|\\?(\\d*)`, 'g')
const ENDS = new RegExp(`${QUOTED}|;`, 'g')

/** `sql` with each `?` (or `?1`) replaced by its value. The count must match. */
export function inline(sql: string, params: readonly (SqlValue | unknown)[]): string {
  let next = 0
  const used = new Set<number>()
  const text = sql.replace(PLACES, (part, numbered?: string) => {
    if (numbered === undefined) return part
    const at = numbered === '' ? next++ : Number(numbered) - 1
    if (at < 0 || at >= params.length) throw new Error('a statement has more places than values')
    used.add(at)
    return literal(params[at])
  })
  if (used.size !== params.length) throw new Error('a statement has more values than places')
  return text.trim().replace(/;$/, '')
}

/**
 * A dump with every table made before any row goes in. Wrangler writes each table with its rows
 * after it, and a row can not go in while a table it refers to is not there yet. Nothing else moves.
 */
export function tablesFirst(dump: string): string {
  const statements: string[] = []
  let from = 0
  for (const end of dump.matchAll(ENDS)) {
    if (end[0] !== ';') continue
    statements.push(dump.slice(from, end.index + 1))
    from = end.index + 1
  }
  const isFirst = (statement: string) => /^\s*(PRAGMA|CREATE\s+TABLE)\b/i.test(statement)
  return [...statements.filter(isFirst), ...statements.filter((statement) => !isFirst(statement)), dump.slice(from)].join('')
}
