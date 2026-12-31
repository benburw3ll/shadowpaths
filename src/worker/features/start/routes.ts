// Start points: the API for Home and the one-off start points drive times are measured from.
// Mounted at /api/v1/start by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
