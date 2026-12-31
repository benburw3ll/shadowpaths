import { describe, expect, it } from 'vitest'
import { gridLines } from './grid.ts'

describe('the plain grid', () => {
  it('has lines a thumb can tell apart at every zoom, and never more than a phone can draw', () => {
    for (let zoom = 3; zoom <= 18; zoom++) {
      // What a map 400 points wide and high shows of the invented region at this zoom.
      const half = (200 * 360) / (512 * 2 ** zoom)
      const { features } = gridLines([-39.5 - half, 30.5 - half, -39.5 + half, 30.5 + half], zoom)
      expect(features.length, `zoom ${zoom}`).toBeGreaterThan(8)
      expect(features.length, `zoom ${zoom}`).toBeLessThan(100)
    }
  })
})
