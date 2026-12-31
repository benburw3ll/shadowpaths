// What a worker test needs from the database.
//
//   import { env, loadSample } from '../../../tests/worker/db.ts'
//   beforeEach(() => loadSample({ home: true }))
import { env as workerEnv } from 'cloudflare:workers'
import { sampleWrites } from '../../fixtures/sample-county/index.ts'
import { type Write, applyWrites } from '../../src/worker/core/writes.ts'
import { SEEDED_SETTINGS, SEEDED_TAGS } from '../../src/worker/db/seeded.ts'
import { TABLE_NAMES } from '../../src/worker/db/schema/index.ts'
import { insertRow } from '../../src/worker/core/writes.ts'
import type { Env } from '../../src/worker/env.ts'

export const env = workerEnv as unknown as Env

/** Puts the database back as the first migration leaves it. */
export async function emptyDatabase(): Promise<void> {
  const writes: Write[] = [
    // A merged place points at another one.
    { sql: 'UPDATE places SET retired_reason = ?, merged_into_id = NULL WHERE merged_into_id IS NOT NULL', params: ['gone'] },
    ...[...TABLE_NAMES].reverse().map((table) => ({ sql: `DELETE FROM ${table}`, params: [] })),
    ...SEEDED_TAGS.map((row) => insertRow('tags', row)),
    ...SEEDED_SETTINGS.map((row) => insertRow('settings', row)),
  ]
  await applyWrites(env.DB, writes)
}

/** An empty database with the invented places in it, and Home when asked for. */
export async function loadSample(options: { home?: boolean } = {}): Promise<void> {
  await emptyDatabase()
  await applyWrites(env.DB, sampleWrites(options))
}

/** All rows of one query. */
export async function rowsOf<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
  const { results } = await env.DB.prepare(sql)
    .bind(...params)
    .all<T>()
  return results
}
