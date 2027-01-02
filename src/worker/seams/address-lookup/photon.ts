// Photon, the open map's search that is made to answer while words are typed (docs/adr/0010). No
// key. The Worker calls it, so the service sees Cloudflare's address and not the phone's.
import { z } from 'zod'
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { SuggestionKind } from '../../../shared/contracts/start.ts'
import { userAgent } from '../map-data/user-agent.ts'
import type { FoundOnMap } from './types.ts'

/** A list under a box is of no use once the owner has typed on. */
const PATIENCE_MS = 4_000
const AT_MOST = 6
/** How wide the ground around `near` is that answers are preferred from: about an hour's drive. */
const NEAR_ZOOM = 9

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
  return { id: map_ref ?? `${name}|${lat},${lon}`, kind, name, about, lat, lon, map_ref, street: p.name === undefined ? undefined : p.street }
}

/** Two rows that read the same are told apart by their street, where the map has one. */
function toldApart(rows: (FoundOnMap & { street?: string })[]): FoundOnMap[] {
  const line = (row: FoundOnMap) => `${row.name}\n${row.about}`
  return rows.map(({ street, ...row }) => {
    const twin = rows.some((other) => other.id !== row.id && line(other) === line(row))
    return twin && street ? { ...row, about: [street, row.about].filter(Boolean).join(', ').slice(0, 200) } : row
  })
}

export interface PhotonOptions {
  /** The service's address and the contact for the User-Agent, read when a search is made. */
  settings: () => Promise<{ url: string; contact: string }>
  call?: typeof fetch
}

export interface MapSearch {
  /** One call to the service. It throws when the service is down or slow, and never says what was typed. */
  search(text: string, near: LatLon | null): Promise<FoundOnMap[]>
}

export function photonMapSearch({ settings, call = (input, init) => fetch(input, init) }: PhotonOptions): MapSearch {
  return {
    async search(text, near) {
      const { url, contact } = await settings()
      const query = new URLSearchParams({ q: text, limit: String(AT_MOST), lang: 'en' })
      if (near) {
        query.set('lat', String(near.lat))
        query.set('lon', String(near.lon))
        query.set('zoom', String(NEAR_ZOOM))
      }
      let body: unknown
      try {
        const response = await call(`${url}?${query}`, { headers: { 'user-agent': userAgent(contact), accept: 'application/json' }, signal: AbortSignal.timeout(PATIENCE_MS) })
        body = response.ok ? await response.json() : undefined
      } catch {
        // What went wrong can quote the request, and the request holds what was typed: say nothing of it.
      }
      const answer = Answer.safeParse(body)
      if (!answer.success) throw new Error('the map search did not answer')
      const rows = answer.data.features.flatMap((feature) => {
        const parsed = Feature.safeParse(feature)
        const row = parsed.success ? read(parsed.data) : null
        return row ? [row] : []
      })
      return toldApart(rows.filter((row, i) => rows.findIndex((other) => other.id === row.id) === i))
    },
  }
}
