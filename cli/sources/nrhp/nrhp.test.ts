import { describe, expect, it } from 'vitest'
import { registerLayer, stillListed } from './index.ts'

describe('the register', () => {
  it('is asked for the state alone: its service answers 403 to a filter with a second condition', () => {
    const layer = registerLayer('ak')
    expect(layer.where()).toBe("State='ALASKA'")
    // What the choosing on this side needs comes back with each row.
    expect(layer.fields).toEqual(expect.arrayContaining(['STATUS', 'IS_EXTANT']))
  })

  it('keeps a listing that stands, and leaves out one that was removed or is gone', () => {
    expect(stillListed({ STATUS: 'Listed', IS_EXTANT: 'True' })).toBe(true)
    expect(stillListed({ STATUS: 'Listed', IS_EXTANT: 'Unknown' })).toBe(true)
    expect(stillListed({ STATUS: 'Listed', IS_EXTANT: null })).toBe(true)
    expect(stillListed({ STATUS: 'Removed', IS_EXTANT: 'Unknown' })).toBe(false)
    expect(stillListed({ STATUS: 'Listed', IS_EXTANT: 'False' })).toBe(false)
    expect(stillListed({ STATUS: null, IS_EXTANT: 'True' })).toBe(false)
  })
})
