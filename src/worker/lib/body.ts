// Reading a request's body at the edge of the API. FROZEN after wave 1.
import type { Context } from 'hono'
import type { z } from 'zod'
import { badRequest } from './errors.ts'

/**
 * The body, checked against its shape. A body that does not pass is a `bad_request` that names the
 * fields at fault and never repeats what was sent: a value can be an address or a note.
 */
export async function readBody<S extends z.ZodType>(c: Context, shape: S): Promise<z.infer<S>> {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    throw badRequest('That request could not be read.')
  }
  const parsed = shape.safeParse(body)
  if (parsed.success) return parsed.data
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.filter((part) => typeof part === 'string').join('.')).filter(Boolean))]
  throw badRequest(fields.length > 0 ? `Check these and try again: ${fields.join(', ')}.` : 'That request is not in the right shape.')
}
