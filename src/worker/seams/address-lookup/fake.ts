// The address lookup's fake, for tests and `pnpm dev`: a fixed table of the invented region.
import type { LookupMatch } from '../../../shared/contracts/start.ts'
import type { AddressLookupSeam } from './types.ts'

/** Every address there is. Two towns have an Example Street, so typing only that has two answers. */
export const FAKE_ADDRESSES: readonly LookupMatch[] = [
  { address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 },
  { address: '1 Example Street, Mockford', lat: 30.62, lon: -39.31 },
  { address: '22 Placeholder Road, Testbury', lat: 30.34, lon: -39.72 },
  { address: '7 Specimen Lane, Exampleton', lat: 30.78, lon: -39.64 },
]

/** Typing this makes the fake fail, as when the service is down. */
export const FAKE_OUTAGE = 'the lookup is down'

export interface FakeAddressLookup extends AddressLookupSeam {
  /** How many calls were made to it. */
  readonly calls: { lookup: number }
}

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/\bst\b/g, 'street')
    .replace(/\brd\b/g, 'road')
    .replace(/\bln\b/g, 'lane')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

export function fakeAddressLookup(): FakeAddressLookup {
  const calls = { lookup: 0 }
  return {
    calls,
    async lookup(text) {
      calls.lookup++
      if (text === FAKE_OUTAGE) throw new Error('the fake address lookup is down')
      const typed = words(text)
      return FAKE_ADDRESSES.filter(({ address }) => typed.every((word) => words(address).includes(word)))
    },
  }
}
