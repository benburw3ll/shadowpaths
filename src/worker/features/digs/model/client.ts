// The model provider's client: the only file that imports the provider's library, and the only code
// that reads the key (docs/adr/0006, decision 5). A test proves both. Nothing calls `send` but
// `callModel()` in ./index.ts, which writes the request in the ledger first.
//
// Read on 2026-12-31, from the provider's own documentation:
//   - web search: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
//   - web fetch: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool
//   - pauses and ceilings: https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools
//   - errors: https://platform.claude.com/docs/en/api/errors
// The model's id and its prices are settings (src/shared/settings/ai.ts).
import Anthropic from '@anthropic-ai/sdk'
import type { Env } from '../../../env.ts'
import { ModelCallError, type ModelAnswer, type ModelClient, type ModelRequest } from './types.ts'

const SEARCH_TOOL = 'web_search_20260318'
const FETCH_TOOL = 'web_fetch_20260318'

/** Pinned, so nothing in a shell or a settings file can point the key somewhere else. */
const PROVIDER_URL = 'https://api.anthropic.com'

/**
 * Statuses that turn a request away at the door: it was malformed, not allowed, too large or over a
 * limit, and no model ran. A 5xx, a timeout or a lost connection is not one: it may have run.
 */
const TURNED_AWAY = new Set([400, 401, 402, 403, 404, 413, 422, 429])

/** Whether the owner has placed the key. */
export const hasKey = (env: Env): boolean => (env.MODEL_API_KEY ?? '') !== ''

/** The provider's client, or null while no key is placed. `fetcher` is for tests. */
export function providerClient(env: Env, fetcher?: typeof fetch): ModelClient | null {
  if (!hasKey(env)) return null
  const provider = new Anthropic({
    apiKey: env.MODEL_API_KEY,
    authToken: null,
    baseURL: PROVIDER_URL,
    // A retry is a second bill. The owner may press again.
    maxRetries: 0,
    // Its own log lines could hold a request.
    logLevel: 'off',
    ...(fetcher ? { fetch: fetcher } : {}),
  })
  return {
    async send(request, { timeout_ms }) {
      const body = messageBody(request)
      const signal = AbortSignal.timeout(timeout_ms)
      try {
        // It streams so that minutes of thinking are not an idle connection for something to drop.
        const stream = provider.messages.stream(body, { signal, timeout: timeout_ms, maxRetries: 0 })
        const message = await stream.finalMessage()
        return answerOf(message, stream.request_id ?? null)
      } catch (error) {
        throw callError(error, signal.aborted)
      }
    },
  }
}

/** The exact body that is sent. */
export function messageBody(request: ModelRequest): Anthropic.MessageCreateParamsNonStreaming {
  const { max_searches, max_fetches, max_page_tokens } = request.tools
  // Called directly, a tool's uses count across a paused turn's continuations. Left to its default,
  // each continuation would start its count again, and the ceilings would not hold.
  const shared = { allowed_callers: ['direct' as const], blocked_domains: [...request.tools.blocked_domains] }
  const tools: Anthropic.ToolUnion[] = []
  if (max_searches > 0) tools.push({ type: SEARCH_TOOL, name: 'web_search', max_uses: max_searches, ...shared })
  if (max_fetches > 0) tools.push({ type: FETCH_TOOL, name: 'web_fetch', max_uses: max_fetches, max_content_tokens: max_page_tokens, ...shared })
  return {
    model: request.model,
    max_tokens: request.max_output_tokens,
    system: request.instructions,
    messages: [
      { role: 'user', content: request.question },
      ...request.paused.map((turn) => ({ role: 'assistant' as const, content: turn as Anthropic.ContentBlockParam[] })),
    ],
    tools,
    output_config: { effort: request.effort, format: { type: 'json_schema', schema: request.answer_schema } },
  }
}

function answerOf(message: Anthropic.Message, request_id: string | null): ModelAnswer {
  let text: string | null = null
  let searches = 0
  let fetches = 0
  const read = new Set<string>()
  for (const block of message.content) {
    if (block.type === 'text') text = block.text
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      searches++
      for (const result of block.content) read.add(result.url)
    }
    if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') {
      fetches++
      read.add(block.content.url)
    }
  }
  const { usage } = message
  return {
    stop: message.stop_reason ?? 'none',
    text,
    read: [...read],
    turn: message.content,
    usage: {
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cache_read_tokens: usage.cache_read_input_tokens ?? 0,
      cache_write_tokens: usage.cache_creation_input_tokens ?? 0,
      // The larger of what the provider counts and what is in the answer, so none is missed.
      web_searches: Math.max(usage.server_tool_use?.web_search_requests ?? 0, searches),
      web_fetches: Math.max(usage.server_tool_use?.web_fetch_requests ?? 0, fetches),
    },
    request_id,
  }
}

/** What went wrong, in codes. The provider's own words can quote the request, so they stop here. */
function callError(error: unknown, timed_out: boolean): ModelCallError {
  if (timed_out || error instanceof Anthropic.APIConnectionTimeoutError) return new ModelCallError('timeout', { turned_away: false })
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    const code = error.errorCode ?? error.type ?? `status_${error.status}`
    return new ModelCallError(/^[a-z0-9_]{1,60}$/.test(code) ? code : `status_${error.status}`, {
      turned_away: TURNED_AWAY.has(error.status),
      request_id: error.requestID ?? null,
    })
  }
  return new ModelCallError('connection', { turned_away: false })
}
