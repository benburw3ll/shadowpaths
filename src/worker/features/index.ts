// Every feature's API, mounted at /api/v1/<name>. FROZEN after wave 1.
//
// All eleven features are listed here already. To add a route, fill in your own feature's
// `routes.ts`: nothing in this file changes.
import type { Hono } from 'hono'
import type { FeatureName } from '../../shared/features.ts'
import type { AppEnv } from '../env.ts'
import { routes as ask } from './ask/routes.ts'
import { routes as check } from './check/routes.ts'
import { routes as digs } from './digs/routes.ts'
import { routes as drive } from './drive/routes.ts'
import { routes as places } from './places/routes.ts'
import { routes as seed } from './seed/routes.ts'
import { routes as settings } from './settings/routes.ts'
import { routes as sources } from './sources/routes.ts'
import { routes as start } from './start/routes.ts'
import { routes as taste } from './taste/routes.ts'
import { routes as walks } from './walks/routes.ts'

export const FEATURE_ROUTES = {
  start,
  settings,
  walks,
  seed,
  places,
  check,
  sources,
  drive,
  ask,
  digs,
  taste,
} satisfies Record<FeatureName, Hono<AppEnv>>

/** Mounts every feature under the API's base. */
export function mountFeatures(api: Hono<AppEnv>): void {
  for (const [name, routes] of Object.entries(FEATURE_ROUTES)) {
    api.route(`/${name}`, routes)
  }
}
