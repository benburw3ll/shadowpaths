// Which drive-time service the app talks to: the fake in tests and `pnpm dev`, and openrouteservice
// in a deployed Worker that has its key.
import type { Env } from '../../env.ts'
import { callsForReal } from '../real.ts'
import { fakeDriveTime } from './fake.ts'
import { openRouteService } from './openrouteservice.ts'
import type { DriveTimeSeam } from './types.ts'

export type { Drive, DriveTimeSeam, FootRoute } from './types.ts'

/** The service, or null when there is no key for it: every drive is then a marked estimate. */
export function driveServiceOf(env: Env): DriveTimeSeam | null {
  if (!callsForReal(env, 'drive')) return fakeDriveTime()
  return env.ORS_API_KEY ? openRouteService({ key: env.ORS_API_KEY, db: env.DB }) : null
}

/** The service, or one that never answers when there is no key: both calls throw, as when it is down. */
export function driveTimeSeam(env: Env): DriveTimeSeam {
  const noKey = async () => {
    throw new Error('there is no key for the drive-time service')
  }
  return driveServiceOf(env) ?? { matrix: noKey, footRoute: noKey }
}
