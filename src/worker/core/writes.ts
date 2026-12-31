// Rows to write, as data. FROZEN after wave 1.
//
// Every place rule in this folder is a pure function that answers the statements to run and runs
// none. The Worker applies them to D1 in one batch, which is one transaction. A command on the
// owner's machine collects many and sends them in bulk. Nothing here uses an API of the Workers
// runtime, so Node runs it as it is.
import type { TABLES, TableName } from '../db/schema/index.ts'

export type SqlValue = string | number | null

/** One statement with its values apart from its text. */
export interface Write {
  sql: string
  params: SqlValue[]
}

/** A row as it is read from a table. */
export type RowOf<T extends TableName> = (typeof TABLES)[T]['$inferSelect']
/** A row as it is written: a column that has a default may be left out. */
export type NewRowOf<T extends TableName> = (typeof TABLES)[T]['$inferInsert']

/**
 * The part of a D1 database the rules use. The Worker's `env.DB` is one, and so is what
 * `openDatabase()` in `cli/lib/d1.ts` answers.
 */
export interface Db {
  prepare(sql: string): DbStatement
  batch(statements: DbStatement[]): Promise<unknown>
}

export interface DbStatement {
  bind(...values: unknown[]): DbStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}

const NAME = /^[a-z][a-z0-9_]*$/

/** Table and column names come from code, never from input. This refuses anything else. */
function name(text: string): string {
  if (!NAME.test(text)) throw new Error('not a table or column name')
  return text
}

/** The columns of a row that are set. A column left out takes the table's default. */
function columnsOf(row: object): [string, SqlValue][] {
  return Object.entries(row).filter(([, value]) => value !== undefined) as [string, SqlValue][]
}

function where(key: object): { text: string; params: SqlValue[] } {
  const columns = columnsOf(key)
  if (columns.length === 0) throw new Error('a write needs a key')
  return {
    text: columns.map(([column, value]) => (value === null ? `${name(column)} IS NULL` : `${name(column)} = ?`)).join(' AND '),
    params: columns.filter(([, value]) => value !== null).map(([, value]) => value),
  }
}

/** Adds one row. With `ignore`, a row whose key is already there is left as it is. */
export function insertRow<T extends TableName>(table: T, row: NewRowOf<T>, onConflict: 'fail' | 'ignore' = 'fail'): Write {
  const columns = columnsOf(row)
  return {
    sql: `INSERT ${onConflict === 'ignore' ? 'OR IGNORE ' : ''}INTO ${name(table)} (${columns.map(([c]) => name(c)).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    params: columns.map(([, value]) => value),
  }
}

/** Changes the named columns of the rows that match the key. */
export function updateRow<T extends TableName>(table: T, key: Partial<RowOf<T>>, changes: Partial<RowOf<T>>): Write {
  const columns = columnsOf(changes)
  if (columns.length === 0) throw new Error('an update needs a change')
  const match = where(key)
  return {
    sql: `UPDATE ${name(table)} SET ${columns.map(([c]) => `${name(c)} = ?`).join(', ')} WHERE ${match.text}`,
    params: [...columns.map(([, value]) => value), ...match.params],
  }
}

export function deleteRows<T extends TableName>(table: T, key: Partial<RowOf<T>>): Write {
  const match = where(key)
  return { sql: `DELETE FROM ${name(table)} WHERE ${match.text}`, params: match.params }
}

/** The columns whose value differs between two versions of one row. */
export function changedColumns<R extends object>(before: R, after: R): Partial<R> {
  return Object.fromEntries(Object.entries(after).filter(([column, value]) => value !== before[column as keyof R])) as Partial<R>
}

/** Runs the writes in one transaction: all of them land, or none does. */
export async function applyWrites(db: Db, writes: readonly Write[]): Promise<void> {
  if (writes.length === 0) return
  await db.batch(writes.map((write) => db.prepare(write.sql).bind(...write.params)))
}
