// What the ask wants from taste. A stub from wave 1 with its final names and types: the taste lane
// fills in what is behind them. Until then taste is neutral: every score is 0 and no place has a
// reason, so an ask's order is its own.
import type { PlaceFacts, TasteScore, TasteVerdict } from '../../../shared/contracts/core.ts'
import type { Env } from '../../env.ts'

/** What was learned about one signal, such as `tag:ruins`, with the counts behind it. */
export interface TasteSignal {
  /** The learned value, before a correction. */
  value: number
  walks: number
  loved: number
  /** The owner's correction, when there is one. */
  verdict: TasteVerdict | null
}

/** Taste, worked out from the cards each time it is read. The keys are the signals' keys. */
export interface Taste {
  signals: ReadonlyMap<string, TasteSignal>
}

/** Reads the cards and the corrections, in one grouped query. A card's note is never read. */
export async function loadTaste(_env: Env): Promise<Taste> {
  return { signals: new Map() }
}

/** How well a place fits, and up to two reasons for it. No reason is given with nothing behind it. */
export function scorePlace(_taste: Taste, _facts: PlaceFacts): TasteScore {
  return { score: 0, reasons: [] }
}
