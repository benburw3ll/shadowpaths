import { describe, expect, it } from 'vitest'
import { env } from '../../../../tests/worker/db.ts'
import { censusAddressLookup, readable } from './census.ts'
import { FAKE_OUTAGE, fakeAddressLookup } from './fake.ts'
import { addressLookupSeam } from './index.ts'

/** The service's answer, cut to what is read and a little more, for an invented address. */
const answer = {
  result: {
    input: { benchmark: { benchmarkName: 'Public_AR_Current' } },
    addressMatches: [
      { matchedAddress: '1 EXAMPLE ST, SAMPLETOWN, ZZ, 00000', coordinates: { x: -39.5, y: 30.5 }, tigerLine: { side: 'L' } },
      { matchedAddress: '1 EXAMPLE ST, SAMPLETOWN, ZZ, 00000', coordinates: { x: -39.5, y: 30.5 }, tigerLine: { side: 'R' } },
      { matchedAddress: '1 EXAMPLE ST, MOCKFORD, ZZ, 00001', coordinates: { x: -39.31, y: 30.62 } },
    ],
  },
}

describe('the Census geocoder', () => {
  it('asks what docs/adr/0005 names, once, and reads the points', async () => {
    const asked: string[] = []
    const seam = censusAddressLookup(async (input) => {
      asked.push(String(input))
      return Response.json(answer)
    })
    expect(await seam.lookup('1 Example St & Co, Sampletown')).toEqual([
      { address: '1 Example St, Sampletown, ZZ 00000', lat: 30.5, lon: -39.5 },
      { address: '1 Example St, Mockford, ZZ 00001', lat: 30.62, lon: -39.31 },
    ])
    expect(asked).toHaveLength(1)
    const url = new URL(asked[0]!)
    expect(url.origin + url.pathname).toBe('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress')
    expect(Object.fromEntries(url.searchParams)).toEqual({ address: '1 Example St & Co, Sampletown', benchmark: 'Public_AR_Current', format: 'json' })
  })

  it('says it did not answer, and never what was asked, when it is down or answers a page', async () => {
    const failing = [() => Promise.reject(new Error('could not fetch ?address=1+Example+Street')), async () => new Response('<h1>Busy</h1>', { status: 200 }), async () => new Response('{}', { status: 500 })]
    for (const call of failing) {
      const error = await censusAddressLookup(call).lookup('1 Example Street').catch((thrown: unknown) => thrown)
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toBe('the address lookup did not answer')
      expect((error as Error).cause).toBeUndefined()
    }
  })

  it('writes an address the way a person does', () => {
    expect(readable('22-B OLD PLACEHOLDER RD, EAST TESTBURY, ZZ, 00002')).toBe('22-B Old Placeholder Rd, East Testbury, ZZ 00002')
  })
})

describe('the fake', () => {
  it('stands in for the service in tests and in development', async () => {
    expect(await addressLookupSeam(env).lookup('1 Example St, Sampletown')).toEqual([{ address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 }])
  })

  it('has two answers, none, and an outage', async () => {
    const fake = fakeAddressLookup()
    expect(await fake.lookup('1 Example Street')).toHaveLength(2)
    expect(await fake.lookup('400 Nowhere')).toEqual([])
    await expect(fake.lookup(FAKE_OUTAGE)).rejects.toThrow()
    expect(fake.calls.lookup).toBe(3)
  })
})
