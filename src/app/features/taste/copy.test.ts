import { describe, expect, it } from 'vitest'
import { LAND_KINDS, PARKING_KINDS } from '../../../shared/contracts/core.ts'
import type { NamedTasteReason } from '../../../shared/contracts/taste.ts'
import { copy, reasonLine } from './copy.ts'

const learned = (key: string, loved: number, example?: string): NamedTasteReason => ({ key, from: 'learned', walks: loved, loved, ...(example ? { example } : {}) })

describe('a reason as one line', () => {
  it.each([
    [learned('tag:ruins', 3, 'Example Mill Ruins'), 'Because you loved 3 walks tagged ruins, like Example Mill Ruins'],
    [learned('tag:rail-bed', 1, 'Sample County Rail Bed'), 'Because you loved Sample County Rail Bed, also tagged rail bed'],
    [learned('walk:long', 1, 'Demo Dam Walk'), 'Because you loved Demo Dam Walk, also a long walk'],
    [learned('walk:long', 4), 'Because you loved 4 long walks'],
    [learned('isolated:yes', 2, 'Demo Dam Walk'), 'Because you loved 2 walks with nobody around, like Demo Dam Walk'],
    [learned('land:state-forest', 1), 'Because you loved a walk on state forest land'],
    [learned('parking:pull-off', 2), 'Because you loved 2 walks with parking at a pull-off'],
    [{ key: 'tag:ghost-town', from: 'correction', walks: 0, loved: 0, verdict: 'more' } as const, 'You asked for more: ghost town'],
  ])('%j', (reason, line) => {
    expect(reasonLine(reason)).toBe(line)
    expect(line).not.toMatch(/%/)
  })

  it('has words for every kind of land and of parking', () => {
    for (const key of [...LAND_KINDS.map((kind) => `land:${kind}`), ...PARKING_KINDS.map((kind) => `parking:${kind}`)]) expect(copy.signals[key], key).toBeDefined()
  })
})
