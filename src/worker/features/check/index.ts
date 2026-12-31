// What other features ask of the check. A stub from wave 1 with its final names and types: the
// check lane fills in what is behind them (docs/adr/0004, decision 6).
import { type AssessPoint, type Assessment, type CheckResult, LACKS } from '../../../shared/contracts/core.ts'
import { lacksOf, loadPlace } from '../../core/places.ts'
import type { Env } from '../../env.ts'

/**
 * What the check would find for points that need not be places yet, in the same order, and what
 * each lacks. It writes nothing. For all the points together it makes at most two map queries, and
 * for each one land query and two walking checks (docs/adr/0006, decision 9).
 *
 * The stub looks at nothing, so every point is "not checked" and lacks everything.
 */
export async function assessPlaces(_env: Env, points: readonly AssessPoint[]): Promise<Assessment[]> {
  return points.map((point) => ({
    ref: point.ref,
    checked: false,
    resolves: false,
    state_key: null,
    spots: [],
    access: null,
    dogs: null,
    dogs_note: null,
    land_kind: null,
    walk_m: null,
    isolated_guess: 'unknown',
    standout: false,
    lacks: [...LACKS],
  }))
}

/**
 * Checks one place, writes each fact with its evidence, and answers its state and what it still
 * lacks. Null when there is no such place.
 *
 * The stub writes nothing and answers with the place as it stands.
 */
export async function checkOnePlace(env: Env, placeId: string): Promise<CheckResult | null> {
  const draft = await loadPlace(env.DB, placeId)
  if (draft === null) return null
  return { place_id: placeId, state: draft.place.state, retired_reason: draft.place.retired_reason, lacks: lacksOf(draft), checked: false }
}
