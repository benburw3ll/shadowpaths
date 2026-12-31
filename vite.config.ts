// One config builds and serves both halves: the React app, and the Worker that serves it and its
// API, running in the Workers runtime in development too (docs/adr/0001, decision 16).
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Port 5210 is this repo's own (AGENTS.md). Another checkout or a test run names a free one. */
const port = Number(process.env.SP_DEV_PORT ?? 5210)

/** Where local state lives: the local database and anything else the runtime keeps. Gitignored. */
const stateDir = process.env.SP_DEV_HOME ?? '.dev-home'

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
  ],
  // The port is strict: a second server fails and says so, and never moves to another port.
  server: { host: '127.0.0.1', port, strictPort: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
  build: {
    sourcemap: false,
  },
})
