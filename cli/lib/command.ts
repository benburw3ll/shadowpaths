// What a command is. FROZEN after wave 1.
//
// A command is one file, `cli/commands/<name>.ts`, that exports `command`. `pnpm sp <name>` finds
// it by its file name, so adding one edits no shared file. Node runs these files as they are, with
// no build step: relative imports carry `.ts`, and only syntax that can be erased is used.
//
// Keep the top of a command's file light: import anything heavy (wrangler, a parser) inside `run`,
// because `pnpm sp` with no name loads every command to list it.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Runner, runnerFor } from './run.ts'

/** The checkout this CLI sits in. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Where a command writes and what it may read. A test hands in its own. */
export interface CommandIo {
  out(line: string): void
  err(line: string): void
  /** The checkout the command works on. */
  root: string
  env: Record<string, string | undefined>
  /** Starts another program. A test hands in a fake (cli/lib/fake-io.ts). */
  run: Runner
}

export interface Command {
  /** One line on what it does, shown by `pnpm sp`. */
  about: string
  /** The arguments, shown after the name: `<file> [--remote]`. */
  usage?: string
  /** Runs the command. Returns the exit code; nothing means 0. Throw `CommandError` to refuse. */
  run(args: string[], io: CommandIo): Promise<number | void>
}

/** A refusal with a message for the owner. The CLI prints the message alone and exits 1. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CommandError'
  }
}

export function defineCommand(command: Command): Command {
  return command
}

/** The io of a real run. */
export function realIo(): CommandIo {
  return {
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
    root: REPO_ROOT,
    env: process.env,
    run: runnerFor(REPO_ROOT),
  }
}
