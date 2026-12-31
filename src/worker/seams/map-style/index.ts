// Which map the app draws on.
import type { Env } from '../../env.ts'
import { callsForReal } from '../real.ts'
import { fakeMapStyle } from './fake.ts'
import { settingMapStyle } from './openfreemap.ts'
import type { MapStyleSeam } from './types.ts'

export type { MapStyleSeam } from './types.ts'

export function mapStyleSeam(env: Env): MapStyleSeam {
  return callsForReal(env, 'map') ? settingMapStyle(env.DB) : fakeMapStyle()
}
