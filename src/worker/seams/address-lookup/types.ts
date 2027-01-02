// The address-lookup seam (docs/adr/0005, decisions 6 and 8, and docs/adr/0010): the points an
// address may mean, and the real things on the map that the words typed so far may mean.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { LookupMatch, Suggestion } from '../../../shared/contracts/start.ts'

/** A suggestion before the owner's list is asked whether it holds it already. */
export interface FoundOnMap extends Omit<Suggestion, 'known'> {
  /** The open map's own id for it, as a pull stores it (`way/2`). Null for an address. */
  map_ref: string | null
}

export interface AddressLookupSeam {
  /**
   * One call to the service. An address it does not know answers with an empty list. It throws when
   * the service is down or slow, and what it throws never holds the address.
   */
  lookup(text: string): Promise<LookupMatch[]>
  /**
   * What the words typed so far may mean, the likeliest first: places by name, addresses, streets
   * and towns. `near` is a rough point to prefer answers around. Nothing found answers with an
   * empty list. It throws when no service answers, and what it throws never holds the words.
   */
  suggest(text: string, near: LatLon | null): Promise<FoundOnMap[]>
}
