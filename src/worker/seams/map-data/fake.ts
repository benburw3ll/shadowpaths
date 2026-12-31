// The open map's fake: it answers from the features it is handed, and calls nothing.
import { distanceM } from '../../core/geo.ts'
import type { MapDataSeam, MapFeature, MapShape } from './types.ts'

const pointsOf = (shape: MapShape) => (shape.type === 'point' ? [shape.at] : shape.type === 'line' ? shape.along : shape.outline)

/** The fake, with a count of the queries made to it. `down` makes every one fail. */
export function fakeMapData(features: readonly MapFeature[] = [], options: { down?: boolean } = {}): MapDataSeam & { readonly calls: { around: number } } {
  const calls = { around: 0 }
  return {
    calls,
    async around(points, radius_m) {
      calls.around++
      if (options.down) throw new Error('the fake map is down')
      // By the shape's own points, which is close enough for shapes as small as a fixture's.
      return features.filter((feature) => pointsOf(feature.shape).some((at) => points.some((point) => distanceM(point, at) <= radius_m)))
    },
  }
}
