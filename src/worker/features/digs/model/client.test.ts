// What the provider would be sent, and how its answers are read. A stand-in for `fetch` answers
// here: nothing reaches the provider.
import { describe, expect, it } from 'vitest'
import { env } from '../../../../../tests/worker/db.ts'
import { SAMPLE_REQUEST } from '../testing.ts'
import { messageBody, providerClient } from './client.ts'

const KEY = 'not-a-real-key'
const keyed = { ...env, MODEL_API_KEY: KEY }

/** An answer as the provider streams it. */
function streamed(content: object[], end: { stop: string; usage?: object }): Response {
  const events: [string, object][] = [
    ['message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
    ...content.flatMap((block, index): [string, object][] => [
      ['content_block_start', { index, content_block: block }],
      ['content_block_stop', { index }],
    ]),
    ['message_delta', { delta: { stop_reason: end.stop }, usage: { output_tokens: 40, ...end.usage } }],
    ['message_stop', {}],
  ]
  return new Response(events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream', 'request-id': 'req_1' },
  })
}

/** A client whose requests end here. */
function clientOver(answer: (signal: AbortSignal | null) => Response | Promise<Response>) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  const client = providerClient(keyed, async (input, init) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) })
    return answer(init?.signal ?? null)
  })!
  return { client, calls }
}

describe('the request', () => {
  it('carries the ceilings, the blocked sites and the effort, and no fallback, location or cache', () => {
    const paused = [[{ type: 'text', text: 'one' }], [{ type: 'text', text: 'two' }]]
    const body = messageBody({ ...SAMPLE_REQUEST, paused })
    expect(body).toEqual({
      model: 'claude-opus-5-6',
      max_tokens: 16_000,
      system: 'Find odd places.',
      messages: [
        { role: 'user', content: 'Inside this box.' },
        { role: 'assistant', content: paused[0] },
        { role: 'assistant', content: paused[1] },
      ],
      tools: [
        { type: 'web_search_20260318', name: 'web_search', max_uses: 6, allowed_callers: ['direct'], blocked_domains: ['blocked.example.com'] },
        { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 6, max_content_tokens: 15_000, allowed_callers: ['direct'], blocked_domains: ['blocked.example.com'] },
      ],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SAMPLE_REQUEST.answer_schema } },
    })
    expect(JSON.stringify(body)).not.toMatch(/fallback|user_location|cache_control/)
  })

  it('leaves out a tool whose ceiling is nothing', () => {
    expect(messageBody({ ...SAMPLE_REQUEST, tools: { ...SAMPLE_REQUEST.tools, max_searches: 0, max_fetches: 0 } }).tools).toEqual([])
  })
})

describe('the answer', () => {
  it('is read from the last text block, with the addresses the tools returned and what was used', async () => {
    const content = [
      { type: 'text', text: 'I will look.' },
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: {}, caller: { type: 'direct' } },
      { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://a.example.com/1', title: 'A', encrypted_content: 'x', page_age: null }] },
      { type: 'web_search_tool_result', tool_use_id: 's2', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
      { type: 'web_fetch_tool_result', tool_use_id: 'f1', content: { type: 'web_fetch_result', url: 'https://b.example.com/2', retrieved_at: null, content: {} } },
      { type: 'web_fetch_tool_result', tool_use_id: 'f2', content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_accessible' } },
      { type: 'text', text: '{"finds":[]}' },
    ]
    const { client, calls } = clientOver(() => streamed(content, { stop: 'end_turn', usage: { input_tokens: 900, cache_read_input_tokens: 5, server_tool_use: { web_search_requests: 3, web_fetch_requests: 1 } } }))
    const answer = await client.send(SAMPLE_REQUEST, { timeout_ms: 5_000 })
    expect(answer).toMatchObject({
      stop: 'end_turn',
      text: '{"finds":[]}',
      read: ['https://a.example.com/1', 'https://b.example.com/2'],
      usage: { input_tokens: 900, output_tokens: 40, cache_read_tokens: 5, cache_write_tokens: 0, web_searches: 3, web_fetches: 1 },
      request_id: 'req_1',
    })
    // The whole turn goes back unchanged when it paused.
    expect(answer.turn).toMatchObject(content)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/messages')
    expect(calls[0]!.headers.get('authorization')).toBe(`Bearer ${KEY}`)
    expect(calls[0]!.body).toEqual({ ...messageBody(SAMPLE_REQUEST), stream: true })
  })

  it.each([
    [401, 'authentication_error', true],
    [429, 'rate_limit_error', true],
    [500, 'api_error', false],
    [529, 'overloaded_error', false],
  ])('a %s is sent once, never again, and says only its code', async (status, type, turned_away) => {
    const { client, calls } = clientOver(() => Response.json({ type: 'error', error: { type, message: `your key ${KEY} and your question` } }, { status, headers: { 'request-id': 'req_2' } }))
    const error = await client.send(SAMPLE_REQUEST, { timeout_ms: 5_000 }).catch((thrown: unknown) => thrown)
    expect(error).toMatchObject({ name: 'ModelCallError', code: type, turned_away, request_id: 'req_2' })
    expect(`${String(error)}${JSON.stringify(error)}`).not.toMatch(/not-a-real-key|question/)
    expect(calls).toHaveLength(1)
  })

  it('does not know what a dropped or a late answer cost', async () => {
    const dropped = clientOver(() => new Response('event: message_start\ndata: {"type":"message_start","message":{"content":[],"usage":{"input_tokens":1,"output_tokens":1}}}\n\n', { headers: { 'content-type': 'text/event-stream' } }))
    await expect(dropped.client.send(SAMPLE_REQUEST, { timeout_ms: 5_000 })).rejects.toMatchObject({ code: 'connection', turned_away: false })
    const late = clientOver((signal) => new Promise<Response>((_, stop) => signal?.addEventListener('abort', () => stop(new Error('aborted')))))
    await expect(late.client.send(SAMPLE_REQUEST, { timeout_ms: 30 })).rejects.toMatchObject({ code: 'timeout', turned_away: false })
    expect([dropped.calls.length, late.calls.length]).toEqual([1, 1])
  })
})

it('has no client while no key is placed', () => {
  expect(providerClient({ ...env, MODEL_API_KEY: undefined })).toBeNull()
  expect(providerClient({ ...env, MODEL_API_KEY: '' })).toBeNull()
})
