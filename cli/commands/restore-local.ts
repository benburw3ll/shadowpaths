// `pnpm sp restore-local <file>`: opens a sealed export into a fresh local database and counts what
// is in it, so the way back is known to work before it is needed (docs/adr/0002, decision 7).
//
// The database is made in a new folder inside the private folder, and deleted once it is counted.
// `--keep` leaves it, to look at. It is never `.dev-home/`: that one holds invented places only, and
// no command may make it a copy of the hosted database.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, type CommandIo, defineCommand } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { toolConfig } from '../lib/deployment.ts'
import { plainReason } from '../lib/hosted-d1.ts'
import { openWorkDir, pathFrom, privateDir } from '../lib/private-dir.ts'
import { unseal } from '../lib/seal.ts'
import { tablesFirst } from '../lib/sql.ts'

export const command = defineCommand({
  about: 'Open a sealed export into a fresh local database and count its rows. --keep leaves it, to look at.',
  usage: '[--keep] <file>',
  async run(args, io) {
    const keep = args.includes('--keep')
    const [name, ...rest] = args.filter((arg) => arg !== '--keep')
    if (name === undefined || name.startsWith('-') || rest.length > 0) throw new CommandError('Give one file. The passphrase is typed at the prompt, never as an argument.')
    const dir = await privateDir(io)
    const file = pathFrom(dir, name)
    if (!existsSync(file)) throw new CommandError('There is no such file. A name alone is looked for in the private folder.')
    const plain = unseal(readFileSync(file), await io.ask('The passphrase of this export: ', { hidden: true }))

    const work = openWorkDir(dir)
    const home = keep ? join(dir, `restored-${new Date().toISOString().replace(/[:.]/g, '')}`) : join(work.path, 'restored')
    let whole = false
    try {
      const config = join(work.path, 'wrangler.json')
      const plainFile = join(work.path, 'plain.sql')
      writeFileSync(config, toolConfig())
      writeFileSync(plainFile, tablesFirst(plain.toString('utf8')))
      const run = await io.run('wrangler', ['d1', 'execute', 'DB', '--local', '--yes', '--persist-to', home, '--file', plainFile, '--config', config])
      if (run.code !== 0) throw new CommandError(`The export did not load. ${plainReason(`${run.stdout}\n${run.stderr}`)}`)
      for (const [table, rows] of await countRows(io, home)) io.out(`  ${String(rows).padStart(7)}  ${table}`)
      whole = true
    } finally {
      if (keep && !whole) rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
      work.close()
    }
    if (keep) {
      io.out(`The export opens. It is in plain text in ${home}`)
      io.out('To look at it, start the app with SP_DEV_HOME set to that folder. Delete the folder when you are done.')
    } else {
      io.out('The export opens. The copy that was counted is deleted.')
    }
  },
})

async function countRows(io: CommandIo, home: string): Promise<[table: string, rows: number][]> {
  const db = await openDatabase({ ...io, env: { ...io.env, SP_DEV_HOME: home } })
  try {
    const { results } = await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite~_%' ESCAPE '~' AND name NOT LIKE '~_cf~_%' ESCAPE '~' ORDER BY name`).bind().all<{ name: string }>()
    const counts: [string, number][] = []
    for (const { name } of results) counts.push([name, (await db.prepare(`SELECT count(*) AS n FROM "${name}"`).bind().first<{ n: number }>())?.n ?? 0])
    return counts
  } finally {
    await db.close()
  }
}
