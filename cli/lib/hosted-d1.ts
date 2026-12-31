// The hosted database, through wrangler with the owner's own Cloudflare login. Use it through
// `openDatabase(io, { remote: true })` in ./d1.ts. FROZEN after wave 1.
//
// Writes go in files kept in a work folder inside the private folder and deleted in the same run.
// Reads go as text on wrangler's command line, because wrangler answers a file with a count and no
// rows. Each call starts wrangler, which takes seconds: read in a few large queries and hand every
// write to `writeAll()` at once.
import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DbStatement, Write } from '../../src/worker/core/writes.ts'
import { CommandError, type CommandIo } from './command.ts'
import type { Database } from './d1.ts'
import { readDeployment, toolConfig } from './deployment.ts'
import { openWorkDir, privateDir } from './private-dir.ts'
import { inline } from './sql.ts'

/** Statements in one file. A file lands whole or not at all. */
const FILE = 5_000

/** Windows takes about 32,000 characters on one command line. */
const LONGEST_READ = 30_000

interface Answer {
  results?: unknown[]
  meta?: { rows_written?: number }
}

/** What may be shown of a failure: the kind of fault and the table, never a value from a row. */
export function plainReason(text: string): string {
  const known = /(?:UNIQUE|CHECK|NOT NULL) constraint failed: [\w.]+|FOREIGN KEY constraint failed|no such (?:table|column): [\w.]+|CLOUDFLARE_API_TOKEN|(?:daily|free).{0,30}limit|Authentication error/i.exec(text)?.[0]
  if (known === undefined) return 'Wrangler did not say why in words that are safe to show.'
  if (/CLOUDFLARE_API_TOKEN|Authentication/i.test(known)) return 'This machine is not signed in to Cloudflare. Run: node node_modules/wrangler/bin/wrangler.js login'
  if (/limit/i.test(known)) return "The free plan's limit for today is used up. It starts again at 00:00 UTC."
  return known
}

/** The JSON wrangler printed, past any line it put before it. */
export function jsonIn(stdout: string): unknown {
  const at = stdout.search(/^\s*[[{]/m)
  try {
    return at < 0 ? undefined : JSON.parse(stdout.slice(at))
  } catch {
    return undefined
  }
}

export async function openHosted(io: CommandIo): Promise<Database> {
  const dir = await privateDir(io)
  const deployment = readDeployment(dir)
  const work = openWorkDir(dir)
  const config = join(work.path, 'wrangler.json')
  writeFileSync(config, toolConfig(deployment))

  const execute = async (what: string[]): Promise<Answer[]> => {
    const result = await io.run('wrangler', ['d1', 'execute', 'DB', '--remote', '--yes', '--json', '--config', config, ...what])
    const answer = jsonIn(result.stdout)
    if (result.code !== 0 || !Array.isArray(answer)) throw new CommandError(`The hosted database refused. ${plainReason(`${result.stdout}\n${result.stderr}`)}`)
    return answer as Answer[]
  }
  const read = async (sql: string): Promise<unknown[]> => {
    if (sql.length > LONGEST_READ) throw new CommandError('That read is too long for the hosted database. Ask for less at a time.')
    return (await execute(['--command', sql])).at(-1)?.results ?? []
  }
  const write = async (statements: readonly string[]): Promise<number> => {
    if (statements.length === 0) return 0
    const file = join(work.path, `${randomUUID()}.sql`)
    // The first line differs each time: a file the service has seen before might not be run again.
    writeFileSync(file, `-- ${randomUUID()}\n${statements.join(';\n')};\n`)
    try {
      return (await execute(['--file', file])).reduce((sum, answer) => sum + (answer.meta?.rows_written ?? 0), 0)
    } finally {
      rmSync(file, { force: true, maxRetries: 10, retryDelay: 100 })
    }
  }

  /** The text of each statement made here, for `batch()`. */
  const texts = new WeakMap<DbStatement, () => string>()
  const statement = (sql: string, values: readonly unknown[]): DbStatement => {
    const text = () => inline(sql, values)
    const made: DbStatement = {
      bind: (...next) => statement(sql, next),
      first: async <T>() => ((await read(text()))[0] as T | undefined) ?? null,
      all: async <T>() => ({ results: (await read(text())) as T[] }),
      run: async () => ({ success: true, meta: { rows_written: await write([text()]) } }),
    }
    texts.set(made, text)
    return made
  }

  return {
    where: 'hosted',
    prepare: (sql) => statement(sql, []),
    batch: async (statements) => {
      const rows_written = await write(
        statements.map((made) => {
          const text = texts.get(made)
          if (!text) throw new Error('a batch takes the statements of its own database')
          return text()
        }),
      )
      return [{ success: true, meta: { rows_written } }]
    },
    writeAll: async (writes: readonly Write[]) => {
      let rows_written = 0
      for (let i = 0; i < writes.length; i += FILE) rows_written += await write(writes.slice(i, i + FILE).map((w) => inline(w.sql, w.params)))
      return { rows_written }
    },
    close: async () => work.close(),
  }
}
