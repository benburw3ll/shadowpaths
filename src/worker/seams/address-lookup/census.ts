// The U.S. Census Bureau's geocoder (docs/adr/0005, decision 6). No key. The Worker calls it, so the
// service sees Cloudflare's address and not the phone's.
import { z } from 'zod'
import type { LookupMatch } from '../../../shared/contracts/start.ts'
import type { AddressLookupSeam } from './types.ts'

const ENDPOINT = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress'
const PATIENCE_MS = 10_000

const Answer = z.object({
  result: z.object({
    // x is the longitude and y the latitude.
    addressMatches: z.array(z.object({ matchedAddress: z.string(), coordinates: z.object({ x: z.number(), y: z.number() }) })),
  }),
})

/** The service answers in capitals. "12 EXAMPLE ST, SAMPLETOWN, ZZ, 00000" reads "12 Example St, Sampletown, ZZ 00000". */
export function readable(address: string): string {
  const parts = address.split(',').map((part) => part.trim())
  const zip = parts.length > 2 && /^\d{5}(-\d{4})?$/.test(parts.at(-1)!) ? parts.pop() : undefined
  const state = parts.length > 1 && /^[A-Z]{2}$/.test(parts.at(-1)!) ? parts.pop() : undefined
  const words = parts.map((part) => part.toLowerCase().replace(/(^|[\s-])([a-z])/g, (all) => all.toUpperCase()))
  return [...words, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

/** `patienceMs` is how long an answer is waited for: less for a list shown while the owner types. */
export function censusAddressLookup(call: typeof fetch = (input, init) => fetch(input, init), patienceMs = PATIENCE_MS): Pick<AddressLookupSeam, 'lookup'> {
  return {
    async lookup(text) {
      const query = new URLSearchParams({ address: text, benchmark: 'Public_AR_Current', format: 'json' })
      let body: unknown
      try {
        const response = await call(`${ENDPOINT}?${query}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(patienceMs) })
        body = response.ok ? await response.json() : undefined
      } catch {
        // What went wrong can quote the request, and the request holds the address: say nothing of it.
      }
      const answer = Answer.safeParse(body)
      if (!answer.success) throw new Error('the address lookup did not answer')
      const matches = answer.data.result.addressMatches.map(({ matchedAddress, coordinates }): LookupMatch => ({ address: readable(matchedAddress), lat: coordinates.y, lon: coordinates.x }))
      return matches.filter((match, i) => matches.findIndex((other) => other.address === match.address) === i)
    },
  }
}
