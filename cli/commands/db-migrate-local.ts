// `pnpm db:migrate:local`: applies the numbered migrations to this checkout's local database. The
// hosted one is migrated by the deploy command and by nothing else.
import { join } from 'node:path'
import { CommandError, defineCommand } from '../lib/command.ts'
import { devHome } from '../lib/d1.ts'

export const command = defineCommand({
  about: 'Apply the migrations to the local database in .dev-home/.',
  async run(_args, io) {
    const result = await io.run('wrangler', ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', devHome(io), '--config', join(io.root, 'wrangler.jsonc')])
    if (result.code !== 0) {
      io.err(result.stdout.trim())
      io.err(result.stderr.trim())
      throw new CommandError('The migrations did not apply to the local database.')
    }
    io.out(/no migrations to apply/i.test(result.stdout) ? 'The local database is up to date.' : 'The local database is migrated.')
  },
})
