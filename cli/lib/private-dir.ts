// The private folder: the one place on the owner's machine for what may not be in a checkout
// (docs/adr/0002, decision 3). No path is written here or in any tracked file: git's own config
// holds it, which is never pushed. FROZEN after wave 1.
import { existsSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { CommandError, type CommandIo } from './command.ts'

const HOW = 'Choose a folder outside every checkout and run: git config --local shadowpaths.private-dir "<folder>"'

/** The private folder's path. It fails with one line when there is none, or when it is in a checkout. */
export async function privateDir(io: Pick<CommandIo, 'run'>): Promise<string> {
  const found = await io.run('git', ['config', '--local', '--get', 'shadowpaths.private-dir'])
  const dir = found.stdout.trim()
  if (found.code !== 0 || dir === '') throw new CommandError(`The private folder is not set. ${HOW}`)
  if (!isAbsolute(dir)) throw new CommandError(`The private folder's path is not a full path. ${HOW}`)
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new CommandError(`The private folder that git config names is not there. ${HOW}`)
  if (insideCheckout(dir)) throw new CommandError(`The private folder is inside a checkout, where its files could be committed. ${HOW}`)
  return resolve(dir)
}

/** Whether a path lies in a checkout or a worktree, links followed. The path need not exist yet. */
export function insideCheckout(path: string): boolean {
  let at = resolve(path)
  while (!existsSync(at) && dirname(at) !== at) at = dirname(at)
  at = existsSync(at) ? realpathSync.native(at) : at
  for (;;) {
    if (existsSync(join(at, '.git'))) return true
    if (dirname(at) === at) return false
    at = dirname(at)
  }
}

/** A file the owner names, read from the private folder when it is not a full path. */
export function pathFrom(dir: string, path: string): string {
  return resolve(dir, path)
}

/** The path of a file to write in the private folder. Anywhere else is refused. */
export function pathInside(dir: string, path: string): string {
  const full = pathFrom(dir, path)
  if (insideCheckout(full)) throw new CommandError('That path is inside a checkout. A private file never goes there.')
  const from = relative(dir, full)
  if (from === '' || from.startsWith('..') || isAbsolute(from)) throw new CommandError('That path is outside the private folder. Give a file name in it.')
  return full
}

// ---------------------------------------------------------------------------------------------
// Working files: plain copies of private rows, for as long as one command runs
// ---------------------------------------------------------------------------------------------

export interface WorkDir {
  readonly path: string
  /** Deletes the folder and all in it, and fails loudly when it can't. */
  close(): void
}

const open = new Set<string>()
const remove = (path: string) => rmSync(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
let watching = false

/** A command that is stopped half way (Ctrl+C, a closed window) still takes its files with it. */
function watchForTheEnd(): void {
  if (watching) return
  watching = true
  process.on('exit', () => {
    for (const path of open) {
      try {
        remove(path)
      } catch {
        process.stderr.write(`This could not be deleted. Delete it yourself now: ${path}\n`)
      }
    }
  })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => process.exit(130))
}

/** Has a file or a folder deleted when this run ends, however it ends. Call it before writing it. */
export function removeAtEnd(path: string): void {
  watchForTheEnd()
  open.add(path)
}

/** A folder for working files inside the private folder. Close it in a `finally`. */
export function openWorkDir(dir: string): WorkDir {
  const path = mkdtempSync(join(dir, 'work-'))
  removeAtEnd(path)
  return {
    path,
    close: () => {
      try {
        remove(path)
      } catch {
        // Said below, whatever the reason.
      }
      if (existsSync(path)) throw new CommandError(`A working folder with private rows in plain text could not be deleted. Delete it yourself now: ${path}`)
      open.delete(path)
    },
  }
}
