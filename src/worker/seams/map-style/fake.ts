// The map style's fake, for tests, screenshots and `pnpm dev`: a plain grid, drawn with no network.
import type { MapStyleSeam } from './types.ts'

export function fakeMapStyle(): MapStyleSeam {
  return {
    style: async () => ({
      style_url: null,
      credit: [],
      // The invented region.
      opens_on: [-40, 30, -39, 31],
    }),
  }
}
