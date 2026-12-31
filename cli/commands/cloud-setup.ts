// `pnpm sp cloud-setup`: what the app needs on the owner's Cloudflare account before its first
// deploy (docs/deploy.md). It can be run again: what is there already stays as it is.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, type CommandIo, defineCommand } from '../lib/command.ts'
import { APP_NAME, DEPLOY_FILE, type Deployment, readUnfinished, toolConfig, withoutIds, writeDeployment } from '../lib/deployment.ts'
import { jsonIn } from '../lib/hosted-d1.ts'
import { openWorkDir, privateDir } from '../lib/private-dir.ts'
import { ACCESS_SECRETS, placeSecret } from '../lib/secrets.ts'

export const command = defineCommand({
  about: 'Make the hosted database, write deploy.json and place the three sign-in values.',
  async run(args, io) {
    // Whatever was typed after the name is not repeated: it may be a value that belongs at a prompt.
    if (args.length > 0) throw new CommandError('cloud-setup takes no arguments. It asks for each value.')
    const dir = await privateDir(io)
    const before = readUnfinished(dir)

    const account_id = await chooseAccount(io, before.account_id)
    const worker_name = before.worker_name ?? APP_NAME
    const database_id = before.database_id ?? (await findOrMakeDatabase(io, dir, account_id))
    const deployment: Deployment = { account_id, database_id, worker_name }
    writeDeployment(dir, deployment)
    io.out(`${DEPLOY_FILE} is in the private folder.`)

    io.out('The three values of the sign-in. Press Enter to skip one you do not have yet, and run this again when you do.')
    let placed = 0
    for (const name of ACCESS_SECRETS) if (await placeSecret(io, dir, deployment, name)) placed++
    io.out(placed === ACCESS_SECRETS.length ? 'All three are placed. Next: docs/deploy.md.' : 'Until all three are placed, the app turns everyone away. Next: docs/deploy.md.')
  },
})

interface Account {
  id: string
  name: string
}

async function chooseAccount(io: CommandIo, known: string | undefined): Promise<string> {
  const who = await io.run('wrangler', ['whoami', '--json'])
  const answer = jsonIn(who.stdout) as { loggedIn?: boolean; accounts?: Account[] } | undefined
  if (who.code !== 0 || answer?.loggedIn !== true) throw new CommandError('This machine is not signed in to Cloudflare. Run: node node_modules/wrangler/bin/wrangler.js login')
  const accounts = answer.accounts ?? []
  if (known !== undefined) {
    if (!accounts.some((account) => account.id === known)) throw new CommandError(`This Cloudflare login can not reach the account that ${DEPLOY_FILE} names.`)
    return known
  }
  if (accounts.length === 0) throw new CommandError('This Cloudflare login has no account.')
  if (accounts.length === 1) return accounts[0]!.id
  accounts.forEach((account, i) => io.out(`  ${i + 1}  ${account.name}`))
  const chosen = accounts[Number(await io.ask(`Which account (1 to ${accounts.length})? `)) - 1]
  if (!chosen) throw new CommandError('That is not one of them. Nothing was changed.')
  return chosen.id
}

/** The database's id. One that an earlier run made is used again, never made twice. */
async function findOrMakeDatabase(io: CommandIo, dir: string, account_id: string): Promise<string> {
  const work = openWorkDir(dir)
  try {
    // A config of its own: wrangler can write a new database into the config it was given, and the
    // tracked one must never hold an id.
    const config = join(work.path, 'wrangler.json')
    writeFileSync(config, toolConfig({ account_id }))
    const find = async (): Promise<string | undefined> => {
      const listed = await io.run('wrangler', ['d1', 'list', '--json', '--config', config])
      const databases = jsonIn(listed.stdout)
      if (listed.code !== 0 || !Array.isArray(databases)) throw new CommandError(`The account's databases could not be listed. Wrangler said:\n${withoutIds(`${listed.stdout}\n${listed.stderr}`, { account_id }).trim()}`)
      return (databases as { name: string; uuid: string }[]).find((database) => database.name === APP_NAME)?.uuid
    }
    const found = await find()
    if (found !== undefined) {
      io.out('The hosted database is there already.')
      return found
    }
    const made = await io.run('wrangler', ['d1', 'create', APP_NAME, '--config', config])
    if (made.code !== 0) throw new CommandError(`The hosted database was not made. Wrangler said:\n${withoutIds(`${made.stdout}\n${made.stderr}`, { account_id }).trim()}`)
    const id = await find()
    if (id === undefined) throw new CommandError('The hosted database was made, but it is not in the list yet. Run this again in a minute.')
    io.out('The hosted database is made. It is empty until the first deploy.')
    return id
  } finally {
    work.close()
  }
}
