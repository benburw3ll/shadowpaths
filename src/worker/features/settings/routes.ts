// Settings: the API for the settings the owner changes on a screen, and the address of the map style.
// Mounted at /api/v1/settings by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
