// The seed: the API for the places the owner already knew. They are loaded by a command on the
// owner's machine (cli/commands/seed-load.ts); here the owner says which were walked and where each
// one is. Mounted at /api/v1/seed by ../index.ts. No name is ever in a path or a log line, and
// nothing here calls an outside service.
import { type Context, Hono } from 'hono'
import { Id, LatLon, type Rating } from '../../../shared/contracts/core.ts'
import { AttachWalk, MatchChoice, type SeedMatchesAnswer, type SeedPlacesAnswer, SetWalked, type WalksWithoutPlaceAnswer } from '../../../shared/contracts/seed.ts'
import { type PlaceRow, PlaceRuleError, changePlace, setFact } from '../../core/places.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { conflict, notFound } from '../../lib/errors.ts'
import { refuseTwin } from '../places/near.ts'
import { acceptMatch, moveWalk, refuseMatch, seedMatches, seedPlaces, setWalked, walksWithoutPlace } from './review.ts'

export const routes = new Hono<AppEnv>()

const now = () => new Date().toISOString()

/** The place in the path, which must be one a record of the seed stands for. */
async function seededPlace(c: Context<AppEnv>): Promise<PlaceRow> {
  const id = Id.safeParse(c.req.param('id'))
  const place = id.success ? await c.env.DB.prepare(`SELECT * FROM places p WHERE p.id = ? AND EXISTS (SELECT 1 FROM place_sources ps WHERE ps.place_id = p.id AND ps.source = 'seed')`).bind(id.data).first<PlaceRow>() : null
  if (place === null) throw notFound('There is no such place among the ones you already knew.')
  return place
}

const answerFor = async (c: Context<AppEnv>, placeId?: string, options?: { matches: boolean }) => c.json({ places: await seedPlaces(c.env.DB, placeId, options) } satisfies SeedPlacesAnswer)

routes.get('/places', (c) => answerFor(c))

routes.put('/places/:id/walked', async (c) => {
  const place = await seededPlace(c)
  await setWalked(c.env.DB, place.id, await readBody(c, SetWalked), now())
  return answerFor(c, place.id, { matches: false })
})

routes.get('/places/:id/matches', async (c) => c.json({ matches: await seedMatches(c.env.DB, await seededPlace(c)) } satisfies SeedMatchesAnswer))

/** "Same place" and "Not the same" take only a place that was offered. */
async function choice(c: Context<AppEnv>): Promise<{ place: PlaceRow; other: string }> {
  const place = await seededPlace(c)
  const { place_id: other } = await readBody(c, MatchChoice)
  if (!(await seedMatches(c.env.DB, place)).some((match) => match.id === other)) throw conflict('That match is not there any more. Open the list again.')
  return { place, other }
}

/** It answers with the record as it stands now, on the place it was matched to. */
routes.post('/places/:id/accept-match', async (c) => {
  const { place, other } = await choice(c)
  try {
    await acceptMatch(c.env.DB, place.id, other, now())
  } catch (error) {
    throw error instanceof PlaceRuleError ? conflict(error.message) : error
  }
  return answerFor(c, other)
})

routes.post('/places/:id/refuse-match', async (c) => {
  const { place, other } = await choice(c)
  await refuseMatch(c.env.DB, place.id, other, now())
  return answerFor(c, place.id)
})

/** A pin the owner dropped, on a place that had none. It is a candidate from then on. */
routes.put('/places/:id/location', async (c) => {
  const place = await seededPlace(c)
  const point = await readBody(c, LatLon)
  if (place.state === 'retired') throw conflict('That place is retired. Bring it back first.')
  if (place.lat !== null) throw conflict('That place is on the map already. Its own page can move the pin.')
  await refuseTwin(c.env.DB, place, point)
  const at = now()
  await changePlace(c.env.DB, place.id, at, (draft) => setFact(draft, { fact: 'location', value: point, source: 'owner', checked_at: at, evidence_note: 'A pin the owner dropped.' }))
  return answerFor(c, place.id)
})

routes.get('/walks-without-place', async (c) => c.json({ walks: await walksWithoutPlace(c.env.DB) } satisfies WalksWithoutPlaceAnswer))

/** Ties a walk to a place, or takes it off again. It answers with the walks still without one. */
routes.put('/walks/:id/place', async (c) => {
  const id = Id.safeParse(c.req.param('id'))
  const walk = id.success ? await c.env.DB.prepare(`SELECT w.id, w.place_id, w.memo, c.rating FROM walks w LEFT JOIN cards c ON c.walk_id = w.id WHERE w.id = ? AND w.origin = 'seed'`).bind(id.data).first<{ id: string; place_id: string | null; memo: string | null; rating: Rating | null }>() : null
  if (walk === null) throw notFound('There is no such walk.')
  const { place_id } = await readBody(c, AttachWalk)
  if (place_id === null) {
    if (walk.memo === null) throw conflict('That walk has no words of its own, so it needs its place.')
  } else if (place_id !== walk.place_id) {
    const place = await c.env.DB.prepare('SELECT state FROM places WHERE id = ?').bind(place_id).first<Pick<PlaceRow, 'state'>>()
    if (place === null) throw notFound('There is no such place.')
    if (place.state === 'retired') throw conflict('That place is retired. Choose another, or bring it back first.')
  }
  await moveWalk(c.env.DB, walk, place_id, now())
  return c.json({ walks: await walksWithoutPlace(c.env.DB) } satisfies WalksWithoutPlaceAnswer)
})
