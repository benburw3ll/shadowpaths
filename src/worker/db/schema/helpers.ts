// Helpers for the table declarations. FROZEN after wave 1.
import { type SQL, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'

/**
 * The CHECK for a stored choice: the column holds one of the listed values. The list is the same
 * one the zod enum in `src/shared/contracts/core.ts` is made from, and a test proves the migrated
 * database agrees.
 */
export function oneOf(column: AnySQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} IN (${sql.raw(values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', '))})`
}

/** The same, for a column that may be empty. */
export function oneOfOrNull(column: AnySQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} IS NULL OR ${oneOf(column, values)}`
}

/** Yes or no is INTEGER, 0 or 1 (ADR 0003, decision 1). */
export function yesNo(column: AnySQLiteColumn): SQL {
  return sql`${column} IN (0, 1)`
}

export function yesNoOrNull(column: AnySQLiteColumn): SQL {
  return sql`${column} IS NULL OR ${column} IN (0, 1)`
}

/** 0 or 1, as the database stores yes or no. */
export type YesNo = 0 | 1
