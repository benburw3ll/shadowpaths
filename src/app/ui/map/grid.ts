// The plain grid: what a map is drawn on in development, in tests and in screenshots, and what the
// pins stand on when the real map can't be reached. It asks the network for nothing.
import type { StyleSpecification } from 'maplibre-gl'

type Bounds = [west: number, south: number, east: number, north: number]

export const GRID_SOURCE = 'grid'

const EMPTY = { type: 'FeatureCollection' as const, features: [] }

/** The canvas stays clear, so the glass under the map is its paper. */
export const gridStyle: StyleSpecification = {
  version: 8,
  sources: { [GRID_SOURCE]: { type: 'geojson', data: EMPTY } },
  layers: [
    { id: 'minor', type: 'line', source: GRID_SOURCE, filter: ['!', ['get', 'major']], paint: { 'line-color': '#6fa8ff', 'line-width': 1, 'line-opacity': 0.16 } },
    { id: 'major', type: 'line', source: GRID_SOURCE, filter: ['get', 'major'], paint: { 'line-color': '#7db8ff', 'line-width': 1.4, 'line-opacity': 0.42 } },
  ],
}

const STEPS = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001, 0.0005]
const LINE_APART_PX = 34
const MAJOR_EVERY = 5

/** The lines to draw: a screen and a half around what shows, about a thumb's width apart. */
export function gridLines([west, south, east, north]: Bounds, zoom: number) {
  const pxPerDegree = (512 * 2 ** zoom) / 360
  const step = STEPS.findLast((degrees) => degrees * pxPerDegree >= LINE_APART_PX) ?? STEPS[0]!
  const [w, e] = [west - (east - west), east + (east - west)]
  const [s, n] = [Math.max(-85, south - (north - south)), Math.min(85, north + (north - south))]
  const line = (index: number, from: [number, number], to: [number, number]) => ({
    type: 'Feature' as const,
    properties: { major: index % MAJOR_EVERY === 0 },
    geometry: { type: 'LineString' as const, coordinates: [from, to] },
  })
  const indexes = (low: number, high: number) => Array.from({ length: Math.max(0, Math.floor(high / step) - Math.ceil(low / step) + 1) }, (_, i) => Math.ceil(low / step) + i)
  return {
    type: 'FeatureCollection' as const,
    features: [...indexes(w, e).map((i) => line(i, [i * step, s], [i * step, n])), ...indexes(s, n).map((i) => line(i, [w, i * step], [e, i * step]))],
  }
}
