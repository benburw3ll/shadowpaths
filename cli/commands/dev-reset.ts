// `pnpm sp dev-reset`: throws away this checkout's local state, so the next `pnpm dev` starts with
// an empty database. It touches `.dev-home/` in this checkout and nothing else: never the hosted
// database, never the private folder.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, defineCommand } from '../lib/command.ts'

export const DEV_HOME = '.dev-home'

export const command = defineCommand({
  about: 'Throw away the local state in .dev-home/, to start again with an empty database.',
  async run(_args, io) {
    const home = join(io.root, DEV_HOME)
    if (!existsSync(home)) {
      io.out('There is no local state to throw away.')
      return
    }
    try {
      rmSync(home, { recursive: true, force: true, maxRetries: 2 })
    } catch {
      throw new CommandError('The local state is in use. Stop `pnpm dev` first, then run this again.')
    }
    io.out('Local state thrown away. The next `pnpm dev` starts with an empty database.')
  },
})
