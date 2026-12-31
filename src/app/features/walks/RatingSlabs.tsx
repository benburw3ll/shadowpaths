// The three answers that save a walk, as large as a thumb needs them with a dog on the lead.
import { clsx } from 'clsx'
import { Heart, HeartCrack, LoaderCircle, type LucideIcon, ThumbsUp } from 'lucide-react'
import { RATINGS, type Rating } from '../../../shared/contracts/core.ts'
import { copy } from './copy.ts'

export const ratingIcons: Record<Rating, LucideIcon> = { loved: Heart, fine: ThumbsUp, 'never-again': HeartCrack }

interface RatingSlabsProps {
  /** The answer that was tapped, while it is being saved or when it could not be. */
  tapped: Rating | undefined
  busy: boolean
  onTap: (rating: Rating) => void
}

export function RatingSlabs({ tapped, busy, onTap }: RatingSlabsProps) {
  return (
    <div role="group" aria-label={copy.howTitle} className="grid gap-3 desk:grid-cols-3 desk:gap-4">
      {RATINGS.map((rating) => {
        const chosen = rating === tapped
        const Icon = chosen && busy ? LoaderCircle : ratingIcons[rating]
        return (
          <button
            key={rating}
            type="button"
            aria-pressed={chosen}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onTap(rating)
            }}
            className={clsx('press flex min-h-27 w-full items-center gap-5 rounded-card px-5 py-4 text-left desk:min-h-60 desk:flex-col desk:justify-center desk:gap-6 desk:px-3 desk:text-center', chosen ? 'glass-lit' : 'glass text-ink', busy && !chosen && 'opacity-45')}
          >
            <span className={clsx('flex size-17 shrink-0 items-center justify-center rounded-full desk:size-24', chosen ? 'text-[var(--lit-ink)]' : 'well', !chosen && (rating === 'never-again' ? 'text-stop' : 'text-beam-ink'))}>
              <Icon aria-hidden strokeWidth={1.9} fill={rating === 'loved' && !(chosen && busy) ? 'currentColor' : 'none'} fillOpacity={0.22} className={clsx('size-9 desk:size-12', chosen && busy && 'turning')} />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="wide text-title font-semibold whitespace-nowrap">{copy.ratings[rating]}</span>
              <span className={clsx('text-body', chosen ? 'opacity-90' : 'text-soft')}>{copy.ratingAbout[rating]}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
