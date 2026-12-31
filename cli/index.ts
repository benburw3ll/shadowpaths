// `pnpm sp <name> [arguments]`, or `node cli/index.ts <name> [arguments]`. FROZEN after wave 1.
//
// Runs `cli/commands/<name>.ts`. With no name it lists every command found there. A command is
// found by its file name, so a new one edits no shared file (see cli/lib/command.ts).
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { type Command, CommandError, type CommandIo, REPO_ROOT, realIo } from './lib/command.ts'

const COMMANDS_DIR = join(REPO_ROOT, 'cli', 'commands')

/** A command's name is its file's name: lower-case words joined by dashes. */
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/

/** The names of the commands in a folder, in order. Test files are not commands. */
export function commandNames(dir: string = COMMANDS_DIR): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('.d.ts'))
    .map((file) => file.slice(0, -'.ts'.length))
    .filter((name) => NAME.test(name))
    .sort()
}

async function load(name: string, dir: string): Promise<Command> {
  const module: { command?: Command } = await import(pathToFileURL(join(dir, `${name}.ts`)).href)
  if (!module.command || typeof module.command.run !== 'function') {
    throw new CommandError(`cli/commands/${name}.ts does not export a command.`)
  }
  return module.command
}

async function list(io: CommandIo, dir: string): Promise<void> {
  const names = commandNames(dir)
  io.out('Usage: pnpm sp <command> [arguments]')
  io.out('')
  if (names.length === 0) {
    io.out('There are no commands yet.')
    return
  }
  const width = Math.max(...names.map((name) => name.length))
  for (const name of names) {
    const command = await load(name, dir)
    io.out(`  ${name.padEnd(width)}  ${command.about}`)
    if (command.usage) io.out(`  ${' '.repeat(width)}  pnpm sp ${name} ${command.usage}`)
  }
}

/** Runs one invocation and answers with its exit code. */
export async function main(argv: string[], io: CommandIo = realIo(), dir: string = COMMANDS_DIR): Promise<number> {
  const [name, ...args] = argv
  try {
    if (name === undefined || name === 'help' || name === '--help' || name === '-h') {
      await list(io, dir)
      return 0
    }
    if (!NAME.test(name) || !commandNames(dir).includes(name)) {
      io.err(`There is no command named "${name}".`)
      io.err('')
      await list({ ...io, out: io.err }, dir)
      return 1
    }
    const command = await load(name, dir)
    return (await command.run(args, io)) ?? 0
  } catch (error) {
    if (error instanceof CommandError) {
      io.err(error.message)
      return 1
    }
    throw error
  }
}

// Run only when this file is the one Node was started with, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
