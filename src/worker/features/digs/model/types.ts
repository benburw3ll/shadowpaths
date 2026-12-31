// What goes to the model and what comes back, in the app's own words. Only client.ts knows the
// provider's (docs/adr/0006, decision 5).
import type { AiMode } from '../../../../shared/contracts/core.ts'

/** One request. It has no place for another model to fall back to, and none for a location hint. */
export interface ModelRequest {
  model: string
  /** How to call: only `direct` is built. */
  mode: AiMode
  effort: 'low' | 'medium' | 'high'
  max_output_tokens: number
  /** The fixed instructions. */
  instructions: string
  /** What is asked this time. */
  question: string
  /** The JSON schema the answer follows. */
  answer_schema: Record<string, unknown>
  tools: ResearchTools
  /** The paused turns so far, oldest first, each as it came. */
  paused: readonly PausedTurn[]
}

/** The provider's own web search and page reader, with their ceilings for the whole dig. */
export interface ResearchTools {
  max_searches: number
  max_fetches: number
  max_page_tokens: number
  /** Bare domains neither tool may touch. */
  blocked_domains: readonly string[]
}

/** The content of a paused turn. It is sent back unread and unchanged. */
export type PausedTurn = readonly unknown[]

/** What the provider says it will bill. */
export interface ModelUsage {
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  web_searches: number
  web_fetches: number
}

export interface ModelAnswer {
  /** The provider's stop reason, as it is: `end_turn`, `pause_turn`, `max_tokens`, `refusal`... */
  stop: string
  /** The last text block. The tools' own blocks come before it. */
  text: string | null
  /** The address of every page the two tools returned in this answer. */
  read: string[]
  /** The whole turn, to send back if it paused. */
  turn: PausedTurn
  usage: ModelUsage
  request_id: string | null
}

export interface ModelClient {
  /** Sends one request, once. It throws a `ModelCallError` when no whole answer came. */
  send(request: ModelRequest, options: { timeout_ms: number }): Promise<ModelAnswer>
}

/** A request that got no whole answer. It holds codes only, never what the provider wrote. */
export class ModelCallError extends Error {
  /** A short code, such as `authentication_error` or `timeout`. */
  readonly code: string
  readonly request_id: string | null
  /**
   * True when the provider turned the request away before the model ran, so there is nothing to
   * pay. False when it is not known: the ledger then keeps counting what it held.
   */
  readonly turned_away: boolean

  constructor(code: string, options: { turned_away: boolean; request_id?: string | null }) {
    super(`the model call failed: ${code}`)
    this.name = 'ModelCallError'
    this.code = code
    this.request_id = options.request_id ?? null
    this.turned_away = options.turned_away
  }
}
