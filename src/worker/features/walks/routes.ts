// The walk log: the API for logging a walk, its card, and the list and map of walks.
// Mounted at /api/v1/walks by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
