// The map's search, asked from this device (docs/adr/0011). The public server answers a browser and
// turns the Worker away, so the words typed for a place go to it from here. A start point's address
// never does: that box is not given this.
import type { LatLon } from '../../shared/contracts/core.ts'
import type { FoundOnMap } from '../../shared/contracts/start.ts'
import { mapSearchUrl, readMapSearch } from '../../shared/map-search.ts'

/** A list under a box is of no use once the owner has typed on. */
const PATIENCE_MS = 4_000

/**
 * One call to the search. Undefined when it did not answer or what came back was not an answer:
 * the Worker is then left to ask. The page's address is not sent as the referrer, and no cookie
 * goes with it.
 */
export async function askTheMap(url: string, text: string, near: LatLon | null, signal?: AbortSignal): Promise<FoundOnMap[] | undefined> {
  const stop = new AbortController()
  const typedOn = () => stop.abort()
  if (signal?.aborted) typedOn()
  signal?.addEventListener('abort', typedOn)
  const timer = setTimeout(() => stop.abort(), PATIENCE_MS)
  try {
    const response = await fetch(mapSearchUrl(url, text, near), { headers: { accept: 'application/json' }, signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit' })
    if (!response.ok) return undefined
    return readMapSearch(await response.json()) ?? undefined
  } catch (error) {
    // The owner typed on: that is not the search failing.
    if (signal?.aborted) throw error
    return undefined
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', typedOn)
  }
}
