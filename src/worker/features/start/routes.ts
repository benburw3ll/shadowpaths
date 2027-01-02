// Start points: the API for Home and the one-off start points drive times are measured from.
// Mounted at /api/v1/start by ../index.ts.
//
// No route here takes an address or a point in its path, and no error repeats one.
import { Hono } from 'hono'
import type { LatLon, StartPoint } from '../../../shared/contracts/core.ts'
import { LookupRequest, NewStartPoint, SuggestRequest, type LookupAnswer, type MapSearchAnswer, type MapStyleAnswer, type StartPointsAnswer, type SuggestAnswer, type Suggestion } from '../../../shared/contracts/start.ts'
import { findDuplicate } from '../../core/duplicates.ts'
import { roundPoint } from '../../core/geo.ts'
import { type Db, type RowOf, type Write, applyWrites, insertRow } from '../../core/writes.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { conflict, unavailable } from '../../lib/errors.ts'
import { type FoundOnMap, addressLookupSeam } from '../../seams/address-lookup/index.ts'
import { mapStyleSeam } from '../../seams/map-style/index.ts'

export const routes = new Hono<AppEnv>()

const view = (row: RowOf<'start_points'>): StartPoint => ({ ...row, active: row.active === 1 })

const newRow = (point: NewStartPoint, kind: StartPoint['kind']) => insertRow('start_points', { ...point, kind, active: 1, created_at: new Date().toISOString() }, 'ignore')

/** The row an id landed as. A write sent twice finds the first one's. */
async function landed(db: Db, id: string, kind: StartPoint['kind']): Promise<StartPoint> {
  const row = await db.prepare('SELECT * FROM start_points WHERE id = ?').bind(id).first<RowOf<'start_points'>>()
  if (row?.kind !== kind) throw conflict('That start point was already saved as something else. Try again.')
  return view(row)
}

/** Home and the other start points in use. */
routes.get('/points', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM start_points WHERE active = 1 ORDER BY created_at DESC, id DESC').all<RowOf<'start_points'>>()
  const points = results.map(view)
  return c.json({ home: points.find((point) => point.kind === 'home') ?? null, others: points.filter((point) => point.kind !== 'home') } satisfies StartPointsAnswer)
})

/** The points a typed address may mean: one call to the service, and nothing is kept or logged. */
routes.post('/lookup', async (c) => {
  const { address } = await readBody(c, LookupRequest)
  try {
    return c.json({ matches: await addressLookupSeam(c.env).lookup(address) } satisfies LookupAnswer)
  } catch {
    throw unavailable('The address lookup is not answering. Try again in a minute, or drop a pin.')
  }
})

/** How much of Home the search is told, to prefer what is near: one decimal is about ten kilometres. */
const NEAR_DECIMALS = 1

/** Where the search is told to prefer answers around: near Home, and never Home's own point. */
export async function roughlyHome(db: Db): Promise<LatLon | null> {
  const home = await db.prepare("SELECT lat, lon FROM start_points WHERE kind = 'home' AND active = 1").first<LatLon>()
  return home && roundPoint(home, NEAR_DECIMALS)
}

/** The place of the owner's list that a thing on the map already is. An address is never one. */
async function knownAs(db: Db, found: FoundOnMap): Promise<Suggestion['known']> {
  if (found.kind === 'address') return null
  const refs = found.map_ref === null ? [] : [{ source: 'osm', source_ref: found.map_ref }]
  const match = await findDuplicate(db, { name: found.name, lat: found.lat, lon: found.lon, refs })
  return match && { id: match.place.id, name: match.place.name }
}

/**
 * Where the device asks the map's search itself, and the rough point it is told to prefer answers
 * around (docs/adr/0011). The search turns the Worker away, and answers a browser.
 */
routes.get('/map-search', async (c) => c.json({ url: await addressLookupSeam(c.env).searchUrl(), near: await roughlyHome(c.env.DB) } satisfies MapSearchAnswer))

/**
 * The real things on the map that the words typed so far may mean, asked as the typing pauses
 * (docs/adr/0010). The device sends what its own search of the map found, and this says which of
 * them are in the list already and puts the exact addresses beside them (docs/adr/0011). Without
 * that, the Worker asks the map, telling it only roughly where Home is. Nothing is kept or logged.
 */
routes.post('/suggest', async (c) => {
  const { text, on_map: onMap, addresses_only: addressesOnly } = await readBody(c, SuggestRequest)
  const asksTheMap = onMap === undefined && !addressesOnly
  let found: FoundOnMap[]
  try {
    found = await addressLookupSeam(c.env).suggest(text, asksTheMap ? await roughlyHome(c.env.DB) : null, { onMap, addressesOnly })
  } catch {
    throw unavailable('The map search is not answering. Type the name, or drop a pin.')
  }
  const matches = await Promise.all(
    found.map(async (row) => {
      const { map_ref: _ref, ...shown } = row
      return { ...shown, known: await knownAs(c.env.DB, row) }
    }),
  )
  return c.json({ matches } satisfies SuggestAnswer)
})

/** Sets Home, or moves it: the new row goes in and the old one is turned off, together. */
routes.put('/home', async (c) => {
  const point = await readBody(c, NewStartPoint)
  // A write sent again after a later move finds its row there, and must not turn the newer one off.
  const turnOff: Write = {
    sql: "UPDATE start_points SET active = 0 WHERE kind = 'home' AND active = 1 AND NOT EXISTS (SELECT 1 FROM start_points WHERE id = ?)",
    params: [point.id],
  }
  await applyWrites(c.env.DB, [turnOff, newRow(point, 'home')])
  return c.json(await landed(c.env.DB, point.id, 'home'))
})

/** Adds a start point for one trip, such as a hotel. */
routes.post('/points', async (c) => {
  const point = await readBody(c, NewStartPoint)
  await applyWrites(c.env.DB, [newRow(point, 'address')])
  return c.json(await landed(c.env.DB, point.id, 'address'), 201)
})

/** What the app draws a map on. */
routes.get('/map-style', async (c) => c.json((await mapStyleSeam(c.env).style()) satisfies MapStyleAnswer))
