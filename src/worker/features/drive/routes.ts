// Drive times: the API for working out and storing the drive from a start point to each parking spot.
// Mounted at /api/v1/drive by ../index.ts. Nothing is built here yet.
import { Hono } from 'hono'
import type { AppEnv } from '../../env.ts'

export const routes = new Hono<AppEnv>()
