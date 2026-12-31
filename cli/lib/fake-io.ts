// The io a test hands a command: it collects what is printed, answers questions from a list, and
// starts nothing real. For tests only.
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
  /** What is typed at each question, in order. A question past the last one fails the test. */
  answers?: string[]
  /** Answers a request. Without it every request fails: a test never reaches the network. */
  onFetch?: (url: string, init?: RequestInit) => Response | Promise<Response>
}

export interface FakeIo {
  io: CommandIo
  out: string[]
  err: string[]
  calls: FakeCall[]
  /** The questions that were asked, and whether the answer was hidden. */
  asked: { question: string; hidden: boolean }[]
}

export function fakeIo(options: FakeIoOptions): FakeIo {
  const out: string[] = []
  const err: string[] = []
  const calls: FakeCall[] = []
  const asked: FakeIo['asked'] = []
  const answers = [...(options.answers ?? [])]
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
    ask: async (question, { hidden = false } = {}) => {
      asked.push({ question, hidden })
      const answer = answers.shift()
      if (answer === undefined) throw new Error(`nobody answers: ${question}`)
      return answer
    },
    fetch: async (input, init) => {
      if (!options.onFetch) throw new TypeError('this test has no network')
      return options.onFetch(input instanceof Request ? input.url : String(input), init)
    },
    sleep: async () => {},
  }
  return { io, out, err, calls, asked }
}
