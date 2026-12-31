// Starts what the browser tests look at, each on a free port, and stops it when they are done:
//   - `pnpm dev`'s server on the invented places, with Home set, for screens (`devUrl` in
//     harness.ts). A test that needs a fresh database starts one of its own (`freshUrl`);
//   - the built files of the app as they ship, for installing and reading with no signal
//     (`builtUrl`). It is a plain file server with no Worker, so its `/api/` answers are made up.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { type Server, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', '..')
const BUILT = join(ROOT, 'dist', 'client')
/** This run's own local state, a folder for each server. `pnpm dev` uses .dev-home itself, and is never touched. */
const DATA_HOME = join('.dev-home', 'browser-tests')

const HOME = { id: '01900000-0000-7000-8000-000000000001', kind: 'home', label: 'Home', address_text: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5, active: true, created_at: '2026-12-31T00:00:00.000Z' }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

function listen(server: Server): Promise<number> {
  return new Promise((done, failed) => {
    server.once('error', failed)
    server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port))
  })
}

async function freePort(): Promise<number> {
  const probe = createServer()
  const port = await listen(probe)
  await new Promise((done) => probe.close(done))
  return port
}

async function serveBuiltFiles(): Promise<{ url: string; stop: () => Promise<void> }> {
  if (!existsSync(join(BUILT, 'index.html'))) throw new Error('There is no build to test. Run `pnpm test:browser`, which builds first.')
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (pathname.startsWith('/api/')) {
      const body = pathname === '/api/v1/start/points' ? { home: HOME, others: [] } : { ok: true }
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
      return
    }
    const file = join(BUILT, normalize(pathname))
    const known = pathname !== '/' && file.startsWith(BUILT) && existsSync(file) && extname(file) !== ''
    const path = known ? file : join(BUILT, 'index.html')
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(readFileSync(path))
  })
  const port = await listen(server)
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}

function stopTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return
  // The dev server has a child of its own (the Workers runtime), which Windows leaves behind.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
  else child.kill('SIGTERM')
}

export interface DevServer {
  url: string
  /** Runs a command of `cli/commands/` on this server's own database, as the owner would beside it. */
  cli: (...args: string[]) => void
  stop: () => void
}

/**
 * Starts the app on a new database: `sample` holds the invented places and Home, `fresh` is what a
 * first deploy has, the tables and nothing in them. A test that changes a lot names a folder of its own.
 */
export async function startDevServer(holds: 'sample' | 'fresh', folder: string = holds): Promise<DevServer> {
  const home = join(DATA_HOME, folder)
  rmSync(join(ROOT, home), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  const cli = (...args: string[]) => {
    const ran = spawnSync(process.execPath, [join(ROOT, 'cli', 'index.ts'), ...args], { cwd: ROOT, env: { ...process.env, SP_DEV_HOME: home }, encoding: 'utf8' })
    if (ran.status !== 0) throw new Error(`${args.join(' ')} failed on the ${folder} database.\n${ran.stdout}\n${ran.stderr}`)
  }
  if (holds === 'sample') cli('dev-seed', '--home')
  else cli('db-migrate-local')
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  // --bypass-lock: `pnpm dev` may be running in this checkout, on its own port and its own data.
  const child = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'dev', '--bypass-lock'], {
    cwd: ROOT,
    env: { ...process.env, SP_DEV_PORT: String(port), SP_DEV_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (data) => (output += data))
  child.stderr.on('data', (data) => (output += data))
  const deadline = Date.now() + 60_000
  for (;;) {
    if (child.exitCode !== null || Date.now() > deadline) {
      stopTree(child)
      throw new Error(`The dev server did not start.\n${output}`)
    }
    const up = await fetch(`${url}/api/v1/health`).then(
      (response) => response.ok,
      () => false,
    )
    if (up) return { url, cli, stop: () => stopTree(child) }
    await new Promise((done) => setTimeout(done, 200))
  }
}

export default async function setup(): Promise<() => Promise<void>> {
  const built = await serveBuiltFiles()
  const dev = await startDevServer('sample').catch(async (error: unknown) => {
    await built.stop()
    throw error
  })
  process.env.SP_TEST_BUILT_URL = built.url
  process.env.SP_TEST_DEV_URL = dev.url
  return async () => {
    dev.stop()
    await built.stop()
  }
}
