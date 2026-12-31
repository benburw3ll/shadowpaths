// Choosing one of a few, and switching one thing on or off. All of these are the app's own: there
// is no stock radio, select or checkbox anywhere.
import { clsx } from 'clsx'
import type { LucideIcon } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useId } from 'react'

export interface Option<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** One short line under the label (tiles only). */
  about?: string
}

interface ChoiceProps<T extends string> {
  label: string
  options: readonly Option<T>[]
  /** Nothing chosen yet is `undefined`: a card starts with no answers. */
  value: T | undefined
  onChange: (value: T) => void
  hideLabel?: boolean
}

/** Arrow keys move the choice, as they do in a set of radio buttons. */
function useRadioKeys<T extends string>(options: readonly Option<T>[], onChange: (value: T) => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (move === undefined) return
    event.preventDefault()
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')]
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const to = (from + move + buttons.length) % buttons.length
    buttons[to]?.focus()
    const option = options[to]
    if (option) onChange(option.value)
  }
}

const tabStop = (chosen: boolean, none: boolean, index: number) => (chosen || (none && index === 0) ? 0 : -1)

/** Two, three or four short answers side by side, with the lit glass sliding to the chosen one. */
export function Segmented<T extends string>({ label, options, value, onChange, hideLabel }: ChoiceProps<T>) {
  const id = useId()
  const onKeyDown = useRadioKeys(options, onChange)
  const index = options.findIndex((option) => option.value === value)
  return (
    <div className="flex flex-col gap-3">
      <span id={id} className={hideLabel ? 'sr-only' : 'text-body font-semibold'}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} onKeyDown={onKeyDown} className="well relative grid auto-cols-fr grid-flow-col rounded-control p-1.5">
        {index >= 0 && (
          <span aria-hidden className="absolute inset-y-1.5 left-1.5 transition-transform duration-300 ease-out" style={{ width: `calc((100% - 0.75rem) / ${options.length})`, transform: `translateX(${index * 100}%)` }}>
            <span className="glass-lit block h-full rounded-[0.9rem]" />
          </span>
        )}
        {options.map((option, i) => {
          const chosen = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={tabStop(chosen, index < 0, i)}
              onClick={() => onChange(option.value)}
              className={clsx('press relative inline-flex min-h-13 items-center justify-center gap-2 rounded-[0.9rem] px-2 py-1.5 text-center text-body leading-tight font-semibold', chosen ? 'text-[var(--lit-ink)]' : 'text-soft')}
            >
              {option.icon && <option.icon aria-hidden size={21} strokeWidth={2.1} className="shrink-0" />}
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Large tiles, for the answer that matters most on a screen, such as the rating of a walk. */
export function ChoiceTiles<T extends string>({ label, options, value, onChange, hideLabel }: ChoiceProps<T>) {
  const id = useId()
  const onKeyDown = useRadioKeys(options, onChange)
  const none = !options.some((option) => option.value === value)
  return (
    <div className="flex flex-col gap-3">
      <span id={id} className={hideLabel ? 'sr-only' : 'text-body font-semibold'}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} onKeyDown={onKeyDown} className="grid auto-cols-fr grid-flow-col gap-2.5">
        {options.map((option, i) => {
          const chosen = option.value === value
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={chosen}
              tabIndex={tabStop(chosen, none, i)}
              onClick={() => onChange(option.value)}
              className={clsx('press flex min-h-32 flex-col items-center justify-center gap-3 rounded-card px-2 py-4 text-center', chosen ? 'glass-lit' : 'glass-inner text-ink')}
            >
              {option.icon && <option.icon aria-hidden size={38} strokeWidth={1.8} className={chosen ? undefined : 'text-beam-ink'} />}
              <span className="text-body leading-tight font-semibold">{option.label}</span>
              {option.about && <span className={clsx('text-note leading-tight', chosen ? 'opacity-85' : 'text-dim')}>{option.about}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** One thing on or off, as a whole row to tap. */
export function Toggle({ label, about, on, onChange, icon: Icon, disabled }: { label: string; about?: ReactNode; on: boolean; onChange: (on: boolean) => void; icon?: LucideIcon; disabled?: boolean }) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={`${id}-label`}
      aria-describedby={about ? `${id}-about` : undefined}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="press flex min-h-16 w-full items-center gap-4 rounded-control py-2 text-left disabled:opacity-45"
    >
      {Icon && <Icon aria-hidden size={28} strokeWidth={1.9} className={clsx('shrink-0 transition-colors duration-200', on ? 'text-beam-ink' : 'text-dim')} />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-body font-semibold">
          {label}
        </span>
        {about && (
          <span id={`${id}-about`} className="text-note text-dim">
            {about}
          </span>
        )}
      </span>
      <span aria-hidden className="well relative h-10 w-18 shrink-0 rounded-full">
        <span className={clsx('glass-lit absolute inset-0 rounded-full transition-opacity duration-200', on ? 'opacity-100' : 'opacity-0')} />
        <span className={clsx('absolute top-1.5 left-1.5 size-7 rounded-full shadow-[0_3px_10px_rgb(0_10_40/0.5)] transition-[transform,background-color] duration-300 ease-out', on ? 'translate-x-8 bg-white' : 'bg-dim')} />
      </span>
    </button>
  )
}
