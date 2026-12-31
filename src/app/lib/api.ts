// The one way the app talks to its API: a typed fetch that reads every answer with zod.
// FROZEN after wave 1.
import type { z } from 'zod'
import { ApiErrorBody, type ErrorCode } from '../../shared/contracts/errors.ts'
import { API_BASE } from '../../shared/features.ts'

/**
 * Why a request did not answer.
 * - `signed_out`: the sign-in has ended (a 403, or a redirect to the sign-in page).
 * - `no_signal`: the request never reached the app.
 * - `error`: the API refused; `code` and `message` are its own.
 */
export type ApiFailureKind = 'signed_out' | 'no_signal' | 'error'

export class ApiFailure extends Error {
  readonly kind: ApiFailureKind
  readonly code: ErrorCode | undefined
  readonly status: number

  constructor(kind: ApiFailureKind, message: string, status = 0, code?: ErrorCode) {
    super(message)
    this.name = 'ApiFailure'
    this.kind = kind
    this.status = status
    this.code = code
  }
}

export const isSignedOut = (error: unknown): boolean => error instanceof ApiFailure && error.kind === 'signed_out'
export const isNoSignal = (error: unknown): boolean => error instanceof ApiFailure && error.kind === 'no_signal'
export const isLimitReached = (error: unknown): boolean => error instanceof ApiFailure && error.code === 'limit_reached'

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Sent as JSON. Anything private (an address, a start point) goes here, never in the path. */
  body?: unknown
  signal?: AbortSignal
}

type SignedOutListener = () => void
const signedOutListeners = new Set<SignedOutListener>()

/** Tells the shell when any request finds the sign-in has ended. Returns the way to stop listening. */
export function onSignedOut(listener: SignedOutListener): () => void {
  signedOutListeners.add(listener)
  return () => signedOutListeners.delete(listener)
}

function signedOut(status: number): ApiFailure {
  for (const listener of signedOutListeners) listener()
  return new ApiFailure('signed_out', 'Your sign-in has ended.', status)
}

/**
 * Calls the API and reads the answer with `schema`.
 *
 * `path` is the part after `/api/v1`, such as `/health` or `/places/<id>`. It throws an
 * `ApiFailure` for anything that is not a success, so a screen handles three cases and no more.
 */
export async function api<T>(schema: z.ZodType<T>, path: string, options: ApiOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      credentials: 'same-origin',
      // The API never redirects. A redirect is the sign-in page asking for the owner again.
      redirect: 'manual',
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiFailure('no_signal', 'No signal. This needs a connection.')
  }

  if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) throw signedOut(response.status)
  if (response.status === 401 || response.status === 403) throw signedOut(response.status)

  if (!response.ok) {
    const parsed = ApiErrorBody.safeParse(await response.json().catch(() => null))
    if (parsed.success) throw new ApiFailure('error', parsed.data.message, response.status, parsed.data.code)
    throw new ApiFailure('error', 'Something went wrong. Try again.', response.status, 'internal')
  }

  const answer = schema.safeParse(await response.json().catch(() => null))
  if (!answer.success) throw new ApiFailure('error', 'The app and its data are out of step. Reload the page.', response.status, 'internal')
  return answer.data
}
