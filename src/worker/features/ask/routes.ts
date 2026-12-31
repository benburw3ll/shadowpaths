// The ask: the API for an ask, its picks, and the saved presets.
// Mounted at /api/v1/ask by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
