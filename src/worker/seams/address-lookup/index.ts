// Which address lookup the app talks to.
import type { Env } from '../../env.ts'
import { callsForReal } from '../real.ts'
import { censusAddressLookup } from './census.ts'
import { fakeAddressLookup } from './fake.ts'
import type { AddressLookupSeam } from './types.ts'

export type { AddressLookupSeam } from './types.ts'

export function addressLookupSeam(env: Env): AddressLookupSeam {
  return callsForReal(env, 'address') ? censusAddressLookup() : fakeAddressLookup()
}
