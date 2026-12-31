// One way to refuse: throw an `ApiError`, and the chain answers with the one JSON shape.
// FROZEN after wave 1.
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { type ApiErrorBody, ERROR_STATUS, type ErrorCode } from '../../shared/contracts/errors.ts'
import { logLine } from './log.ts'

/**
 * An error the API answers with. `message` is shown to the owner: write it for them, and never put
 * a start point, an address, a key or another service's raw answer in it.
 */
export class ApiError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

export const badRequest = (message: string) => new ApiError('bad_request', message)
export const notFound = (message = 'There is nothing here.') => new ApiError('not_found', message)
export const conflict = (message: string) => new ApiError('conflict', message)
export const refused = (message: string) => new ApiError('refused', message)
export const limitReached = (message = "Today's free limit is used up. It starts again tomorrow.") => new ApiError('limit_reached', message)
export const unavailable = (message: string) => new ApiError('unavailable', message)

/** The body and status for a code and a message. */
export function errorResponse(code: ErrorCode, message: string): Response {
  const body: ApiErrorBody = { code, message }
  return Response.json(body, { status: ERROR_STATUS[code] })
}

/** D1 says this when the free plan's limit for the day is used up. */
function isDailyLimit(error: unknown): boolean {
  const text = error instanceof Error ? error.message : ''
  return /daily (?:read|write|row)?\s?limit|exceeded.*(?:free|daily)|D1_RATE_LIMIT|too many requests/i.test(text)
}

/**
 * The chain's last word on anything thrown. A fault the app did not expect is logged by its kind
 * alone (an error's text can hold what the owner typed) and answered as `internal`.
 */
export function handleError(error: unknown, c: Context): Response {
  if (error instanceof ApiError) return errorResponse(error.code, error.message)
  if (error instanceof HTTPException) {
    if (error.status === 400) return errorResponse('bad_request', 'That request could not be read.')
    if (error.status === 404) return errorResponse('not_found', 'There is nothing here.')
    return error.getResponse()
  }
  if (isDailyLimit(error)) return errorResponse('limit_reached', "Today's free limit is used up. It starts again tomorrow.")
  logLine('request_failed', {
    kind: error instanceof Error ? error.name.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) : 'unknown',
    method: c.req.method.toLowerCase(),
  })
  return errorResponse('internal', 'Something went wrong on our side. Try again.')
}
