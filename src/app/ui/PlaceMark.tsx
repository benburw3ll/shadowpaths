// A place's own mark: a small ring of contour lines that is always the same for the same place,
// with the icon of its kind in the middle. It is a pattern and not a map of anywhere.
import { clsx } from 'clsx'
import { Building2, Castle, Factory, Flower2, Ghost, HousePlug, Landmark, type LucideIcon, MapPin, Shapes, TentTree, TrainTrack, TreeDeciduous, Trees, Waves } from 'lucide-react'
import { createElement } from 'react'

const tagIcons: Record<string, LucideIcon> = {
  abandoned: HousePlug,
  ruins: Castle,
  quirky: Shapes,
  industrial: Factory,
  urban: Building2,
  nature: Trees,
  'state-park': TentTree,
  'other-park': TreeDeciduous,
  'rail-bed': TrainTrack,
  'ghost-town': Ghost,
  cemetery: Flower2,
  water: Waves,
  landmark: Landmark,
}

/** The icon of a kind of place. A tag the owner added gets the plain pin. */
export function tagIcon(slug: string | undefined): LucideIcon {
  return (slug && tagIcons[slug]) || MapPin
}

/** A run of numbers from 0 to 1 that is the same every time for the same text. */
function numbersFrom(text: string): () => number {
  let h = 2166136261
  for (const char of text) h = Math.imul(h ^ (char.codePointAt(0) ?? 0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519)
    h = Math.imul(h ^ (h >>> 13), 3266489917)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}

function rings(seed: string): string[] {
  const next = numbersFrom(seed)
  const waves = [2, 3, 5].map((n) => ({ n, size: 0.05 + next() * 0.09, turn: next() * Math.PI * 2 }))
  const cx = 50 + (next() - 0.5) * 14
  const cy = 50 + (next() - 0.5) * 14
  return [64, 52, 41, 31].map((radius) => {
    const points = Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2
      const r = radius * (1 + waves.reduce((sum, wave) => sum + wave.size * Math.sin(a * wave.n + wave.turn + radius * 0.02), 0))
      return `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`
    })
    return `M${points.join('L')}Z`
  })
}

export function PlaceMark({ seed, tag, size = 'regular', muted }: { seed: string; tag?: string; size?: 'regular' | 'large'; muted?: boolean }) {
  return (
    <span aria-hidden className={clsx('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-control', size === 'large' ? 'size-22' : 'size-15', muted ? 'well text-soft' : 'glass-inner text-ink')}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full text-beam" fill="none" stroke="currentColor" strokeLinejoin="round">
        {rings(seed).map((d, i) => (
          <path key={d} d={d} strokeWidth={size === 'large' ? 1.3 : 1.8} strokeOpacity={(muted ? 0.16 : 0.24) + i * 0.1} />
        ))}
      </svg>
      {createElement(tagIcon(tag), { size: size === 'large' ? 38 : 28, strokeWidth: 1.9, className: 'relative' })}
    </span>
  )
}
