// The address-lookup seam (docs/adr/0005, decisions 6 and 8, docs/adr/0010 and 0011): the points
// an address may mean, and the real things on the map that the words typed so far may mean.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { FoundOnMap, LookupMatch } from '../../../shared/contracts/start.ts'

export type { FoundOnMap }

/** What a search of the map is spared, when it is (docs/adr/0011). */
export interface SuggestGiven {
  /** What the device's own search of the map found for the words. Given, the map is not asked again. */
  onMap?: FoundOnMap[]
  /** Only exact addresses are wanted, as for a start point: the map is not asked at all. */
  addressesOnly?: boolean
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
   * empty list. It throws when the map had to be asked and no service answers, and what it throws
   * never holds the words.
   */
  suggest(text: string, near: LatLon | null, given?: SuggestGiven): Promise<FoundOnMap[]>
  /**
   * Where a device asks the map's search itself (docs/adr/0011). Null where the fake answers: the
   * device then asks the Worker, and no test or `pnpm dev` reaches an outside host.
   */
  searchUrl(): Promise<string | null>
}
