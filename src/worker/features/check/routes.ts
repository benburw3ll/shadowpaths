// The check: the API for what moves a place between candidate and checked.
// Mounted at /api/v1/check by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
