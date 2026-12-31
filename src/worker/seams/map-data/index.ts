// Which map the check reads. Tests and `pnpm dev` read the invented region's; a deployed Worker asks
// the open map's query service.
import { sampleMap } from '../../../../fixtures/check/index.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'
import { callsForReal } from '../real.ts'
import { fakeMapData } from './fake.ts'
import { overpassMapData } from './overpass.ts'
import type { MapDataSeam } from './types.ts'

export type { MapDataSeam, MapFeature, MapShape } from './types.ts'

export function mapDataSeam(env: Env): MapDataSeam {
  // Written out as well, so a build leaves the invented region behind.
  if (import.meta.env.DEV && !callsForReal(env, 'map')) return fakeMapData(sampleMap())
  return overpassMapData({
    settings: async () => {
      const settings = await loadSettings(env.DB)
      return { url: settings['sources.map_url'], contact: settings['sources.contact'] }
    },
  })
}
