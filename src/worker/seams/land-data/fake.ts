// The land data's fake: it answers from the units it is handed, and calls nothing.
import type { LatLon } from '../../../shared/contracts/core.ts'
import type { Box } from '../../core/geo.ts'
import type { LandDataSeam, LandUnit } from './types.ts'

/** A unit of invented land, as a plain box. */
export interface FakeLand {
  unit: LandUnit
  box: Box
}

/** The fake, with a count of the queries made to it. `down` makes every one fail. */
export function fakeLandData(land: readonly FakeLand[] = [], options: { down?: boolean } = {}): LandDataSeam & { readonly calls: { unitsAt: number; unitsAlong: number } } {
  const calls = { unitsAt: 0, unitsAlong: 0 }
  const holds = ({ box }: FakeLand, { lat, lon }: LatLon) => lat >= box.south && lat <= box.north && lon >= box.west && lon <= box.east
  return {
    calls,
    async unitsAt(point) {
      calls.unitsAt++
      if (options.down) throw new Error('the fake land data is down')
      return land.filter((piece) => holds(piece, point)).map(({ unit }) => unit)
    },
    async unitsAlong(from, to) {
      calls.unitsAlong++
      if (options.down) throw new Error('the fake land data is down')
      // A box that holds both ends of a line holds all of it.
      return land.filter((piece) => holds(piece, from) && holds(piece, to)).map(({ unit }) => unit)
    },
  }
}
