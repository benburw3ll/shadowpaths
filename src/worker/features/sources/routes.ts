// Sources: the API for where places come from: the sources page and the states that are on.
// Mounted at /api/v1/sources by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
