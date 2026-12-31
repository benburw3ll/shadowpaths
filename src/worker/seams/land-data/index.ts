// Which land data the check reads. Tests and `pnpm dev` read the invented region's; a deployed
// Worker asks the protected-areas service.
import { sampleLand } from '../../../../fixtures/check/index.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'
import { callsForReal } from '../real.ts'
import { fakeLandData } from './fake.ts'
import { padusLandData } from './padus.ts'
import type { LandDataSeam } from './types.ts'

export type { LandAccess, LandDataSeam, LandUnit } from './types.ts'

export function landDataSeam(env: Env): LandDataSeam {
  // Written out as well, so a build leaves the invented region behind.
  if (import.meta.env.DEV && !callsForReal(env, 'map')) return fakeLandData(sampleLand())
  return padusLandData({
    settings: async () => {
      const settings = await loadSettings(env.DB)
      return { url: settings['sources.land_url'], contact: settings['sources.contact'] }
    },
  })
}
