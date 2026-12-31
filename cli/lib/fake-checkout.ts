// A throwaway checkout with a private folder beside it, for the tests of commands that use one. Git
// is the real one; nothing else is. For tests only.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type FakeCall, type FakeIo, type FakeIoOptions, fakeIo } from './fake-io.ts'
import { runnerFor } from './run.ts'

/** Ids of the right shape that name nothing. */
export const FAKE_DEPLOYMENT = {
  account_id: 'a'.repeat(32),
  database_id: '00000000-0000-4000-8000-000000000000',
  worker_name: 'example-worker',
}

export interface FakeCheckout {
  root: string
  /** The private folder, set in the checkout's own git config and outside it. */
  privateDir: string
  git: (...args: string[]) => string
  /** An io on this checkout: git runs for real, and `onRun` answers for every other program. */
  io: (options?: Omit<FakeIoOptions, 'root'>) => FakeIo
  close: () => void
}

/** One commit on `main`, level with an `origin` beside it, `dist/` ignored, and the private folder set but empty. */
export function fakeCheckout(): FakeCheckout {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'sp-checkout-')))
  const root = join(base, 'checkout')
  const privateDir = join(base, 'private')
  mkdirSync(root)
  mkdirSync(privateDir)
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  git('init', '--quiet', '--initial-branch=main')
  writeFileSync(join(root, '.gitignore'), 'dist/\n.wrangler/\n')
  writeFileSync(join(root, 'wrangler.jsonc'), '{ "name": "shadowpaths" }\n')
  git('add', '.')
  git('commit', '--quiet', '--message', 'start')
  git('clone', '--quiet', '--bare', root, join(base, 'origin.git'))
  git('remote', 'add', 'origin', join(base, 'origin.git'))
  git('config', '--local', 'shadowpaths.private-dir', privateDir)
  const real = runnerFor(root)
  return {
    root,
    privateDir,
    git,
    io: (options = {}) =>
      fakeIo({
        ...options,
        root,
        onRun: (call: FakeCall) => (call.tool === 'git' ? real('git', call.args, call.options) : options.onRun?.(call)),
      }),
    close: () => rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }),
  }
}
