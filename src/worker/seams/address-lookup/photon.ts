// Photon, the open map's search that is made to answer while words are typed (docs/adr/0010). No
// key. The device asks it first (docs/adr/0011), and this is the Worker asking when the device
// could not: the public server turns most calls from Cloudflare's addresses away.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { FoundOnMap } from '../../../shared/contracts/start.ts'
import { mapSearchUrl, readMapSearch } from '../../../shared/map-search.ts'
import { logLine } from '../../lib/log.ts'
import { userAgent } from '../map-data/user-agent.ts'

/** A list under a box is of no use once the owner has typed on. */
const PATIENCE_MS = 4_000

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
      let body: unknown
      // 0: no answer came at all.
      let status = 0
      try {
        const response = await call(mapSearchUrl(url, text, near), { headers: { 'user-agent': userAgent(contact), accept: 'application/json' }, signal: AbortSignal.timeout(PATIENCE_MS) })
        status = response.status
        body = response.ok ? await response.json() : undefined
      } catch {
        // What went wrong can quote the request, and the request holds what was typed: say nothing of it.
      }
      const rows = readMapSearch(body)
      if (rows === null) {
        // The status alone tells a refusal from a slow answer, and holds nothing that was typed.
        logLine('map_search_no_answer', { status })
        throw new Error('the map search did not answer')
      }
      return rows
    },
  }
}
