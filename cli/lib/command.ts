// What a command for the owner's machine is. FROZEN after wave 1.
//
// A command is one file, `cli/commands/<name>.ts`, that exports `command`:
//
//   export const command = defineCommand({ about: 'One line.', usage: '<file>', run: async (args, io) => {} })
//
// Import heavy or slow things inside `run`, not at the top: Node runs these files as they are, and
// `pnpm sp` with no name loads every command to list it.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Ask, NoTerminal, Stopped, askOn } from './ask.ts'
import { type Runner, runnerFor } from './run.ts'

/** The checkout this CLI sits in. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Everything a command touches outside itself, so a test can hand it fakes (cli/lib/fake-io.ts). */
export interface CommandIo {
  out: (line: string) => void
  err: (line: string) => void
  /** The checkout the command works on. */
  root: string
  env: Record<string, string | undefined>
  /** Starts another program. */
  run: Runner
  /** Asks the person at the terminal. A secret is asked for with `hidden`, never taken as an argument. */
  ask: Ask
  fetch: typeof fetch
  sleep: (ms: number) => Promise<void>
}

export interface Command {
  about: string
  /** The arguments, as shown after the name in the list. */
  usage?: string
  /** Answers with an exit code; nothing means 0. Throw a `CommandError` to stop with one clear line. */
  run: (args: string[], io: CommandIo) => Promise<number | void>
}

/** A failure the person at the keyboard can act on: its message is printed with no stack. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommandError'
  }
}

export function defineCommand(command: Command): Command {
  return command
}

/** Asks at the real terminal. A question with nobody to answer it, or Ctrl+C, is one clear line. */
const askAtTerminal: Ask = (question, options) =>
  askOn(process.stdin, (text) => process.stderr.write(text))(question, options).catch((error: unknown) => {
    throw error instanceof NoTerminal || error instanceof Stopped ? new CommandError(error.message) : error
  })

/** The real terminal. */
export function realIo(): CommandIo {
  return {
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
    root: REPO_ROOT,
    env: process.env,
    run: runnerFor(REPO_ROOT),
    ask: askAtTerminal,
    fetch: (input, init) => fetch(input, init),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  }
}
