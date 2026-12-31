// The seed: the API for the places the owner already knew: loading them and reviewing them.
// Mounted at /api/v1/seed by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
