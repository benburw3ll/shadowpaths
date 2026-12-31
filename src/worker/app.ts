// The one chain every request goes through. FROZEN after wave 1.
//
// The order is the design (docs/adr/0001, decisions 3 and 4):
//   1. the owner check, before any file and any route, then that a write came from the app's own pages;
//   2. the API under /api/v1/, one folder per feature;
//   3. everything else is a static file of the app, or the app's own page.
import { Hono } from 'hono'
import type { Health } from '../shared/contracts/errors.ts'
import { API_BASE } from '../shared/features.ts'
import type { TeamKeys } from './auth/access.ts'
import { ownPagesOnly, ownerOnly } from './auth/index.ts'
import type { AppEnv } from './env.ts'
import { mountFeatures } from './features/index.ts'
import { errorResponse, handleError } from './lib/errors.ts'

/** The app. A test hands in the keys that sign its tokens (tests/worker/app.ts). */
export function createApp(options: { keysOf?: (team: string) => TeamKeys } = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use('*', ownerOnly(options.keysOf))
  app.use('*', ownPagesOnly())

  // Home and the walks are in these answers, so no copy of one stays behind in a browser. An error
  // comes back through here too.
  app.use('/api/*', async (c, next) => {
    await next()
    c.header('cache-control', 'no-store')
  })

  const api = new Hono<AppEnv>()
  api.get('/health', (c) => c.json({ ok: true } satisfies Health))
  mountFeatures(api)
  app.route(API_BASE, api)

  // A path under /api/ that no route answers is an error in the one shape, never the app's page.
  app.all('/api/*', () => errorResponse('not_found', 'There is no such route.'))

  // Static files, and the app's page for any other path (`not_found_handling` in wrangler.jsonc).
  app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

  app.onError(handleError)
  return app
}
