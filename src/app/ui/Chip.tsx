// Chips: things to pick from, never to type. A tag, a filter, a saved ask.
import { clsx } from 'clsx'
import { Check, type LucideIcon, Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { uiCopy } from './copy.ts'

interface ChipProps {
  children: ReactNode
  /** Whether it is chosen. Leave it out for a chip that acts at once, such as a saved ask. */
  on?: boolean
  onPress: () => void
  icon?: LucideIcon
  /** A small number after the words, such as how many places it would show. */
  count?: number
  disabled?: boolean
  /** Adds a small cross that takes the chip away. */
  onRemove?: () => void
  /** What the cross removes, when the chip's words are not plain text. */
  removeLabel?: string
}

export function Chip({ children, on, onPress, icon, count, disabled, onRemove, removeLabel }: ChipProps) {
  const Icon = on ? Check : (icon ?? (on === false ? Plus : undefined))
  return (
    <span className={clsx('inline-flex max-w-full items-stretch rounded-chip', on ? 'glass-lit' : 'glass text-ink', disabled && 'opacity-45')}>
      <button type="button" aria-pressed={on} disabled={disabled} onClick={onPress} className={clsx('press inline-flex min-h-12 min-w-0 items-center gap-2 rounded-chip px-4 py-2 text-body font-medium', onRemove && 'pr-1.5')}>
        {Icon && <Icon aria-hidden size={20} strokeWidth={2.2} className={clsx('shrink-0', !on && 'text-beam-ink')} />}
        <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
        {count !== undefined && <span className={clsx('numbers text-note font-semibold', on ? 'opacity-85' : 'text-dim')}>{count}</span>}
      </button>
      {onRemove && (
        <button type="button" aria-label={uiCopy.remove(removeLabel ?? (typeof children === 'string' ? children : ''))} onClick={onRemove} className="press inline-flex min-w-11 items-center justify-center rounded-chip opacity-75">
          <X aria-hidden size={19} strokeWidth={2.3} />
        </button>
      )}
    </span>
  )
}

/** A set of chips under one label. They wrap; they never scroll sideways out of sight. */
export function ChipGroup({ label, hint, children, hideLabel }: { label: string; hint?: ReactNode; children: ReactNode; hideLabel?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-3">
      {!hideLabel && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-body font-semibold">{label}</span>
          {hint && <span className="text-note text-dim">{hint}</span>}
        </div>
      )}
      <div className="flex flex-wrap gap-2.5">{children}</div>
    </div>
  )
}
