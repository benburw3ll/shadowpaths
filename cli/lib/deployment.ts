// Where the app is deployed: `deploy.json` in the private folder (docs/adr/0002, decision 3). Its
// values are joined to a config when a command runs and are printed nowhere. FROZEN after wave 1.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { CommandError } from './command.ts'

export const DEPLOY_FILE = 'deploy.json'

/** The name of the Worker and of its database, as `wrangler.jsonc` has them. */
export const APP_NAME = 'shadowpaths'

export const Deployment = z.object({
  account_id: z.string().regex(/^[0-9a-f]{32}$/),
  database_id: z.string().regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/),
  worker_name: z.string().regex(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/),
})
export type Deployment = z.infer<typeof Deployment>

function read<T>(dir: string, shape: z.ZodType<T>): T | null {
  const file = join(dir, DEPLOY_FILE)
  if (!existsSync(file)) return null
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    json = undefined
  }
  const parsed = shape.safeParse(json)
  if (!parsed.success) {
    const where = parsed.error.issues.map((issue) => issue.path.join('.')).filter(Boolean)
    throw new CommandError(`${DEPLOY_FILE} in the private folder can not be used${where.length > 0 ? `: look at ${where.join(', ')}` : ''}.`)
  }
  return parsed.data
}

/** The deployment, whole. It fails with one line when `cloud-setup` has not run. */
export function readDeployment(dir: string): Deployment {
  const found = read(dir, Deployment)
  if (found === null) throw new CommandError(`There is no ${DEPLOY_FILE} in the private folder. Run \`node cli/index.ts cloud-setup\` first.`)
  return found
}

/** What `cloud-setup` has written so far. */
export function readUnfinished(dir: string): Partial<Deployment> {
  return read(dir, Deployment.partial()) ?? {}
}

export function writeDeployment(dir: string, deployment: Deployment): void {
  const file = join(dir, DEPLOY_FILE)
  writeFileSync(`${file}.new`, `${JSON.stringify(Deployment.parse(deployment), null, 2)}\n`)
  renameSync(`${file}.new`, file)
}

/** A config for wrangler with the ids in it, for the work folder. Without a deployment it is the local database's. */
export function toolConfig(deployment?: Partial<Deployment>): string {
  return JSON.stringify({
    name: deployment?.worker_name ?? APP_NAME,
    ...(deployment?.account_id ? { account_id: deployment.account_id } : {}),
    compatibility_date: '2026-12-01',
    d1_databases: deployment && !deployment.database_id ? [] : [{ binding: 'DB', database_name: APP_NAME, ...(deployment ? { database_id: deployment.database_id } : {}) }],
  })
}

/** Text from another program with the ids taken out, so it can be shown or pasted. */
export function withoutIds(text: string, deployment: Partial<Deployment>): string {
  return [deployment.account_id, deployment.database_id].reduce<string>((shown, id) => (id ? shown.replaceAll(id, '[id]') : shown), text)
}
