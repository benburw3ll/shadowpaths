// Three projects, one for each place code runs. A test sits beside the code it tests; a test that
// cuts across features sits in tests/. Every project loads tests/setup/no-network.ts, so a call to
// any outside host fails.
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const noNetwork = './tests/setup/no-network.ts'

export default defineConfig({
  test: {
    projects: [
      {
        // The Worker's code, in the Workers runtime, with a local D1 database for each test file.
        // As in a build, there is no development identity: a request needs a token (tests/worker/app.ts).
        define: { __DEV_IDENTITY__: 'false' },
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              // tests/worker/migrate.ts applies these, so every test file starts with a fresh database.
              bindings: { TEST_MIGRATIONS: await readD1Migrations('./migrations') },
              // The built files of the app are not there in a test: a stand-in answers for them.
              serviceBindings: {
                ASSETS: () => new Response('<!doctype html><title>Shadowpaths</title>', { headers: { 'content-type': 'text/html' } }),
              },
            },
          }),
        ],
        test: {
          name: 'worker',
          include: ['src/worker/**/*.test.ts', 'tests/worker/**/*.test.ts'],
          setupFiles: [noNetwork, './tests/worker/migrate.ts'],
        },
      },
      {
        // The app's code, in a browser-like page.
        plugins: [react()],
        test: {
          name: 'app',
          environment: 'happy-dom',
          environmentOptions: {
            happyDOM: {
              settings: { disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true },
            },
          },
          include: ['src/app/**/*.test.{ts,tsx}'],
          setupFiles: [noNetwork, './tests/setup/app.ts'],
        },
      },
      {
        // Shared code, the CLI, the fixtures and the tests that read the repo itself, in Node.
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/shared/**/*.test.ts', 'cli/**/*.test.ts', 'fixtures/**/*.test.ts', 'tests/node/**/*.test.ts'],
          setupFiles: [noNetwork],
        },
      },
    ],
  },
})
