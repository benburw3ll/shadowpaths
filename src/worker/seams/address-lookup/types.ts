// The address-lookup seam (docs/adr/0005, decisions 6 and 8): the points an address may mean.
import type { LookupMatch } from '../../../shared/contracts/start.ts'

export interface AddressLookupSeam {
  /**
   * One call to the service. An address it does not know answers with an empty list. It throws when
   * the service is down or slow, and what it throws never holds the address.
   */
  lookup(text: string): Promise<LookupMatch[]>
}
