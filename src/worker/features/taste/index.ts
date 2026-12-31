// Taste: what the cards say the owner likes, and how well a place fits it (docs/adr/0008). It is
// arithmetic over the cards, worked out each time it is read: no model, and nothing stored but the
// owner's corrections. It changes the order of places that passed the pick rule and never adds one.
//
// The ask calls `loadTaste()` once and `scorePlace()` for each place it ranks.
import { type PlaceFacts, type Rating, type TasteScore, type TasteVerdict, isolatedAnswer } from '../../../shared/contracts/core.ts'
import type { NamedTasteReason } from '../../../shared/contracts/taste.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { tasteSettings } from '../../../shared/settings/taste.ts'
import type { PlaceRow } from '../../core/places.ts'
import { SHOWN_SPOT_ID_SQL } from '../../core/pickable.ts'
import type { Env } from '../../env.ts'
import { loadSettings } from '../../lib/settings.ts'

/** What was learned about one signal, such as `tag:ruins`, with the counts behind it. */
export interface TasteSignal {
  /** The learned value, before a correction. */
  value: number
  walks: number
  loved: number
  /** The owner's correction, when there is one. */
  verdict: TasteVerdict | null
  /** The place of the latest loved walk behind it, so that a reason can name a real one. */
  example?: { place_id: string; name: string }
}

/** Taste, worked out from the cards each time it is read. The keys are the signals' keys. */
export interface Taste {
  signals: ReadonlyMap<string, TasteSignal>
  /** The settings it was worked out with. Without them the defaults stand. */
  rules?: TasteRules
}

export interface TasteRules {
  short_walk_m: number
  long_walk_m: number
  correction: number
  lean: number
  strong_lean: number
}

const DEFAULTS: TasteRules = {
  short_walk_m: tasteSettings['taste.short_walk_m'].default,
  long_walk_m: tasteSettings['taste.long_walk_m'].default,
  correction: tasteSettings['taste.correction'].default,
  lean: tasteSettings['taste.lean'].default,
  strong_lean: tasteSettings['taste.strong_lean'].default,
}

// ---------------------------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------------------------

/** Everything a place is, as signal keys. The cards vote on these and a place is scored by them. */
function signalsOf(facts: Omit<PlaceFacts, 'place_id'>, rules: TasteRules): string[] {
  const { tags, land_kind, walk_m, isolated, parking_kind } = facts
  return [
    ...tags.map((slug) => `tag:${slug}`),
    ...(isolated === 'unknown' ? [] : [`isolated:${isolated}`]),
    ...(walk_m === null ? [] : [walk_m < rules.short_walk_m ? 'walk:short' : walk_m > rules.long_walk_m ? 'walk:long' : 'walk:medium']),
    ...(land_kind === null ? [] : [`land:${land_kind}`]),
    ...(parking_kind === null ? [] : [`parking:${parking_kind}`]),
  ]
}

// ---------------------------------------------------------------------------------------------
// What the cards say
// ---------------------------------------------------------------------------------------------

/** A card with what its place is. The query names each column it reads, and a note is not one. */
interface CardOnPlace extends Pick<PlaceRow, 'land_kind' | 'walk_m' | 'isolated_guess' | 'isolated_cards'>, Pick<PlaceFacts, 'place_id' | 'parking_kind'> {
  name: string
  rating: Rating
  would_come_back: 0 | 1 | null
  /** The slugs with commas between. */
  tags: string | null
}

/** One row for each card, its place's tags gathered into it, the latest walk first. */
export const CARDS_SQL = `
  SELECT c.rating, c.would_come_back, p.id AS place_id, p.name, p.land_kind, p.walk_m, p.isolated_guess, p.isolated_cards,
         (SELECT s.kind FROM parking_spots s WHERE s.id = coalesce(w.parking_spot_id, ${SHOWN_SPOT_ID_SQL})) AS parking_kind,
         group_concat(pt.tag_slug) AS tags
    FROM cards c JOIN walks w ON w.id = c.walk_id JOIN places p ON p.id = w.place_id LEFT JOIN place_tags pt ON pt.place_id = p.id
   GROUP BY c.walk_id
   ORDER BY w.walked_on IS NULL, w.walked_on DESC, w.id DESC`

/** Reads the cards and the corrections, in one grouped query. A card's note is never read. */
export async function loadTaste(env: Env): Promise<Taste> {
  const [settings, cards, corrections] = await Promise.all([
    loadSettings(env.DB),
    env.DB.prepare(CARDS_SQL).all<CardOnPlace>(),
    env.DB.prepare('SELECT key, verdict FROM taste_corrections').all<{ key: string; verdict: TasteVerdict }>(),
  ])
  const rules: TasteRules = {
    short_walk_m: settings['taste.short_walk_m'],
    long_walk_m: settings['taste.long_walk_m'],
    correction: settings['taste.correction'],
    lean: settings['taste.lean'],
    strong_lean: settings['taste.strong_lean'],
  }
  const signals = new Map<string, TasteSignal>()
  // `value` holds the sum of the votes until every card has voted.
  for (const card of cards.results) {
    const vote = voteOf(card, settings)
    for (const key of signalsOf({ ...card, tags: card.tags?.split(',') ?? [], isolated: isolatedAnswer(card) }, rules)) {
      const so_far = signals.get(key) ?? { value: 0, walks: 0, loved: 0, verdict: null }
      const loved = card.rating === 'loved'
      signals.set(key, {
        ...so_far,
        value: so_far.value + vote,
        walks: so_far.walks + 1,
        loved: so_far.loved + (loved ? 1 : 0),
        ...(loved && !so_far.example ? { example: { place_id: card.place_id, name: card.name } } : {}),
      })
    }
  }
  for (const [key, signal] of signals) signals.set(key, { ...signal, value: signal.value / (signal.walks + settings['taste.shrink']) })
  for (const { key, verdict } of corrections.results) signals.set(key, { ...(signals.get(key) ?? { value: 0, walks: 0, loved: 0 }), verdict })
  return { signals, rules }
}

/** What one card says of everything its place is. Would come back speaks only when it was answered. */
function voteOf(card: CardOnPlace, settings: Settings): number {
  const rating = { loved: settings['taste.vote_loved'], fine: settings['taste.vote_fine'], 'never-again': settings['taste.vote_never_again'] }[card.rating]
  if (card.would_come_back === null) return rating
  return rating + (card.would_come_back === 1 ? settings['taste.vote_come_back_yes'] : settings['taste.vote_come_back_no'])
}

// ---------------------------------------------------------------------------------------------
// Scoring a place
// ---------------------------------------------------------------------------------------------

/** What a signal counts for: the correction when there is one, else what was learned. */
export function valueInForce(signal: TasteSignal, rules: TasteRules = DEFAULTS): number {
  if (signal.verdict === 'neutral') return 0
  if (signal.verdict !== null) return signal.verdict === 'more' ? rules.correction : -rules.correction
  return signal.value
}

/**
 * How well a place fits, and up to two reasons for it. No reason is given with nothing behind it.
 *
 * The score is the mean over everything the place is. A signal no card has spoken of counts as 0,
 * and one the owner said to ignore is left out.
 */
export function scorePlace(taste: Taste, facts: PlaceFacts): TasteScore {
  const { signals, rules = DEFAULTS } = taste
  const has = signalsOf(facts, rules).flatMap((key) => {
    const signal = signals.get(key)
    return signal?.verdict === 'neutral' ? [] : [{ key, signal, value: signal ? valueInForce(signal, rules) : 0 }]
  })
  if (has.length === 0) return { score: 0, reasons: [] }
  const score = has.reduce((sum, { value }) => sum + value, 0) / has.length
  const reasons = has
    .filter(({ value }) => value >= rules.lean)
    .sort((a, b) => b.value - a.value)
    .flatMap(({ key, signal }) => (signal ? (reasonFor(key, signal, facts.place_id) ?? []) : []))
  return { score, reasons: reasons.slice(0, 2) }
}

/** The reason a signal gives this place, or null when nothing but the place itself is behind it. */
function reasonFor(key: string, signal: TasteSignal, placeId: string): NamedTasteReason | null {
  const { walks, loved, verdict, example } = signal
  if (verdict !== null) return { key, from: 'correction', walks, loved, verdict }
  const itself = example?.place_id === placeId
  if (loved === 0 || (loved === 1 && itself)) return null
  return { key, from: 'learned', walks, loved, ...(example && !itself ? { example: example.name } : {}) }
}
