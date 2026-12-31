// The open map's fake: it answers from the features it is handed, and calls nothing.
import type { LatLon } from '../../../shared/contracts/core.ts'
import { boxAround } from '../../core/geo.ts'
import type { MapDataSeam, MapFeature, MapShape } from './types.ts'

const pointsOf = (shape: MapShape) => (shape.type === 'point' ? [shape.at] : shape.type === 'line' ? shape.along : shape.outline)

/** By the shape's own box, so a stream that passes by and a park all round both count. */
function comesNear(shape: MapShape, point: LatLon, radius_m: number): boolean {
  const near = boxAround(point, radius_m)
  const points = pointsOf(shape)
  const lats = points.map((at) => at.lat)
  const lons = points.map((at) => at.lon)
  return Math.min(...lats) <= near.north && Math.max(...lats) >= near.south && Math.min(...lons) <= near.east && Math.max(...lons) >= near.west
}

/** The fake, with a count of the queries made to it. `down` makes every one fail. */
export function fakeMapData(features: readonly MapFeature[] = [], options: { down?: boolean } = {}): MapDataSeam & { readonly calls: { around: number } } {
  const calls = { around: 0 }
  return {
    calls,
    async around(points, radius_m) {
      calls.around++
      if (options.down) throw new Error('the fake map is down')
      return features.filter((feature) => points.some((point) => comesNear(feature.shape, point, radius_m)))
    },
  }
}
