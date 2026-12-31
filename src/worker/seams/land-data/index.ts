// Which land data the check reads. The check lane owns this file and adds the real adapter.
import type { Env } from '../../env.ts'
import { fakeLandData } from './fake.ts'
import type { LandDataSeam } from './types.ts'

export type { LandAccess, LandDataSeam, LandUnit } from './types.ts'

export function landDataSeam(_env: Env): LandDataSeam {
  return fakeLandData()
}
