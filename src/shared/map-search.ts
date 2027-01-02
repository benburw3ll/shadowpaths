// The open map's search, Photon: what is asked of it and how its answer is read (docs/adr/0010 and
// 0011). Both halves use it: the device asks the search itself, and the Worker asks when the
// device could not.
import { z } from 'zod'
import type { LatLon } from './contracts/core.ts'
import type { FoundOnMap, SuggestionKind } from './contracts/start.ts'

/** A house number, then a street and a town: "12 Example St Sampletown". */
export function readsLikeAddress(text: string): boolean {
  return /^\d+[a-z]?(\s+\S+){3,}/i.test(text.trim())
}

/** How many rows are asked for. */
export const MAP_SEARCH_AT_MOST = 6
/** How wide the ground around `near` is that answers are preferred from: about an hour's drive. */
const NEAR_ZOOM = 9

/** The address one search is asked at: the words, and a rough point to prefer answers around. */
export function mapSearchUrl(base: string, text: string, near: LatLon | null): string {
  const query = new URLSearchParams({ q: text, limit: String(MAP_SEARCH_AT_MOST), lang: 'en' })
  if (near) {
    query.set('lat', String(near.lat))
    query.set('lon', String(near.lon))
    query.set('zoom', String(NEAR_ZOOM))
  }
  return `${base}?${query}`
}

const Word = z.string().optional()
const Feature = z.object({
  // The longitude comes first.
  geometry: z.object({ coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) }),
  properties: z.object({
    osm_type: Word,
    osm_id: z.number().int().optional(),
    /** Its layer: `house`, `street`, `locality`, `district`, `city`, `county`, `state`, `country` or `other`. */
    type: Word,
    name: Word,
    housenumber: Word,
    street: Word,
    locality: Word,
    district: Word,
    city: Word,
    county: Word,
    state: Word,
    country: Word,
    postcode: Word,
  }),
})
type Feature = z.infer<typeof Feature>
const Answer = z.object({ features: z.array(z.unknown()) })

const MAP_KINDS: Record<string, string> = { N: 'node', W: 'way', R: 'relation' }
const AREAS = new Set(['street', 'locality', 'district', 'city', 'county', 'state', 'country'])

const clean = (word: string | undefined) => word?.replace(/\s+/g, ' ').trim() || undefined

/** One answer as a row of the list, or null for one with no name to show. */
function read({ geometry, properties }: Feature): (FoundOnMap & { street?: string }) | null {
  const [lon, lat] = geometry.coordinates
  const p = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, typeof value === 'string' ? clean(value) : value])) as Feature['properties']
  const door = [p.housenumber, p.street].filter(Boolean).join(' ')
  const name = (p.name ?? door).slice(0, 200)
  if (name === '') return null
  const kind: SuggestionKind = p.name === undefined ? (p.housenumber ? 'address' : 'area') : AREAS.has(p.type ?? '') ? 'area' : 'place'
  // The town, then the state. The country only where the map names no state.
  const town = [p.city, p.locality, p.district, p.county].find((part) => part !== undefined && part !== name)
  const state = p.state === name ? undefined : p.state
  const region = kind === 'address' ? [state, p.postcode].filter(Boolean).join(' ') : state
  const about = [town, region || (p.country === name ? undefined : p.country)].filter(Boolean).join(', ').slice(0, 200)
  const kindOnMap = MAP_KINDS[p.osm_type ?? '']
  const map_ref = kindOnMap !== undefined && p.osm_id !== undefined ? `${kindOnMap}/${p.osm_id}` : null
  return { id: map_ref ?? `${name}|${lat},${lon}`.slice(0, 220), kind, name, about, lat, lon, map_ref, street: p.name === undefined ? undefined : p.street }
}

/** Two rows that read the same are told apart by their street, where the map has one. */
function toldApart(rows: (FoundOnMap & { street?: string })[]): FoundOnMap[] {
  const line = (row: FoundOnMap) => `${row.name}\n${row.about}`
  return rows.map(({ street, ...row }) => {
    const twin = rows.some((other) => other.id !== row.id && line(other) === line(row))
    return twin && street ? { ...row, about: [street, row.about].filter(Boolean).join(', ').slice(0, 200) } : row
  })
}

/**
 * The rows of one answer of the search, the likeliest first. A thing with no name, or one that
 * can't be read, is left out. Null when what came back is not an answer of the search at all.
 */
export function readMapSearch(body: unknown): FoundOnMap[] | null {
  const answer = Answer.safeParse(body)
  if (!answer.success) return null
  const rows = answer.data.features.flatMap((feature) => {
    const parsed = Feature.safeParse(feature)
    const row = parsed.success ? read(parsed.data) : null
    return row ? [row] : []
  })
  return toldApart(rows.filter((row, i) => rows.findIndex((other) => other.id === row.id) === i))
}
