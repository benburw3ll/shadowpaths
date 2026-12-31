// Start points: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
//
// An address and a point travel in a body, never in a path: a start point is never in a web
// address, a log line or an error message (docs/adr/0002).
import { z } from 'zod'
import { Id, Lat, Lon, StartPoint } from './core.ts'

const AddressText = z.string().trim().min(3).max(200)

/** `GET /api/v1/start/points`: Home, or null on a fresh database, and the other start points, newest first. */
export const StartPointsAnswer = z.object({ home: StartPoint.nullable(), others: z.array(StartPoint) })
export type StartPointsAnswer = z.infer<typeof StartPointsAnswer>

/** The body of `POST /api/v1/start/lookup`: one press of "Look up", one call to the service. */
export const LookupRequest = z.object({ address: AddressText })
export type LookupRequest = z.infer<typeof LookupRequest>

/** One point a typed address may mean. */
export const LookupMatch = z.object({ address: z.string(), lat: Lat, lon: Lon })
export type LookupMatch = z.infer<typeof LookupMatch>

export const LookupAnswer = z.object({ matches: z.array(LookupMatch) })
export type LookupAnswer = z.infer<typeof LookupAnswer>

/**
 * The body of `PUT /api/v1/start/home` and `POST /api/v1/start/points`, which answer with the
 * `StartPoint`. The device makes the id, so a write that is sent twice lands once.
 */
export const NewStartPoint = z.object({
  id: Id,
  label: z.string().trim().min(1).max(60),
  lat: Lat,
  lon: Lon,
  /** The address that was chosen, as the lookup spells it. Null for a dropped pin. */
  address_text: AddressText.nullable(),
})
export type NewStartPoint = z.infer<typeof NewStartPoint>

/** `GET /api/v1/start/map-style`: what `MapView` draws on. */
export const MapStyleAnswer = z.object({
  /** The style's address. Null: the plain grid, drawn with no network. */
  style_url: z.url().nullable(),
  /** The credit line, in order. Empty when the map's own data names whom to credit. */
  credit: z.array(z.object({ text: z.string(), url: z.url() })),
  /** What a map with nothing on it opens to: west, south, east, north. */
  opens_on: z.tuple([Lon, Lat, Lon, Lat]),
})
export type MapStyleAnswer = z.infer<typeof MapStyleAnswer>
