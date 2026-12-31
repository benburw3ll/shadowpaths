// The land data's fake: it answers from the units it is handed, and calls nothing.
import type { Box } from '../../core/geo.ts'
import type { LandDataSeam, LandUnit } from './types.ts'

/** A unit of invented land, as a plain box. */
export interface FakeLand {
  unit: LandUnit
  box: Box
}

/** The fake, with a count of the queries made to it. `down` makes every one fail. */
export function fakeLandData(land: readonly FakeLand[] = [], options: { down?: boolean } = {}): LandDataSeam & { readonly calls: { unitsAt: number } } {
  const calls = { unitsAt: 0 }
  return {
    calls,
    async unitsAt(point) {
      calls.unitsAt++
      if (options.down) throw new Error('the fake land data is down')
      return land.filter(({ box }) => point.lat >= box.south && point.lat <= box.north && point.lon >= box.west && point.lon <= box.east).map(({ unit }) => unit)
    },
  }
}
