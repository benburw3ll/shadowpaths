// The io a test hands a command: it collects what is printed and starts nothing real. For tests only.
import type { CommandIo } from './command.ts'
import type { RunOptions, RunResult, Tool } from './run.ts'

/** One program a command started. */
export interface FakeCall {
  tool: Tool
  args: readonly string[]
  options: RunOptions
}

export interface FakeIoOptions {
  root: string
  env?: Record<string, string | undefined>
  /** Answers a program. What it leaves out is a run that went well and printed nothing. */
  onRun?: (call: FakeCall) => Partial<RunResult> | void | Promise<Partial<RunResult> | void>
}

export interface FakeIo {
  io: CommandIo
  out: string[]
  err: string[]
  calls: FakeCall[]
}

export function fakeIo(options: FakeIoOptions): FakeIo {
  const out: string[] = []
  const err: string[] = []
  const calls: FakeCall[] = []
  const io: CommandIo = {
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    root: options.root,
    env: options.env ?? {},
    run: async (tool, args, runOptions = {}) => {
      const call = { tool, args, options: runOptions }
      calls.push(call)
      return { code: 0, stdout: '', stderr: '', ...(await options.onRun?.(call)) }
    },
  }
  return { io, out, err, calls }
}
