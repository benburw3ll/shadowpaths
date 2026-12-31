// Places: the API for the place list, a place's page, and the owner's own places and corrections.
// Mounted at /api/v1/places by ../index.ts. A place's name is never in a path or a log line.
import { Hono } from 'hono'
import { PlaceSearch, type PlaceSearchAnswer } from '../../../shared/contracts/places.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { searchPage } from './search.ts'

export const routes = new Hono<AppEnv>()

/** The list, narrowed by what is in the body. */
routes.post('/search', async (c) => c.json((await searchPage(c.env.DB, await readBody(c, PlaceSearch))) satisfies PlaceSearchAnswer))
