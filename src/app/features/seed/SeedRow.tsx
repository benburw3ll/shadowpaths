// One place already known: a large tick for "walked", the rating, and what puts it on the map.
import { clsx } from 'clsx'
import { Check, Heart, HeartCrack, type LucideIcon, MapPinPlus, MapPinned, ThumbsUp } from 'lucide-react'
import type { Rating } from '../../../shared/contracts/core.ts'
import { type SeedPlace, isWalked } from '../../../shared/contracts/seed.ts'
import { Button } from '../../ui/Button.tsx'
import { Card } from '../../ui/Card.tsx'
import { copy } from './copy.ts'

export const RATINGS: readonly { value: Rating; icon: LucideIcon }[] = [
  { value: 'loved', icon: Heart },
  { value: 'fine', icon: ThumbsUp },
  { value: 'never-again', icon: HeartCrack },
]

function whereItIs({ name, place, logged }: SeedPlace): string {
  const on = place.state === 'retired' ? (place.retired_reason === 'never-again' ? copy.out : copy.retired) : !place.located ? copy.notOnMap : place.name === name ? copy.onMap : copy.onMapAs(place.name)
  return logged > 0 ? `${on} · ${copy.inLog(logged)}` : on
}

export interface SeedRowProps {
  seed: SeedPlace
  onTick: (walked: boolean) => void
  /** Null takes the rating away. */
  onRate: (rating: Rating | null) => void
  onMatch: () => void
  onPin: () => void
}

export function SeedRow({ seed, onTick, onRate, onMatch, onPin }: SeedRowProps) {
  const walked = isWalked(seed)
  // A walk in the log is changed there, so its tick and its rating only show here.
  const fromLog = seed.logged > 0
  const rating = seed.tick?.rating ?? (seed.tick ? null : seed.logged_rating)
  return (
    <Card as="li" className="gap-4!">
      <div className="flex items-center gap-4">
        <button
          type="button"
          role="checkbox"
          aria-checked={walked}
          aria-label={copy.walked(seed.name)}
          disabled={fromLog}
          onClick={() => onTick(seed.tick === null)}
          className={clsx('press flex size-16 shrink-0 items-center justify-center rounded-control', walked ? 'glass-lit' : 'well')}
        >
          <Check aria-hidden size={36} strokeWidth={3} className={clsx('transition-[opacity,transform] duration-200 ease-out', walked ? 'scale-100 opacity-100' : 'scale-75 text-dim opacity-25')} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-lead leading-snug font-semibold [overflow-wrap:anywhere]">{seed.name}</span>
          <span className="text-body text-soft">{whereItIs(seed)}</span>
        </div>
      </div>
      <div role="group" aria-label={copy.rate(seed.name)} className="grid grid-cols-[1fr_0.9fr_1.5fr] gap-2">
        {RATINGS.map(({ value, icon: Icon }) => {
          const on = rating === value
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              disabled={fromLog}
              onClick={() => onRate(on ? null : value)}
              className={clsx('press inline-flex min-h-12 items-center justify-center gap-1.5 rounded-chip px-1.5 text-note font-semibold whitespace-nowrap', on ? 'glass-lit' : 'glass-inner text-soft')}
            >
              <Icon aria-hidden size={20} strokeWidth={2.1} className={clsx('shrink-0', !on && 'text-beam-ink')} />
              {copy.ratings[value]}
            </button>
          )
        })}
      </div>
      {seed.matches ? (
        <Button wide icon={MapPinned} onClick={onMatch}>
          {copy.matchFound}
        </Button>
      ) : (
        !seed.place.located &&
        seed.place.state !== 'retired' && (
          <Button wide icon={MapPinPlus} onClick={onPin}>
            {copy.pinIt}
          </Button>
        )
      )}
    </Card>
  )
}
