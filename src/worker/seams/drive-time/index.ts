// Which drive-time service the app talks to. The drive-time lane owns this file: it adds the real
// adapter and gives it when the key is there, and marked estimates when it is not.
import type { Env } from '../../env.ts'
import { fakeDriveTime } from './fake.ts'
import type { DriveTimeSeam } from './types.ts'

export type { Drive, DriveTimeSeam, FootRoute } from './types.ts'

export function driveTimeSeam(_env: Env): DriveTimeSeam {
  return fakeDriveTime()
}
