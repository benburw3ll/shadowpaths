// Places: the API for the place list, a place's page, and the owner's own places and corrections.
// Mounted at /api/v1/places by ../index.ts. A place's name is never in a path or a log line.
import { type Context, Hono } from 'hono'
import { Id } from '../../../shared/contracts/core.ts'
import { EditPlace, EditSpot, NewPlaceBody, NewSpotBody, type PlaceCounts, PlaceSearch, type PlaceSearchAnswer, type PlaceView, RetirePlace } from '../../../shared/contracts/places.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { notFound } from '../../lib/errors.ts'
import { addPlace, addSpot, bringPlaceBack, editPlace, editSpot, retirePlace } from './edit.ts'
import { searchPage } from './search.ts'
import { placeCounts, placeView } from './view.ts'

export const routes = new Hono<AppEnv>()

/** The list, narrowed by what is in the body. */
routes.post('/search', async (c) => c.json((await searchPage(c.env.DB, await readBody(c, PlaceSearch))) satisfies PlaceSearchAnswer))

routes.get('/counts', async (c) => c.json((await placeCounts(c.env.DB)) satisfies PlaceCounts))

/** An id in the path. One that is no id at all is no such thing. */
function idOf(c: Context<AppEnv>, name: string, missing: string): string {
  const id = Id.safeParse(c.req.param(name))
  if (!id.success) throw notFound(missing)
  return id.data
}
const placeOf = (c: Context<AppEnv>) => idOf(c, 'id', 'There is no such place.')
const now = () => new Date().toISOString()

async function answerWith(c: Context<AppEnv>, id: string) {
  const place = await placeView(c.env.DB, id)
  if (place === null) throw notFound('There is no such place.')
  return c.json(place satisfies PlaceView)
}

routes.get('/:id', (c) => answerWith(c, placeOf(c)))

// The owner's own word, and nothing else: no source and no model sets a fact through these.
routes.post('/', async (c) => answerWith(c, await addPlace(c.env.DB, await readBody(c, NewPlaceBody), now())))

routes.patch('/:id', async (c) => {
  await editPlace(c.env.DB, placeOf(c), await readBody(c, EditPlace), now())
  return answerWith(c, placeOf(c))
})

routes.post('/:id/parking-spots', async (c) => {
  await addSpot(c.env.DB, placeOf(c), await readBody(c, NewSpotBody), now())
  return answerWith(c, placeOf(c))
})

routes.patch('/:id/parking-spots/:spotId', async (c) => {
  await editSpot(c.env.DB, placeOf(c), idOf(c, 'spotId', 'There is no such parking spot.'), await readBody(c, EditSpot), now())
  return answerWith(c, placeOf(c))
})

routes.post('/:id/retire', async (c) => {
  await retirePlace(c.env.DB, placeOf(c), await readBody(c, RetirePlace), now())
  return answerWith(c, placeOf(c))
})

routes.post('/:id/bring-back', async (c) => {
  await bringPlaceBack(c.env.DB, placeOf(c), now())
  return answerWith(c, placeOf(c))
})
