// The dig: the API for the AI research run the owner starts with a button, and what it cost.
// Mounted at /api/v1/digs by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
