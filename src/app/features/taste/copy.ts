// Taste: every word its screens show. There is one language, and the words more than one
// feature shows (badges, states) are in src/app/ui/copy.ts.
import type { TasteReason } from '../../../shared/contracts/core.ts'

export const copy = {} as const

/** A reason as one line, for a pick's card. Taste's own story fills it in; until then it is empty. */
export function reasonLine(_reason: TasteReason): string {
  return ''
}
