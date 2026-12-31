// Which map the check reads. The check lane owns this file and adds the real adapter.
import type { Env } from '../../env.ts'
import { fakeMapData } from './fake.ts'
import type { MapDataSeam } from './types.ts'

export type { MapDataSeam, MapFeature, MapShape } from './types.ts'

export function mapDataSeam(_env: Env): MapDataSeam {
  return fakeMapData()
}
