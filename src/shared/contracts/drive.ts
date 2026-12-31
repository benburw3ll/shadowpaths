// Drive times: the shapes its API takes and answers with, shared by the Worker and the app.
// The stored choices and the types more than one feature uses are in ./core.ts.
import { z } from 'zod'
import { Id } from './core.ts'

const Count = z.number().int().min(0)

/** `GET /api/v1/drive/status?start=<id>`: the parking spots in reach of one start point, by how their drive is known. */
export const DriveStatusAnswer = z.object({
  /** By road, from the service. */
  routed: Count,
  /** From the straight line, shown with "about". The next run asks for these again. */
  estimated: Count,
  /** No drive yet. */
  todo: Count,
  /** False when the app has no key for the drive-time service: every drive is an estimate. */
  service: z.boolean(),
})
export type DriveStatusAnswer = z.infer<typeof DriveStatusAnswer>

/** The body of `POST /api/v1/drive/batch`: works out the next lot, with one call to the service at most. */
export const DriveBatchRequest = z.object({
  start_point_id: Id,
  /** Makes no call. A run sends it once the service has failed, so the rest get their estimates. */
  estimate_only: z.boolean().default(false),
})
export type DriveBatchRequest = z.infer<typeof DriveBatchRequest>

/** `off`: the app has no key for the service. `down`: it did not answer, in this batch or earlier in the run. */
export const DRIVE_SERVICE_STATES = ['up', 'down', 'off'] as const

/** Ask again until `left` or `done` is 0: a spot no road reaches keeps its estimate and is never done. */
export const DriveBatchAnswer = z.object({
  /** Spots that got a better answer than they had. */
  done: Count,
  /** Spots the next batch of this run would take. */
  left: Count,
  service: z.enum(DRIVE_SERVICE_STATES),
})
export type DriveBatchAnswer = z.infer<typeof DriveBatchAnswer>
