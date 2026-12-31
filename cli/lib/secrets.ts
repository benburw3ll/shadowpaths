// Places a Worker secret (docs/adr/0002, decision 8). The owner types it at the prompt, it goes to
// wrangler on its standard input, and it is never shown, never an argument and never in a file.
// FROZEN after wave 1.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CommandError, type CommandIo } from './command.ts'
import { type Deployment, toolConfig, withoutIds } from './deployment.ts'
import { openWorkDir } from './private-dir.ts'

interface SecretSpec {
  about: string
  /** What is wrong with a value, in words that do not repeat it. */
  problem?: (value: string) => string | null
}

const noSpaces = (value: string) => (/\s/.test(value) ? 'It has a space in it.' : null)

/** Every secret the Worker reads, by its name in `src/worker/env.ts`. */
export const SECRETS = {
  ACCESS_TEAM_DOMAIN: {
    about: "The Access team's domain, such as team.example.com",
    problem: (value) => (/^(https:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/i.test(value) ? null : 'It is not a host name.'),
  },
  ACCESS_AUD: { about: "The Access application's audience tag", problem: noSpaces },
  OWNER_EMAIL: { about: 'The address you sign in with', problem: (value) => (/^[^\s@]+@[^\s@]+$/.test(value) ? null : 'It is not an e-mail address.') },
  ORS_API_KEY: { about: "The drive-time service's key", problem: noSpaces },
  MODEL_API_KEY: { about: "The model provider's key, which the dig uses", problem: noSpaces },
} as const satisfies Record<string, SecretSpec>

export type SecretName = keyof typeof SECRETS
export const isSecretName = (name: string): name is SecretName => Object.hasOwn(SECRETS, name)

/** The three the owner check needs. With any of them missing the Worker refuses everyone. */
export const ACCESS_SECRETS = ['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'OWNER_EMAIL'] as const satisfies readonly SecretName[]

/**
 * Asks for one secret and hands it to the Worker's secret store. An empty answer leaves what is
 * there as it is, and answers false.
 */
export async function placeSecret(io: CommandIo, dir: string, deployment: Pick<Deployment, 'account_id' | 'worker_name'>, name: SecretName): Promise<boolean> {
  const { about, problem }: SecretSpec = SECRETS[name]
  const value = await io.ask(`${about} (${name}, not shown as you type; Enter alone skips it): `, { hidden: true })
  if (value === '') {
    io.out(`${name}: skipped.`)
    return false
  }
  const wrong = problem?.(value) ?? null
  if (wrong !== null) throw new CommandError(`${name} was not placed. ${wrong}`)

  const work = openWorkDir(dir)
  try {
    const config = join(work.path, 'wrangler.json')
    writeFileSync(config, toolConfig({ account_id: deployment.account_id, worker_name: deployment.worker_name }))
    const result = await io.run('wrangler', ['secret', 'put', name, '--config', config], { input: value })
    if (result.code !== 0) {
      const said = withoutIds(`${result.stdout}\n${result.stderr}`, deployment).replaceAll(value, '[hidden]').trim()
      throw new CommandError(`${name} was not placed. Wrangler said:\n${said}`)
    }
  } finally {
    work.close()
  }
  io.out(`${name}: placed.`)
  return true
}
