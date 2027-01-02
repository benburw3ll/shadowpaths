// Start points: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
//
// An address and a point travel in a body, never in a path: a start point is never in a web
// address, a log line or an error message (docs/adr/0002).
import { z } from 'zod'
import { Id, Lat, LatLon, Lon, StartPoint } from './core.ts'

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

/** The fewest letters a search of the map is made for. */
export const SUGGEST_FROM = 3

/** `place`: a thing with a name. `address`: a house on a street. `area`: a street, a town or a region. */
export const SuggestionKind = z.enum(['place', 'address', 'area'])
export type SuggestionKind = z.infer<typeof SuggestionKind>

/** One real thing the map's search found, before the owner's list is asked whether it holds it. */
export const FoundOnMap = z.object({
  /** What tells two rows apart: the map's own id for it, or the address. */
  id: z.string().min(1).max(220),
  kind: SuggestionKind,
  /** "Example Mill Ruins", or "1 Example Street". */
  name: z.string().min(1).max(200),
  /** Where that is, such as "Sampletown, ZZ". Empty when the map does not say. */
  about: z.string().max(200),
  lat: Lat,
  lon: Lon,
  /** The open map's own id for it, as a pull stores it (`way/2`). Null for an address. */
  map_ref: z.string().min(1).max(80).nullable(),
})
export type FoundOnMap = z.infer<typeof FoundOnMap>

/** The most rows one list holds. */
export const SUGGEST_AT_MOST = 8

/**
 * The body of `POST /api/v1/start/suggest`: the words typed so far, sent when the typing pauses
 * (docs/adr/0010), and what the device's own search of the map found for them (docs/adr/0011).
 */
export const SuggestRequest = z.object({
  text: z.string().trim().min(SUGGEST_FROM).max(200),
  /** What the map's search answered the device. Left out, the Worker asks the map itself. */
  on_map: z.array(FoundOnMap).max(SUGGEST_AT_MOST).optional(),
  /** The words are a start point's address: only the address lookup is asked, and the map's search never. */
  addresses_only: z.boolean().optional(),
})
export type SuggestRequest = z.infer<typeof SuggestRequest>

/** One real thing on the map that the typed words may mean. */
export const Suggestion = FoundOnMap.omit({ map_ref: true }).extend({
  /** The place in the owner's list that this already is. */
  known: z.object({ id: Id, name: z.string() }).nullable(),
})
export type Suggestion = z.infer<typeof Suggestion>

export const SuggestAnswer = z.object({ matches: z.array(Suggestion) })
export type SuggestAnswer = z.infer<typeof SuggestAnswer>

/**
 * `GET /api/v1/start/map-search`: where the device asks the map's search itself, and the rough
 * point to prefer answers around (Home rounded, never Home). With no `url` the device asks the
 * Worker, as it does in tests and `pnpm dev`.
 */
export const MapSearchAnswer = z.object({ url: z.url().nullable(), near: LatLon.nullable() })
export type MapSearchAnswer = z.infer<typeof MapSearchAnswer>

/** A suggestion as the one line a start point keeps: "1 Example Street, Sampletown, ZZ". */
export function addressOf(found: Pick<Suggestion, 'name' | 'about'>): string {
  return (found.about === '' ? found.name : `${found.name}, ${found.about}`).slice(0, 200)
}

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
