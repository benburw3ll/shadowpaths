// Drive times: the API for working out and storing the drive from a start point to each parking spot.
// Mounted at /api/v1/drive by ../index.ts. A start point is named by its id, never by where it is.
import { Hono } from 'hono'
import { Id } from '../../../shared/contracts/core.ts'
import { DriveBatchRequest, type DriveStatusAnswer } from '../../../shared/contracts/drive.ts'
import type { AppEnv } from '../../env.ts'
import { readBody } from '../../lib/body.ts'
import { badRequest } from '../../lib/errors.ts'
import { logLine } from '../../lib/log.ts'
import { loadSettings } from '../../lib/settings.ts'
import { driveServiceOf } from '../../seams/drive-time/index.ts'
import { driveStatus, runDriveBatch } from './batch.ts'

export const routes = new Hono<AppEnv>()

/** How many spots in reach have a drive by road, an estimate, or neither. */
routes.get('/status', async (c) => {
  const start = Id.safeParse(c.req.query('start'))
  if (!start.success) throw badRequest('Say which start point: ?start= and its id.')
  const counts = await driveStatus(c.env.DB, start.data, await loadSettings(c.env.DB))
  return c.json({ ...counts, service: driveServiceOf(c.env) !== null } satisfies DriveStatusAnswer)
})

/** Works out one batch and says how many are left. The screen asks again until none are. */
routes.post('/batch', async (c) => {
  const request = await readBody(c, DriveBatchRequest)
  const began = Date.now()
  const answer = await runDriveBatch(c.env.DB, request, await loadSettings(c.env.DB), driveServiceOf(c.env))
  logLine('drive_batch', { ...answer, ms: Date.now() - began })
  return c.json(answer)
})
