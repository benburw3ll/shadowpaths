import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { clearFromDevice, type DeviceKey, keepOnDevice, readFromDevice } from './offline.ts'

const Picks = z.object({ names: z.array(z.string()) })

describe('the device store', () => {
  it('keeps a value and reads it back with the time it was kept', async () => {
    await keepOnDevice('last-picks', Picks, { names: ['Example Mill Ruins'] })
    const kept = await readFromDevice('last-picks', Picks)
    expect(kept?.value).toEqual({ names: ['Example Mill Ruins'] })
    expect(Date.parse(kept!.savedAt)).not.toBeNaN()
  })

  it('puts a copy right without making it look newer', async () => {
    await keepOnDevice('last-picks', Picks, { names: [] }, '2026-12-01T12:00:00.000Z')
    expect(await readFromDevice('last-picks', Picks)).toEqual({ value: { names: [] }, savedAt: '2026-12-01T12:00:00.000Z' })
  })

  it('puts a new ask in the place of the last one, and leaves the chosen pick alone', async () => {
    await keepOnDevice('chosen-pick', Picks, { names: ['Exampleton Trestle'] })
    await keepOnDevice('last-picks', Picks, { names: ['Testbury Quarry Pond'] })
    expect((await readFromDevice('last-picks', Picks))?.value.names).toEqual(['Testbury Quarry Pond'])
    expect((await readFromDevice('chosen-pick', Picks))?.value.names).toEqual(['Exampleton Trestle'])
  })

  it('refuses any other key', async () => {
    const other = 'home' as DeviceKey
    await expect(keepOnDevice(other, Picks, { names: [] })).rejects.toThrow(/Only the last picks/)
    await expect(readFromDevice(other, Picks)).rejects.toThrow(/Only the last picks/)
  })

  it('refuses a value that is not the shape, and reads an old shape as nothing', async () => {
    await expect(keepOnDevice('last-picks', Picks, { names: 'one' } as never)).rejects.toThrow()
    await keepOnDevice('last-picks', z.object({ old: z.boolean() }), { old: true })
    expect(await readFromDevice('last-picks', Picks)).toBeNull()
    await clearFromDevice('chosen-pick')
    expect(await readFromDevice('chosen-pick', Picks)).toBeNull()
  })
})
