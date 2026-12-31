// Places: the API for the place list, a place's page, and the owner's own places and corrections.
// Mounted at /api/v1/places by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
