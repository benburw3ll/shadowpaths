// The one shape of every error the API answers with. FROZEN after wave 1.
import { z } from 'zod'

/**
 * Every error code the API uses. A feature picks the nearest one and says the rest in `message`,
 * which is written for the owner to read and never holds a start point, an address or a key.
 */
export const ERROR_CODES = [
  'bad_request', // the request does not pass its check
  'not_found', // no such route, or no such row
  'conflict', // the row changed, or the move is not allowed from this state
  'refused', // a rule says no: an `ai.` setting over the API, a dig past the cap
  'limit_reached', // today's free limit of the host or of an outside service is used up
  'unavailable', // an outside service did not answer
  'internal', // a fault in the app
] as const

export const ErrorCode = z.enum(ERROR_CODES)
export type ErrorCode = z.infer<typeof ErrorCode>

/** The body of every answer that is not a success. A 403 from the owner check has no body at all. */
export const ApiErrorBody = z.object({
  code: ErrorCode,
  message: z.string(),
})
export type ApiErrorBody = z.infer<typeof ApiErrorBody>

/** The HTTP status each code is answered with. */
export const ERROR_STATUS = {
  bad_request: 400,
  not_found: 404,
  conflict: 409,
  refused: 422,
  limit_reached: 429,
  unavailable: 503,
  internal: 500,
} as const satisfies Record<ErrorCode, number>

/** The answer of `GET /api/v1/health`. */
export const Health = z.object({ ok: z.literal(true) })
export type Health = z.infer<typeof Health>
