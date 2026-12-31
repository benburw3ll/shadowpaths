// Taste: the API for what the app has learned the owner likes, and the page that corrects it.
// Mounted at /api/v1/taste by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
