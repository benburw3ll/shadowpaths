// How a command starts another program. FROZEN after wave 1.
//
// Every command goes through `io.run`, so a test hands in a fake and nothing real is started.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'

/** The programs a command may start. */
export type Tool = 'wrangler' | 'pnpm' | 'git'

export interface RunOptions {
  /** Text for the program's standard input. A secret goes this way, never as an argument. */
  input?: string
  /** Extra environment for this one run. */
  env?: Record<string, string>
  /** Shows the program's output as it comes, in place of collecting it. */
  show?: boolean
}

export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

export type Runner = (tool: Tool, args: readonly string[], options?: RunOptions) => Promise<RunResult>

/**
 * Settings for every wrangler run: no usage reports, no questions, no banner, no colours to strip.
 * It also keeps no log file of its own: that would hold every row it prints, outside the private
 * folder.
 */
const WRANGLER_ENV = {
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
  WRANGLER_LOG: 'log',
  WRANGLER_LOG_SANITIZE: 'true',
  WRANGLER_WRITE_LOGS: 'false',
  CI: '1',
  NO_COLOR: '1',
}

/** What to start, what to put before the arguments, and a folder to put first on the PATH. */
export interface Start {
  file: string
  first: readonly string[]
  path?: string
}

/**
 * Finds pnpm. The owner's terminal may not have it on the PATH, so npm's own folder is looked in
 * too. Never through a shell: a `.cmd` file is followed to the program behind it.
 */
export function findPnpm(env: Record<string, string | undefined>, exists: (path: string) => boolean = existsSync): Start | null {
  const running = env.npm_execpath
  const candidates = running !== undefined && /pnpm(\.exe|\.[cm]?js)?$/i.test(running) ? [running] : []
  const folders = (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)
  if (env.APPDATA) folders.push(join(env.APPDATA, 'npm'))
  for (const folder of folders) {
    const inside = join(folder, 'node_modules', 'pnpm')
    candidates.push(join(folder, 'pnpm.exe'), join(inside, 'pnpm.exe'), join(inside, 'bin', 'pnpm.mjs'), join(inside, 'bin', 'pnpm.cjs'))
    if (delimiter === ':') candidates.push(join(folder, 'pnpm'))
  }
  const file = candidates.find((path) => exists(path))
  if (file === undefined) return null
  return /\.[cm]?js$/i.test(file) ? { file: process.execPath, first: [file], path: dirname(file) } : { file, first: [], path: dirname(file) }
}

function startOf(tool: Tool, root: string): Start {
  if (tool === 'wrangler') return { file: process.execPath, first: [join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')] }
  if (tool === 'git') return { file: 'git', first: [] }
  const pnpm = findPnpm(process.env)
  if (pnpm === null) throw new Error('pnpm was not found on this machine. Install it with: npm i -g pnpm@12')
  return pnpm
}

/** The environment, with a folder first on the PATH: scripts that pnpm runs call pnpm by its name. */
function withPath(folder: string | undefined): NodeJS.ProcessEnv {
  if (folder === undefined) return process.env
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
  return { ...process.env, [key]: `${folder}${delimiter}${process.env[key] ?? ''}` }
}

/** The real runner, working in one checkout. Nothing goes through a shell. */
export function runnerFor(root: string): Runner {
  return (tool, args, options = {}) =>
    new Promise((resolve, reject) => {
      const start = startOf(tool, root)
      const child = spawn(start.file, [...start.first, ...args], {
        cwd: root,
        env: { ...withPath(start.path), ...(tool === 'wrangler' ? WRANGLER_ENV : {}), ...options.env },
        stdio: [options.input === undefined ? 'ignore' : 'pipe', options.show ? 'inherit' : 'pipe', options.show ? 'inherit' : 'pipe'],
        windowsHide: true,
      })
      let stdout = ''
      let stderr = ''
      child.stdout?.setEncoding('utf8').on('data', (text: string) => (stdout += text))
      child.stderr?.setEncoding('utf8').on('data', (text: string) => (stderr += text))
      child.on('error', reject)
      child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
      child.stdin?.on('error', () => {
        // The program ended before it read everything. Its exit code says the rest.
      })
      child.stdin?.end(options.input)
    })
}
