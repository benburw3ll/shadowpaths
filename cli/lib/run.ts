// How a command starts another program. FROZEN after wave 1.
//
// Every command goes through `io.run`, so a test hands in a fake and nothing real is started.
import { spawn } from 'node:child_process'
import { join } from 'node:path'

/** The programs a command may start. */
export type Tool = 'wrangler' | 'git'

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

/** Settings for every wrangler run: no usage reports, no questions, no banner, no colours to strip. */
const WRANGLER_ENV = { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', WRANGLER_LOG: 'log', CI: '1', NO_COLOR: '1' }

/** The real runner, working in one checkout. Nothing goes through a shell. */
export function runnerFor(root: string): Runner {
  return (tool, args, options = {}) => {
    const [file, first] = tool === 'wrangler' ? [process.execPath, [join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')]] : ['git', []]
    return new Promise((resolve, reject) => {
      const child = spawn(file, [...first, ...args], {
        cwd: root,
        env: { ...process.env, ...(tool === 'wrangler' ? WRANGLER_ENV : {}), ...options.env },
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
}
