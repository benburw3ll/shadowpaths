// The database, for a command on the owner's machine. FROZEN after wave 1.
//
//   const db = await openDatabase(io)
//   try { await db.writeAll(writes) } finally { await db.close() }
//
// It answers with the same shape as the Worker's `env.DB`, so every rule and query in
// src/worker/core/ runs over it as it is. For bulk work, read in a few large queries and hand every
// write to `writeAll()` at once.
import { join, resolve } from 'node:path'
import type { Db, DbStatement, Write } from '../../src/worker/core/writes.ts'
import { CommandError, type CommandIo } from './command.ts'

export interface Database extends Db {
  readonly where: 'local' | 'hosted'
  /**
   * Runs many writes, in order, in batches. Each batch lands whole or not at all. It answers with
   * the rows written as the database counts them, index rows included.
   */
  writeAll(writes: readonly Write[]): Promise<{ rows_written: number }>
  close(): Promise<void>
}

/** The folder of this checkout's local state. A test or a second checkout names its own. */
export function devHome(io: Pick<CommandIo, 'root' | 'env'>): string {
  return resolve(io.root, io.env.SP_DEV_HOME ?? '.dev-home')
}

/** Opens the local database, or the hosted one with `remote`. Close it in a `finally`. */
export async function openDatabase(io: CommandIo, options: { remote?: boolean } = {}): Promise<Database> {
  if (!options.remote) return openLocal(io)
  const { openHosted } = await import('./hosted-d1.ts')
  return openHosted(io)
}

/** Statements in one batch of a bulk write. */
const BATCH = 500

async function openLocal(io: CommandIo): Promise<Database> {
  // Wrangler warns that the dig's job is not bound here. It is right, and it does not matter.
  process.env.WRANGLER_LOG ??= 'error'
  const { getPlatformProxy } = await import('wrangler')
  const proxy = await getPlatformProxy<{ DB: Db }>({
    configPath: join(io.root, 'wrangler.jsonc'),
    // Where `wrangler d1 --local --persist-to` and `pnpm dev` keep it too.
    persist: { path: join(devHome(io), 'v3') },
    remoteBindings: false,
  })
  const db = proxy.env.DB
  try {
    const table = await db.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'places'`).bind().first<{ n: number }>()
    if (table?.n !== 1) throw new CommandError('The local database has no tables yet. Run `pnpm db:migrate:local` first.')
  } catch (error) {
    await proxy.dispose()
    throw error
  }
  return {
    where: 'local',
    prepare: (sql) => db.prepare(sql),
    batch: (statements) => db.batch(statements),
    writeAll: async (writes) => {
      let rows_written = 0
      for (let i = 0; i < writes.length; i += BATCH) {
        const statements: DbStatement[] = writes.slice(i, i + BATCH).map((write) => db.prepare(write.sql).bind(...write.params))
        const results = (await db.batch(statements)) as { meta?: { rows_written?: number } }[]
        for (const result of results) rows_written += result.meta?.rows_written ?? 0
      }
      return { rows_written }
    },
    close: () => proxy.dispose(),
  }
}
