// Taste: what the cards say the owner likes, and how well a place fits it (docs/adr/0008). It is
// arithmetic over the cards, worked out each time it is read: no model, and nothing stored but the
// owner's corrections. It changes the order of places that passed the pick rule and never adds one.
//
// The ask calls `loadTaste()` once and `scorePlace()` for each place it ranks.
import { type PlaceFacts, type Rating, type TasteReason, type TasteScore, type TasteVerdict, isolatedAnswer } from '../../../shared/contracts/core.ts'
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

/** A signal's key is its group and its name in it, such as `tag:ruins`. */
type SignalGroup = 'tag' | 'isolated' | 'walk' | 'land' | 'parking'

/** Names everything a place is, one signal at a time. The cards vote on these and a place is scored by them. */
function eachSignal(facts: Omit<PlaceFacts, 'place_id'>, rules: TasteRules, say: (group: SignalGroup, name: string) => void): void {
  const { tags, land_kind, walk_m, isolated, parking_kind } = facts
  for (const slug of tags) say('tag', slug)
  if (isolated !== 'unknown') say('isolated', isolated)
  if (walk_m !== null) say('walk', walk_m < rules.short_walk_m ? 'short' : walk_m > rules.long_walk_m ? 'long' : 'medium')
  if (land_kind !== null) say('land', land_kind)
  if (parking_kind !== null) say('parking', parking_kind)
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
    eachSignal({ ...card, tags: card.tags?.split(',') ?? [], isolated: isolatedAnswer(card) }, rules, (group, name) => {
      const key = `${group}:${name}`
      const so_far = signals.get(key) ?? { value: 0, walks: 0, loved: 0, verdict: null }
      const loved = card.rating === 'loved'
      signals.set(key, {
        ...so_far,
        value: so_far.value + vote,
        walks: so_far.walks + 1,
        loved: so_far.loved + (loved ? 1 : 0),
        ...(loved && !so_far.example ? { example: { place_id: card.place_id, name: card.name } } : {}),
      })
    })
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

/** A signal with what it counts for now. */
interface Weight {
  key: string
  signal: TasteSignal
  value: number
}
type Weights = Record<SignalGroup, Map<string, Weight>>

const weighed = new WeakMap<Taste, Weights>()

/**
 * The signals by group and name, worked out once for each taste. An ask scores every place in reach
 * within the free plan's 10 ms, and building every key anew was most of what that took.
 */
function weightsOf(taste: Taste): Weights {
  const known = weighed.get(taste)
  if (known) return known
  const weights: Weights = { tag: new Map(), isolated: new Map(), walk: new Map(), land: new Map(), parking: new Map() }
  for (const [key, signal] of taste.signals) {
    const colon = key.indexOf(':')
    // A key of no group is a signal no place has.
    const group: Map<string, Weight> | undefined = weights[key.slice(0, colon) as SignalGroup]
    group?.set(key.slice(colon + 1), { key, signal, value: valueInForce(signal, taste.rules) })
  }
  weighed.set(taste, weights)
  return weights
}

/**
 * How well a place fits, and up to two reasons for it. No reason is given with nothing behind it.
 *
 * The score is the mean over everything the place is. A signal no card has spoken of counts as 0,
 * and one the owner said to ignore is left out.
 */
export function scorePlace(taste: Taste, facts: PlaceFacts): TasteScore {
  const { rules = DEFAULTS } = taste
  const weights = weightsOf(taste)
  let sum = 0
  let counted = 0
  // The two strongest signals that can be a reason. Of two as strong, the one named first stays first.
  let first: Weight | undefined
  let second: Weight | undefined
  eachSignal(facts, rules, (group, name) => {
    const weight = weights[group].get(name)
    if (weight?.signal.verdict === 'neutral') return
    counted += 1
    if (!weight) return
    sum += weight.value
    if (weight.value < rules.lean || !isReason(weight.signal, facts.place_id)) return
    if (!first || weight.value > first.value) {
      second = first
      first = weight
    } else if (!second || weight.value > second.value) second = weight
  })
  const reasons: TasteReason[] = []
  if (first) reasons.push(reasonFor(first, facts.place_id))
  if (second) reasons.push(reasonFor(second, facts.place_id))
  return { score: counted === 0 ? 0 : sum / counted, reasons }
}

/** Whether there is a correction behind a signal, or a loved walk that was not at this very place. */
function isReason({ verdict, loved, example }: TasteSignal, placeId: string): boolean {
  return verdict !== null || loved > 1 || (loved === 1 && example?.place_id !== placeId)
}

function reasonFor({ key, signal }: Weight, placeId: string): TasteReason {
  const { walks, loved, verdict, example } = signal
  if (verdict !== null) return { key, from: 'correction', walks, loved, verdict }
  return { key, from: 'learned', walks, loved, ...(example && example.place_id !== placeId ? { example: example.name } : {}) }
}
