import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ApiFailure, api, isLimitReached, isNoSignal, isSignedOut, onSignedOut } from './api.ts'

const Thing = z.object({ n: z.number() })

function answerWith(response: Response | Error) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)))
}

const failure = async (run: Promise<unknown>): Promise<ApiFailure> => {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ApiFailure)
  return error as ApiFailure
}

describe('api', () => {
  afterEach(() => vi.restoreAllMocks())

  it('reads a good answer with its shape, under /api/v1', async () => {
    const fetched = answerWith(Response.json({ n: 3 }))
    expect(await api(Thing, '/thing')).toEqual({ n: 3 })
    expect(fetched.mock.calls[0]![0]).toBe('/api/v1/thing')
  })

  it('sends a body as JSON, never in the path', async () => {
    const fetched = answerWith(Response.json({ n: 1 }))
    await api(Thing, '/thing', { method: 'POST', body: { text: '1 Example Street, Sampletown' } })
    const [path, init] = fetched.mock.calls[0]!
    expect(path).toBe('/api/v1/thing')
    expect(init?.body).toBe('{"text":"1 Example Street, Sampletown"}')
  })

  it('turns a 403 into the one signed-out state, and tells the shell', async () => {
    const heard = vi.fn()
    const stop = onSignedOut(heard)
    answerWith(new Response(null, { status: 403 }))
    const error = await failure(api(Thing, '/thing'))
    expect(isSignedOut(error)).toBe(true)
    expect(heard).toHaveBeenCalledOnce()
    stop()
  })

  it('turns a redirect to the sign-in page into the same state', async () => {
    answerWith(Object.defineProperty(new Response(null, { status: 200 }), 'type', { value: 'opaqueredirect' }))
    expect(isSignedOut(await failure(api(Thing, '/thing')))).toBe(true)
  })

  it('says no signal when the request never arrives', async () => {
    answerWith(new TypeError('Failed to fetch'))
    expect(isNoSignal(await failure(api(Thing, '/thing')))).toBe(true)
  })

  it("carries the API's own code and message", async () => {
    answerWith(Response.json({ code: 'limit_reached', message: "Today's free limit is used up." }, { status: 429 }))
    const error = await failure(api(Thing, '/thing'))
    expect(error.message).toBe("Today's free limit is used up.")
    expect(isLimitReached(error)).toBe(true)
  })

  it('refuses an answer that is not the shape it expects', async () => {
    answerWith(Response.json({ n: 'three' }))
    expect((await failure(api(Thing, '/thing'))).code).toBe('internal')
  })

  it('cannot reach an outside host from a test', async () => {
    await expect(fetch('https://outside.example/')).rejects.toThrow(/never reach the network/)
  })
})
