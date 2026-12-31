// The walk log: the API for logging a walk, its card, and the list and map of walks.
// Mounted at /api/v1/walks by ../index.ts.
//
// No route here takes a name, a note or a point in its path, and no error repeats one.
import { Hono } from 'hono'
import { Id } from '../../../shared/contracts/core.ts'
import { PlaceSearchRequest, type PlaceSearchAnswer, WalkCursor, type WalkDeleted, WalkInput, type WalkList, type WalkMap, type WalkPlace, type WalkSaved, type WalkView } from '../../../shared/contracts/walks.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { badRequest, notFound } from '../../lib/errors.ts'
import { listWalks, mapWalks } from './list.ts'
import { findWalkPlaces, walkPlace } from './places.ts'
import { bringPlaceBack, readWalk, removeWalk, saveWalk } from './walks.ts'

export const routes = new Hono<AppEnv>()

/** An id from the address. Anything else there names nothing. */
function idIn(text: string): string {
  const id = Id.safeParse(text)
  if (!id.success) throw notFound()
  return id.data
}

/** The walks, newest first, a page at a time. */
routes.get('/', async (c) => {
  const cursor = WalkCursor.nullable().safeParse(c.req.query('after') ?? null)
  if (!cursor.success) throw badRequest('That page of the log is not there.')
  return c.json((await listWalks(c.env.DB, cursor.data)) satisfies WalkList)
})

/** The walked places that have a location. */
routes.get('/map', async (c) => c.json((await mapWalks(c.env.DB)) satisfies WalkMap))

/** The places a typed name may mean, each with the parking spots a person can walk from. */
routes.post('/place-search', async (c) => {
  const { name } = await readBody(c, PlaceSearchRequest)
  return c.json({ places: await findWalkPlaces(c.env.DB, name) } satisfies PlaceSearchAnswer)
})

/** The place a link or the chosen pick names. */
routes.get('/places/:id', async (c) => {
  const place = await walkPlace(c.env.DB, idIn(c.req.param('id')))
  if (place === null) throw notFound('That place is not in the list any more.')
  return c.json(place satisfies WalkPlace)
})

routes.get('/:id', async (c) => {
  const walk = await readWalk(c.env.DB, idIn(c.req.param('id')))
  if (walk === null) throw notFound('That walk is not in the log any more.')
  return c.json(walk satisfies WalkView)
})

/** Logs a walk with its card, or puts a logged one right. */
routes.put('/:id', async (c) => {
  const id = idIn(c.req.param('id'))
  const input = await readBody(c, WalkInput)
  return c.json((await saveWalk(c.env.DB, id, input, new Date())) satisfies WalkSaved)
})

/**
 * Takes a logged walk back, with what its card did to the place. With `?bring_back=1` a place this
 * walk retired as never again comes back too, in the same transaction.
 */
routes.delete('/:id', async (c) => {
  const id = idIn(c.req.param('id'))
  await removeWalk(c.env.DB, id, { bringBack: c.req.query('bring_back') === '1' }, new Date())
  return c.json({ id } satisfies WalkDeleted)
})

/** Brings back the place this walk's card retired. */
routes.post('/:id/bring-place-back', async (c) => c.json((await bringPlaceBack(c.env.DB, idIn(c.req.param('id')), new Date())) satisfies WalkSaved))
