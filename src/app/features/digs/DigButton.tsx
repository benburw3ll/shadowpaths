// The button that starts a dig, under the picks. The dig's own story fills it in; until then it
// shows nothing, so the ask screen can already place it.
import type { Ask } from '../../../shared/contracts/core.ts'

export interface DigButtonProps {
  /** The ask as it was made, and its id. */
  ask: Ask
  askId: string
}

export function DigButton(_props: DigButtonProps) {
  return null
}
