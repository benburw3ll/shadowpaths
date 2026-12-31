// Asking the model and reading what it says (docs/adr/0006, decision 3). The stop reason is read
// first. A paused turn goes back as it came, a few times at most, and nothing is ever sent twice.
import type { DigFailure, DigRefusal } from '../../../shared/contracts/digs.ts'
import type { Env } from '../../env.ts'
import { type CallOptions, type ModelRequest, callModel } from './model/index.ts'

export interface ResearchOptions extends Pick<CallOptions, 'client'> {
  /** How often a paused turn is sent back. */
  max_continues: number
  /** The moment the dig must be over, in milliseconds. Nothing is sent after it. */
  deadline: number
  /** How much longer to wait for an answer that is under way, only so that its real cost is known. */
  patience_ms?: number
  now?: () => Date
}

/** What the model's turn came to. */
export type Research = Counted & ({ ok: true; text: string; read: string[] } | { ok: false; reason: DigFailure | DigRefusal })

interface Counted {
  searches: number
  fetches: number
}

/** Stop reasons that end a dig. Any other but `end_turn` and `pause_turn` is one we do not know. */
const ENDINGS: Readonly<Record<string, DigFailure>> = { max_tokens: 'max-tokens', model_context_window_exceeded: 'max-tokens', refusal: 'refusal', schema_enforcement_failed: 'schema' }

/** Sends the request, and a paused turn again, until the model is done. */
export async function research(env: Env, digId: string, request: ModelRequest, options: ResearchOptions): Promise<Research> {
  const now = options.now ?? (() => new Date())
  const counted: Counted = { searches: 0, fetches: 0 }
  const read = new Set<string>()
  let paused: ModelRequest['paused'] = []
  for (let continues = 0; ; continues++) {
    const left_ms = options.deadline - now().getTime()
    if (left_ms <= 0) return { ok: false, reason: 'timeout', ...counted }
    const result = await callModel(env, digId, { ...request, paused }, { client: options.client, now, timeout_ms: left_ms + (options.patience_ms ?? 0) })
    if (!result.ok) return { ok: false, reason: !result.sent ? result.reason : result.code === 'timeout' ? 'timeout' : 'model-error', ...counted }

    const { answer } = result
    counted.searches += answer.usage.web_searches
    counted.fetches += answer.usage.web_fetches
    for (const url of answer.read) read.add(url)
    if (now().getTime() > options.deadline) return { ok: false, reason: 'timeout', ...counted }
    if (answer.stop === 'end_turn') {
      return answer.text === null ? { ok: false, reason: 'bad-answer', ...counted } : { ok: true, text: answer.text, read: [...read], ...counted }
    }
    if (answer.stop !== 'pause_turn') return { ok: false, reason: ENDINGS[answer.stop] ?? 'bad-answer', ...counted }
    if (continues >= options.max_continues) return { ok: false, reason: 'paused', ...counted }
    paused = [...paused, answer.turn]
  }
}

/** The finds in the model's text, each still unchecked. Null when the text is not the object asked for. */
export function findsIn(text: string): unknown[] | null {
  try {
    const answer: unknown = JSON.parse(text)
    const finds = typeof answer === 'object' && answer !== null && 'finds' in answer ? answer.finds : null
    return Array.isArray(finds) ? finds : null
  } catch {
    return null
  }
}

/** An address as it is compared: the scheme, a fragment and a last slash say nothing about which page it is. */
function pageKey(url: string): string | null {
  try {
    const { host, pathname, search } = new URL(url)
    return `${host}${pathname.replace(/\/+$/, '')}${search}`
  } catch {
    return null
  }
}

/** Whether a page is one the tools returned in this dig. */
export function pagesRead(read: readonly string[]): (url: string | null) => url is string {
  const keys = new Set(read.map(pageKey))
  keys.delete(null)
  return (url): url is string => url !== null && keys.has(pageKey(url))
}
