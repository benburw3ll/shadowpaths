// One config builds and serves both halves: the React app, and the Worker that serves it and its
// API, running in the Workers runtime in development too (docs/adr/0001, decision 16).
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { type Plugin, defineConfig } from 'vite'

/** Port 5210 is this repo's own (AGENTS.md). Another checkout or a test run names a free one. */
const port = Number(process.env.SP_DEV_PORT ?? 5210)

/** Where local state lives: the local database and anything else the runtime keeps. Gitignored. */
const stateDir = process.env.SP_DEV_HOME ?? '.dev-home'

/** The files of `public/`, as the paths they are served at. */
function publicFiles(dir = 'public', at = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? publicFiles(join(dir, entry.name), `${at}/${entry.name}`) : [`${at}/${entry.name}`]))
}

/**
 * Writes the service worker's list of files (src/app/sw/sw.ts): everything the app is made of, and
 * a version that changes when any of it does. The page is listed as `/`.
 */
function serviceWorkerFiles(): Plugin {
  return {
    name: 'shadowpaths:service-worker-files',
    apply: 'build',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const worker = bundle['sw.js']
        if (worker?.type !== 'chunk') this.error('The build made no sw.js.')
        if (worker.imports.length > 0) this.error('sw.js must stand alone: it shares code with the app.')
        const hash = createHash('sha256')
        const files = ['/']
        for (const [name, output] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
          if (name === 'sw.js' || name.endsWith('.map') || name.startsWith('.')) continue
          if (name !== 'index.html') files.push(`/${name}`)
          hash.update(name).update(output.type === 'chunk' ? output.code : output.source)
        }
        for (const path of publicFiles()) {
          files.push(path)
          hash.update(path).update(readFileSync(join('public', path)))
        }
        worker.code = worker.code.replaceAll('__SW_FILES__', JSON.stringify(files)).replaceAll('__SW_VERSION__', JSON.stringify(hash.digest('hex').slice(0, 16)))
      },
    },
  }
}

export default defineConfig({
  plugins: [
    {
      // Only `pnpm dev` has the development identity (src/worker/auth/). It hangs on the command and
      // on no environment variable, so nothing set in a shell can put it in a build.
      name: 'shadowpaths:dev-identity',
      config: (_config, { command, isPreview }) => ({ define: { __DEV_IDENTITY__: JSON.stringify(command === 'serve' && !isPreview) } }),
    },
    react(),
    tailwindcss(),
    cloudflare({
      persistState: { path: stateDir },
      // No debugger port: several checkouts run side by side and would fight over one.
      inspectorPort: false,
    }),
    serviceWorkerFiles(),
  ],
  // The port is strict: a second server fails and says so, and never moves to another port.
  server: { host: '127.0.0.1', port, strictPort: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
  build: {
    sourcemap: false,
  },
  // The map library starts its worker as a module.
  worker: { format: 'es' },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { index: 'index.html', sw: 'src/app/sw/sw.ts' },
          output: {
            // The service worker keeps one address for good, at the root, so it can serve every page.
            entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
          },
        },
      },
    },
  },
})
