// `pnpm sp dig-setup --remote`: the owner's one step before a dig can run (docs/dig-setup.md). It
// takes the model provider's key at a prompt and hands it to the Worker's own secret store, then
// records the monthly limit the owner set at the provider. Neither is taken as an argument.
import { applyWrites } from '../../src/worker/core/writes.ts'
import { loadSetting, settingWrite } from '../../src/worker/lib/settings.ts'
import { CommandError, defineCommand } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { readDeployment } from '../lib/deployment.ts'
import { privateDir } from '../lib/private-dir.ts'
import { placeSecret } from '../lib/secrets.ts'

export const command = defineCommand({
  about: 'Place the key the dig uses, and record the monthly limit you set at the provider.',
  usage: '--remote',
  async run(args, io) {
    // What was typed is not repeated: it may be the key itself.
    if (args.some((arg) => arg !== '--remote')) throw new CommandError('dig-setup takes no value. It asks for each one. If you typed a real key just now, replace it.')
    if (args.length === 0) throw new CommandError('The key goes to the live app only. Run it with --remote. The steps are in docs/dig-setup.md.')

    const dir = await privateDir(io)
    const key = await placeSecret(io, dir, readDeployment(dir), 'MODEL_API_KEY')

    const typed = (await io.ask("The monthly spend limit you set at the provider for this app's workspace, in dollars (Enter alone skips it): ")).trim()
    const db = await openDatabase(io, { remote: true })
    try {
      if (typed !== '') {
        const limit = Number(typed.replace(/^\$/, ''))
        if (!Number.isFinite(limit) || limit <= 0) throw new CommandError('The limit was not recorded. It must be a number of dollars above zero.')
        await applyWrites(db, [settingWrite('ai.provider_limit_usd', limit, new Date().toISOString())])
      }
      const limit = await loadSetting(db, 'ai.provider_limit_usd')
      const cap = await loadSetting(db, 'ai.monthly_cap_usd')
      io.out(limit === undefined ? 'The limit: not recorded.' : `The limit: $${limit} a month is recorded.`)
      if (limit === undefined) io.out('Until it is recorded, every dig is refused.')
      else if (cap === undefined || limit > cap) io.out(`Every dig is refused while that is above the app's own cap (${cap === undefined ? 'not set' : `$${cap}`}). Lower it at the provider, then run this again.`)
      else io.out(key ? 'The dig is ready.' : 'The dig is ready if its key is already placed.')
    } finally {
      await db.close()
    }
  },
})
