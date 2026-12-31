// `pnpm sp dev-seed`: loads the invented places of Sample County into this checkout's local
// database. It can't reach the hosted one. Running it twice adds nothing.
import { CommandError, defineCommand } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { command as migrate } from './db-migrate-local.ts'

export const command = defineCommand({
  about: 'Load the invented places into the local database. With --home, set the invented Home too.',
  usage: '[--home]',
  async run(args, io) {
    const unknown = args.filter((arg) => arg !== '--home')
    if (unknown.length > 0) throw new CommandError('dev-seed takes --home and nothing else.')
    const { SAMPLE_HOME, sampleWrites } = await import('../../fixtures/sample-county/index.ts')
    await migrate.run([], io)
    const db = await openDatabase(io)
    try {
      let home = args.includes('--home')
      if (home) {
        // Only one Home may be active: one that is already set stays.
        const set = await db.prepare(`SELECT id FROM start_points WHERE kind = 'home' AND active = 1`).bind().first<{ id: string }>()
        if (set !== null && set.id !== SAMPLE_HOME.id) {
          io.out('Home is already set, so it stays as it is.')
          home = false
        }
      }
      await db.writeAll(sampleWrites({ home }))
      const count = await db.prepare('SELECT count(*) AS n FROM places').bind().first<{ n: number }>()
      io.out(`The local database holds ${count?.n ?? 0} places.`)
    } finally {
      await db.close()
    }
  },
})
