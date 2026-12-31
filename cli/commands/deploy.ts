// `pnpm run deploy`, or `node cli/index.ts deploy`: puts the app live from the owner's machine
// (docs/adr/0001, decisions 9, 17 and 18). Seven steps in order, and the first that fails stops the
// run, so the Worker is never ahead of its database. CI never runs this.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, type CommandIo, defineCommand } from '../lib/command.ts'
import { APP_NAME, type Deployment, readDeployment, withoutIds } from '../lib/deployment.ts'
import { openWorkDir, privateDir, removeAtEnd } from '../lib/private-dir.ts'

export const command = defineCommand({
  about: 'Put the app live: the gate, the hosted migrations, then the Worker.',
  async run(args, io) {
    if (args.length > 0) throw new CommandError('deploy takes no arguments.')
    // Read before the gate runs, so that a missing file is said now and not minutes from now.
    const dir = await privateDir(io)
    const deployment = readDeployment(dir)

    io.out('1/7 The checkout is clean, on main and level with GitHub.')
    await checkTree(io)

    io.out('2/7 The gate: pnpm check.')
    const gate = await io.run('pnpm', ['check'], { show: true })
    if (gate.code !== 0) throw new CommandError('The gate failed, so nothing was changed and nothing was deployed.')

    io.out('3/7 The deployment ids joined to the built config.')
    const config = join(io.root, 'dist', APP_NAME, 'wrangler.deploy.json')
    // Ctrl+C ends the run without the `finally` below.
    removeAtEnd(config)
    const work = openWorkDir(dir)
    try {
      joinConfig(io.root, deployment, config)
      const restorePoint = new Date().toISOString()
      io.out(`4/7 The restore point is ${restorePoint} (docs/deploy.md says how to go back to it).`)

      io.out('5/7 The hosted migrations.')
      const migrated = await io.run('wrangler', ['d1', 'migrations', 'apply', 'DB', '--remote', '--config', config])
      if (migrated.code !== 0) throw failed('The hosted migrations did not apply, so nothing was deployed.', migrated, deployment)

      io.out('6/7 The Worker.')
      const report = join(work.path, 'deploy.ndjson')
      const deployed = await io.run('wrangler', ['deploy', '--config', config], { env: { WRANGLER_OUTPUT_FILE_PATH: report } })
      if (deployed.code !== 0) throw failed('The Worker was not deployed. The hosted migrations have applied, and the Worker that was live still is.', deployed, deployment)

      io.out('7/7 A request with no sign-in is turned away.')
      const address = addressIn(report)
      if (address === null) throw new CommandError("The Worker is deployed, but wrangler did not say at what address, so the closed door was not checked. Open the app in a private window: it must ask you to sign in, or answer 403.")
      io.out(await checkDoor(io, address))
      io.out(`The app is live at ${address}`)
    } finally {
      rmSync(config, { force: true })
      work.close()
    }
  },
})

async function checkTree(io: CommandIo): Promise<void> {
  const status = await io.run('git', ['status', '--porcelain'])
  if (status.code !== 0) throw new CommandError('Git could not read this checkout.')
  if (status.stdout.trim() !== '') throw new CommandError('There are changes that are not committed. Only what is merged is deployed.')
  const branch = await io.run('git', ['rev-parse', '--abbrev-ref', 'HEAD'])
  if (branch.stdout.trim() !== 'main') throw new CommandError('This checkout is not on main. Only main is deployed.')
  const fetched = await io.run('git', ['fetch', '--quiet', 'origin', 'main'])
  if (fetched.code !== 0) throw new CommandError('GitHub could not be asked what main is now, so nothing was deployed.')
  const [here, there] = [await io.run('git', ['rev-parse', 'HEAD']), await io.run('git', ['rev-parse', 'origin/main'])]
  if (here.code !== 0 || there.code !== 0 || here.stdout.trim() !== there.stdout.trim()) throw new CommandError('This main is not the main on GitHub. Run `git pull --ff-only`, then deploy again.')
}

/** Writes the built config with the ids in it, beside the built one: `dist/` is ignored by git. */
function joinConfig(root: string, deployment: Deployment, file: string): void {
  const built = join(root, 'dist', APP_NAME, 'wrangler.json')
  if (!existsSync(built)) throw new CommandError('The gate left no built Worker in dist/.')
  const config = JSON.parse(readFileSync(built, 'utf8')) as { d1_databases?: { binding: string }[] }
  const databases = config.d1_databases ?? []
  if (!databases.some((database) => database.binding === 'DB')) throw new CommandError('The built config has no database in it.')
  const joined = {
    ...config,
    name: deployment.worker_name,
    account_id: deployment.account_id,
    d1_databases: databases.map((database) => (database.binding === 'DB' ? { ...database, database_id: deployment.database_id } : database)),
  }
  writeFileSync(file, JSON.stringify(joined))
}

function failed(what: string, result: { stdout: string; stderr: string }, deployment: Deployment): CommandError {
  return new CommandError(`${what} Wrangler said:\n${withoutIds(`${result.stdout}\n${result.stderr}`, deployment).trim()}`)
}

/** The live address, from the lines of JSON wrangler writes about a deploy. */
function addressIn(report: string): string | null {
  if (!existsSync(report)) return null
  for (const line of readFileSync(report, 'utf8').split('\n')) {
    if (line.trim() === '') continue
    const entry = JSON.parse(line) as { type?: string; targets?: unknown[] }
    const target = entry.type === 'deploy' ? entry.targets?.find((t) => typeof t === 'string' && /^https:\/\/[^/\s]+\/?$/.test(t)) : undefined
    if (typeof target === 'string') return target.replace(/\/$/, '')
  }
  return null
}

/** A new address can take a minute to answer. */
const TRIES = 20

/**
 * Asks the live app for its health with no token. It is closed when the Worker's own check answers
 * 403, or when Access, in front of it, sends the request to the sign-in page.
 *
 * The Worker's 403 has no body. Cloudflare's own edge answers a client it does not know with a 403
 * too, before the Worker runs, and that one says why: it proves nothing about the Worker.
 */
async function checkDoor(io: CommandIo, address: string): Promise<string> {
  let last = 'it did not answer'
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await io.sleep(3_000)
    let response: Response
    try {
      response = await io.fetch(`${address}/api/v1/health`, { redirect: 'manual', headers: { 'user-agent': 'deploy-check/1.0' } })
    } catch {
      continue
    }
    if (response.status === 403) {
      if ((await response.text()) === '') return 'The Worker turned it away with a 403.'
      last = "Cloudflare answered 403 in the Worker's place"
      continue
    }
    if (response.status >= 300 && response.status < 400 && toSignIn(response.headers.get('location'))) return 'Access sent it to the sign-in page.'
    if (response.ok) throw new CommandError('THE LIVE APP ANSWERED A STRANGER. Turn the Worker off now: in the Cloudflare dashboard, open the Worker, Settings, Domains & Routes, and disable its workers.dev address.')
    last = `it answered ${response.status}`
  }
  throw new CommandError(`The Worker is deployed, but the closed door could not be checked: ${last}. Open the app in a private window: it must ask you to sign in, or answer 403.`)
}

function toSignIn(location: string | null): boolean {
  try {
    return new URL(location ?? '').hostname.endsWith('.cloudflareaccess.com')
  } catch {
    return false
  }
}
