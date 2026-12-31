// The client that every test and `pnpm dev` use. It reaches nothing and costs nothing: it gives set
// answers, with their usage and the addresses its tools "read".
import { type ModelAnswer, ModelCallError, type ModelClient, type ModelRequest, type ModelUsage } from './types.ts'

/** One set answer. What is left out is a turn that ended well. */
export interface FakeAnswer {
  stop?: string
  /** The object the model answers with. */
  json?: unknown
  /** The text itself, for an answer that is not the JSON that was asked for. */
  text?: string | null
  read?: string[]
  usage?: Partial<ModelUsage>
  request_id?: string | null
}

export interface FakeModelClient extends ModelClient {
  /** Every request it was sent, in order. */
  sent: ModelRequest[]
}

/** About what ADR 0006, decision 2 expects of one dig. */
export const FAKE_USAGE: ModelUsage = { input_tokens: 150_000, output_tokens: 12_000, cache_read_tokens: 0, cache_write_tokens: 0, web_searches: 6, web_fetches: 4 }

/**
 * Gives the answers in order, one for each request. An error is thrown, and a function is asked. A
 * request past the last answer fails, so a test sees a call it did not expect.
 */
export function fakeModelClient(answers: readonly (FakeAnswer | ModelCallError | ((request: ModelRequest) => FakeAnswer | Promise<FakeAnswer>))[]): FakeModelClient {
  const sent: ModelRequest[] = []
  return {
    sent,
    async send(request): Promise<ModelAnswer> {
      const next = answers[sent.length]
      sent.push(request)
      if (next === undefined) throw new Error('the fake model was called more often than the test said')
      if (next instanceof ModelCallError) throw next
      const answer = typeof next === 'function' ? await next(request) : next
      const text = answer.text !== undefined ? answer.text : JSON.stringify(answer.json ?? { finds: [] })
      return {
        stop: answer.stop ?? 'end_turn',
        text,
        read: answer.read ?? [],
        turn: [{ type: 'text', text: text ?? '' }],
        usage: { ...FAKE_USAGE, ...answer.usage },
        request_id: answer.request_id === undefined ? `req_fake_${sent.length}` : answer.request_id,
      }
    },
  }
}
