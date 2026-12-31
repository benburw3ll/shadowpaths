import { beforeEach, describe, expect, it } from 'vitest'
import { SAMPLE_HOME, fixtureId, placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { DriveBatchAnswer, DriveStatusAnswer } from '../../../shared/contracts/drive.ts'
import { newId } from '../../../shared/ids.ts'
import { distanceM, estimateDriveMin } from '../../core/geo.ts'
import { isUsableSpot } from '../../core/pickable.ts'
import { changePlace, putSpot } from '../../core/places.ts'
import { applyWrites } from '../../core/writes.ts'
import { loadSettings, settingWrite } from '../../lib/settings.ts'
import { type FakeDriveTime, fakeDriveTime } from '../../seams/drive-time/fake.ts'
import type { DriveTimeSeam } from '../../seams/drive-time/index.ts'
import { runDriveBatch } from './batch.ts'
import { driveMinutesFor } from './index.ts'

type Spot = { id: string; lat: number; lon: number; state: string; reach: string }
const HOME = SAMPLE_HOME.id
const now = () => new Date().toISOString()
const spots = () => rowsOf<Spot>('SELECT * FROM parking_spots')
const rows = () => rowsOf<{ parking_spot_id: string; drive_min: number; drive_m: number | null; method: string }>('SELECT * FROM drive_times')
const batch = async (seam: DriveTimeSeam | null, estimate_only = false) => runDriveBatch(env.DB, { start_point_id: HOME, estimate_only }, await loadSettings(env.DB), seam)

/** A run as the screen makes it: batches until none are left or none was done. */
async function run(seam: DriveTimeSeam | null) {
  const answers = []
  for (let estimate = false, more = true; more; ) {
    const answer = await batch(seam, estimate)
    answers.push(answer)
    estimate = answer.service !== 'up'
    more = answer.left > 0 && answer.done > 0
    if (answers.length > 50) throw new Error('the run never ends')
  }
  return answers
}

beforeEach(async () => {
  await loadSample({ home: true })
  await applyWrites(env.DB, [settingWrite('drive.batch_size', 7, now())])
})

describe('a run of batches', () => {
  it('writes one row for each usable spot, a batch to a call, and says how many are left', async () => {
    const all = await spots()
    const usable = all.filter(isUsableSpot)
    expect(usable.length).toBeGreaterThan(7)
    expect(all.length).toBeGreaterThan(usable.length)
    const sizes: number[] = []
    const fake = fakeDriveTime()
    const answers = await run({ ...fake, matrix: (from, to) => (sizes.push(to.length), fake.matrix(from, to)) })
    expect(answers[0]).toEqual({ done: 7, left: usable.length - 7, service: 'up' })
    expect(answers.at(-1)!.left).toBe(0)
    expect(Math.max(...sizes)).toBe(7)
    expect(sizes).toHaveLength(Math.ceil(usable.length / 7))
    const written = await rows()
    expect(written.map((row) => row.parking_spot_id).sort()).toEqual(usable.map((spot) => spot.id).sort())
    expect(new Set(written.map((row) => row.method))).toEqual(new Set(['routed']))
    expect(await batch(fake)).toEqual({ done: 0, left: 0, service: 'up' })
  })

  it('writes estimates when the service fails, with no second call, and the next run replaces them', async () => {
    const usable = (await spots()).filter(isUsableSpot)
    const down: FakeDriveTime = fakeDriveTime({ down: true })
    const answers = await run(down)
    expect(down.calls.matrix).toBe(1)
    expect(answers.at(-1)).toMatchObject({ left: 0, service: 'down' })
    const guessed = await rows()
    expect(guessed).toHaveLength(usable.length)
    for (const row of guessed) {
      const spot = usable.find((s) => s.id === row.parking_spot_id)!
      expect(row).toMatchObject({ method: 'estimate', drive_m: null, drive_min: estimateDriveMin(SAMPLE_HOME, spot, { detour: 1.3, kmh: 65 }) })
    }
    // The formula of docs/adr/0005, by hand: km × 1.3 ÷ 65 × 60.
    expect(guessed[0]!.drive_min).toBe(Math.ceil(((distanceM(SAMPLE_HOME, usable.find((s) => s.id === guessed[0]!.parking_spot_id)!) / 1000) * 1.3 * 60) / 65))

    await run(fakeDriveTime())
    expect(new Set((await rows()).map((row) => row.method))).toEqual(new Set(['routed']))
    // Down again: a time by road is kept.
    await run(down)
    expect(new Set((await rows()).map((row) => row.method))).toEqual(new Set(['routed']))
  })

  it('ends with estimates when there is no key, and when no road reaches a spot', async () => {
    expect((await run(null)).at(-1)).toMatchObject({ left: 0, service: 'off' })
    const [island] = (await spots()).filter(isUsableSpot)
    const fake = fakeDriveTime()
    const answers = await run({ ...fake, matrix: async (from, to) => (await fake.matrix(from, to)).map((drive, i) => (to[i]!.lat === island!.lat && to[i]!.lon === island!.lon ? null : drive)) })
    expect(answers.at(-1)).toMatchObject({ done: 0, service: 'up' })
    expect((await rows()).filter((row) => row.method === 'estimate').map((row) => row.parking_spot_id)).toContain(island!.id)
  })

  it('works out a parking spot again when its pin has moved, and only then', async () => {
    await run(fakeDriveTime())
    const id = fixtureId('spot', 2, 1)
    const stored = (await spots()).find((spot) => spot.id === id)!
    const seenAt = (lat: number) =>
      changePlace(env.DB, placeId('Testbury Quarry Pond'), now(), (d) => putSpot(d, { lat, lon: stored.lon, kind: 'lot', reach: 'adjacent', source: 'osm', source_ref: 'fixture-2-1', checked_at: now() }))
    await seenAt(stored.lat)
    expect((await batch(fakeDriveTime())).done).toBe(0)
    await seenAt(stored.lat + 0.01)
    expect((await rows()).map((row) => row.parking_spot_id)).not.toContain(id)
    expect(await batch(fakeDriveTime())).toEqual({ done: 1, left: 0, service: 'up' })
  })

  it('leaves out a spot too far to be in any ask', async () => {
    await applyWrites(env.DB, [settingWrite('ask.max_drive_min', 10, now()), settingWrite('ask.flex_accept_min', 5, now()), settingWrite('drive.batch_size', 500, now())])
    const usable = (await spots()).filter(isUsableSpot)
    const near = usable.filter((spot) => distanceM(SAMPLE_HOME, spot) <= 15 * 1900)
    expect(near.length).toBeLessThan(usable.length)
    const sent: number[] = []
    const fake = fakeDriveTime()
    await batch({ ...fake, matrix: (from, to) => (sent.push(to.length), fake.matrix(from, to)) })
    expect(sent).toEqual([near.length])
  })
})

describe('the API', () => {
  it('works out a batch and answers the counts', async () => {
    const status = async () => DriveStatusAnswer.parse(await (await call(`/api/v1/drive/status?start=${HOME}`)).json())
    const before = await status()
    expect(before).toMatchObject({ routed: 0, estimated: 0, service: true })
    const answer = DriveBatchAnswer.parse(await (await call('/api/v1/drive/batch', { method: 'POST', json: { start_point_id: HOME } })).json())
    expect(answer).toEqual({ done: 7, left: before.todo - 7, service: 'up' })
    expect(await status()).toEqual({ routed: 7, estimated: 0, todo: before.todo - 7, service: true })
    expect((await call('/api/v1/drive/batch', { method: 'POST', json: { start_point_id: newId() } })).status).toBe(404)
    expect((await call('/api/v1/drive/status')).status).toBe(400)
  })
})

describe('driveMinutesFor', () => {
  const points = [
    { ref: 'a', lat: 30.6, lon: -39.4 },
    { ref: 'b', lat: 30.7, lon: -39.3 },
  ]

  it('answers minutes and method for points with no row, in one call, and writes nothing', async () => {
    const fake = fakeDriveTime()
    const found = await driveMinutesFor(env, HOME, points, fake)
    expect(found?.map((drive) => [drive.ref, drive.method])).toEqual([['a', 'routed'], ['b', 'routed']])
    expect(found![0]!.drive_min).toBeGreaterThan(0)
    expect(fake.calls.matrix).toBe(1)
    const guessed = await driveMinutesFor(env, HOME, points, fakeDriveTime({ down: true }))
    expect(guessed?.map((drive) => [drive.method, drive.drive_m])).toEqual([['estimate', null], ['estimate', null]])
    expect(await driveMinutesFor(env, newId(), points, fake)).toBeNull()
    expect(await rows()).toHaveLength(0)
  })
})
