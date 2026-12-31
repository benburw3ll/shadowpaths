// Places: the API for the place list, a place's page, and the owner's own places and corrections.
// Mounted at /api/v1/places by ../index.ts. A place's name is never in a path or a log line.
import { Hono } from 'hono'
import { Id } from '../../../shared/contracts/core.ts'
import { type PlaceCounts, PlaceSearch, type PlaceSearchAnswer, type PlaceView } from '../../../shared/contracts/places.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { notFound } from '../../lib/errors.ts'
import { searchPage } from './search.ts'
import { placeCounts, placeView } from './view.ts'

export const routes = new Hono<AppEnv>()

/** The list, narrowed by what is in the body. */
routes.post('/search', async (c) => c.json((await searchPage(c.env.DB, await readBody(c, PlaceSearch))) satisfies PlaceSearchAnswer))

routes.get('/counts', async (c) => c.json((await placeCounts(c.env.DB)) satisfies PlaceCounts))

routes.get('/:id', async (c) => {
  const id = Id.safeParse(c.req.param('id'))
  const place = id.success ? await placeView(c.env.DB, id.data) : null
  if (place === null) throw notFound('There is no such place.')
  return c.json(place satisfies PlaceView)
})
