// Which of the places that fit are shown, as what, and in which order (docs/adr/0007, decision 4).
// Pure: it reads no database and calls nothing.
import type { Ask, AskPickRole, TasteReason } from '../../../shared/contracts/core.ts'
import type { Settings } from '../../../shared/settings/index.ts'
import { type Taste, scorePlace } from '../taste/index.ts'
import { type Fit, wantMetres } from './find.ts'

export interface Chosen {
  fit: Fit
  role: AskPickRole
  /** Its place among those of its role, from 1. */
  rank: number
  reasons: TasteReason[]
  /** For a wildcard: its tag the owner has walked least. */
  unusual: { tag: string; walks: number } | null
}

interface Scored extends Omit<Chosen, 'role' | 'rank'> {
  score: number
  /** It has one of the ask's tags, or the ask names none. */
  asked_for: boolean
  /** The walks behind its most walked tag: how usual it is. */
  usual: number
}

/** Compares by each measure in turn: the first that differs decides. Less comes first. */
const by =
  (...measures: ((one: Scored) => number | string)[]) =>
  (a: Scored, b: Scored) => {
    for (const measure of measures) {
      const [x, y] = [measure(a), measure(b)]
      if (x !== y) return x < y ? -1 : 1
    }
    return 0
  }

export function choose(fits: readonly Fit[], ask: Ask, settings: Settings, taste: Taste, walks: ReadonlyMap<string, number>): Chosen[] {
  const want = wantMetres(ask, settings)
  const walksOf = (tag: string) => walks.get(tag) ?? 0

  const score = (fit: Fit): Scored => {
    const liked = scorePlace(taste, { place_id: fit.place_id, tags: fit.tags, land_kind: fit.land_kind, walk_m: fit.walk_m, isolated: fit.isolated, parking_kind: fit.parking_kind })
    const preferred = Math.abs(fit.drive_min - ask.drive_min) <= settings['ask.flex_prefer_min']
    const walk = fit.walk_m ?? 0
    // 1 for just the length asked for, and less the further it is from it, whether short or long.
    const close = Math.min(walk, want) / Math.max(walk, want)
    const rarest = [...fit.tags].sort((a, b) => walksOf(a) - walksOf(b))[0]
    return {
      fit,
      reasons: liked.reasons,
      score: settings['ask.rank_taste'] * liked.score + settings['ask.rank_drive'] * Number(preferred) + settings['ask.rank_walk'] * close,
      asked_for: ask.tags.length === 0 || ask.tags.some((tag) => fit.tags.includes(tag)),
      // A place with no tags can not say what is unusual about it, so it comes last.
      usual: fit.tags.length === 0 ? Infinity : Math.max(...fit.tags.map(walksOf)),
      unusual: rarest === undefined ? null : { tag: rarest, walks: walksOf(rarest) },
    }
  }

  // With isolated on, a place that is not known to be quiet comes after every one that is.
  const unsure = (one: Scored) => (ask.isolated && one.fit.isolated === 'unknown' ? 1 : 0)
  const best = (one: Scored) => -one.score
  // Two places with the same score keep one order, whatever the database answered first.
  const last = (one: Scored) => one.fit.place_id

  const scored = fits.map(score)
  const pickable = scored.filter((one) => !one.fit.extra)
  const fresh = pickable.filter((one) => !one.fit.walked).sort(by(unsure, best, last))
  const picks = fresh.filter((one) => one.asked_for).slice(0, settings['ask.picks'])
  // Of two as unusual, the one outside the ask's tags is the wilder.
  const wildcards = fresh
    .filter((one) => !picks.includes(one) && one.unusual !== null)
    .sort(by((one) => one.usual, (one) => Number(one.asked_for), unsure, best, last))
    .slice(0, settings['ask.wildcards'])
  const been = pickable
    .filter((one) => one.fit.walked && one.asked_for)
    .sort(by(unsure, best, last))
    .slice(0, settings['ask.already_been_max'])
  // An extra is there to be looked at: its walk and its tags keep nothing out, but a tag asked for comes first.
  const extras = scored
    .filter((one) => one.fit.extra && !one.fit.walked)
    .sort(by((one) => Number(!one.asked_for), best, last))
    .slice(0, settings['ask.extras_max'])

  const as = (role: AskPickRole, chosen: Scored[]): Chosen[] =>
    chosen.map(({ fit, reasons, unusual }, i) => ({ fit, role, rank: i + 1, reasons, unusual: role === 'wildcard' ? unusual : null }))
  return [...as('pick', picks), ...as('wildcard', wildcards), ...as('already-been', been), ...as('extra', extras)]
}
