// Tying a place already known to its match, and pinning one, ask nothing of any outside service.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { call, signedInEnv } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { createPlace, writesOf } from '../../core/places.ts'
import { applyWrites } from '../../core/writes.ts'
import { addressLookupSeam } from '../../seams/address-lookup/index.ts'
import { driveTimeSeam } from '../../seams/drive-time/index.ts'
import { landDataSeam } from '../../seams/land-data/index.ts'
import { mapDataSeam } from '../../seams/map-data/index.ts'

const SCHOOL = placeId('Mock Schoolhouse')
const BRIDGE = placeId('Sample Timber Bridge')
const outside = vi.fn<typeof fetch>()

beforeEach(async () => {
  await loadSample({ home: true })
  // Every service is the real one here, not its fake, so a call to any of them is a fetch. None gets out.
  Object.assign(signedInEnv, { REAL_SERVICES: 'map,address,drive,model', ORS_API_KEY: 'sample' })
  outside.mockReset().mockRejectedValue(new Error('no call leaves a test'))
  vi.spyOn(globalThis, 'fetch').mockImplementation(outside)
})
afterEach(() => {
  delete signedInEnv.REAL_SERVICES
  delete signedInEnv.ORS_API_KEY
  vi.restoreAllMocks()
})

it('makes no outside call for a match or for a pin', async () => {
  const twin = createPlace({ name: 'The Mock Schoolhouse', source: 'osm', source_ref: 'node/-77', at_point: { lat: 30.61, lon: -39.52 }, at: '2026-12-02T12:00:00.000Z' })
  await applyWrites(env.DB, writesOf(twin))
  const seed = async (method: string, path: string, json?: unknown) => expect((await call(`/api/v1/seed/places/${path}`, { method, json })).status, path).toBe(200)

  await seed('GET', `${SCHOOL}/matches`)
  await seed('POST', `${SCHOOL}/accept-match`, { place_id: twin.place.id })
  await seed('PUT', `${BRIDGE}/location`, { lat: 30.44, lon: -39.61 })
  expect(await rowsOf('SELECT id, state, merged_into_id FROM places WHERE id IN (?, ?) ORDER BY id', SCHOOL, BRIDGE)).toEqual(
    [
      { id: SCHOOL, state: 'retired', merged_into_id: twin.place.id },
      { id: BRIDGE, state: 'candidate', merged_into_id: null },
    ].sort((a, b) => (a.id < b.id ? -1 : 1)),
  )
  expect(outside).not.toHaveBeenCalled()

  // A call to any of the services would have been seen.
  const at = { lat: 30.44, lon: -39.61 }
  for (const ask of [
    () => mapDataSeam(signedInEnv).around([{ ref: 'a', ...at }], 100),
    () => landDataSeam(signedInEnv).unitsAt(at),
    () => driveTimeSeam(signedInEnv).footRoute(at, at),
    () => addressLookupSeam(signedInEnv).lookup('1 Example Street, Sampletown'),
  ]) {
    outside.mockClear()
    await expect(ask()).rejects.toThrow()
    expect(outside).toHaveBeenCalled()
  }
})
