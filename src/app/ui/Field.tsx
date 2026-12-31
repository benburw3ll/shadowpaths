// Fields to type in, and a day to step through. Typing is the last resort: offer chips first.
import { clsx } from 'clsx'
import { ChevronLeft, ChevronRight, CircleAlert, type LucideIcon, Search, X } from 'lucide-react'
import { type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, useId, useRef } from 'react'
import { addDays, dayName, todayHere } from '../lib/format.ts'
import { IconButton } from './Button.tsx'
import { uiCopy } from './copy.ts'

interface FieldFrame {
  label: string
  hint?: ReactNode
  /** What is wrong and how to put it right. It takes the hint's place. */
  error?: string
  hideLabel?: boolean
}

const box = 'well w-full rounded-control text-lead text-ink placeholder:text-dim/80 outline-none transition-shadow duration-200 focus-within:shadow-[inset_0_0_0_2px_var(--color-beam),0_0_0_5px_var(--lit-glow)] focus:shadow-[inset_0_0_0_2px_var(--color-beam),0_0_0_5px_var(--lit-glow)]'

function Frame({ id, label, hint, error, hideLabel, children }: FieldFrame & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-body font-semibold'}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-note`} className="m-0 flex items-start gap-2 text-body text-stop">
          <CircleAlert aria-hidden size={21} strokeWidth={2.1} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-note`} className="m-0 text-note text-dim">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'id' | 'type'> & {
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'url' | 'tel' | 'email'
}

export function Field({ label, hint, error, hideLabel, value, onChange, icon: Icon, className, type = 'text', ...rest }: FieldFrame & InputProps & { icon?: LucideIcon }) {
  const id = useId()
  return (
    <Frame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <div className="relative">
        {Icon && <Icon aria-hidden size={24} strokeWidth={2} className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-beam-ink" />}
        <input {...rest} id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-note` : undefined} className={clsx(box, 'min-h-16 px-5', Icon && 'pl-14', className)} />
      </div>
    </Frame>
  )
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value' | 'id'> & { value: string; onChange: (value: string) => void }

/** Grows with what is typed, so it never needs a scroll bar of its own. */
export function TextArea({ label, hint, error, hideLabel, value, onChange, className, ...rest }: FieldFrame & AreaProps) {
  const id = useId()
  return (
    <Frame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel}>
      <textarea
        {...rest}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        className={clsx(box, 'field-sizing-content min-h-32 resize-none px-5 py-4', className)}
      />
    </Frame>
  )
}

/** A search box. `onSubmit` runs on Enter or the keyboard's search key; `onChange` runs as it is typed. */
export function SearchField({ label, placeholder, value, onChange, onSubmit }: { label: string; placeholder?: string; value: string; onChange: (value: string) => void; onSubmit?: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <form
      role="search"
      className="relative m-0"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.()
      }}
    >
      <Search aria-hidden size={24} strokeWidth={2.1} className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-beam-ink" />
      <input ref={input} aria-label={label} placeholder={placeholder ?? label} enterKeyHint="search" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} className={clsx(box, 'min-h-16 pr-16 pl-14')} />
      {value !== '' && (
        <button
          type="button"
          aria-label={uiCopy.clear}
          onClick={() => {
            onChange('')
            input.current?.focus()
          }}
          className="press absolute top-1/2 right-2 -mt-6 inline-flex size-12 items-center justify-center rounded-chip text-soft"
        >
          <X aria-hidden size={24} />
        </button>
      )}
    </form>
  )
}

/**
 * A day, changed with an arrow at each side: no calendar to open and no second button. `value` is
 * `YYYY-MM-DD` as this device's calendar has it.
 */
export function DayStepper({ label, value, onChange, latest = todayHere() }: { label: string; value: string; onChange: (day: string) => void; latest?: string }) {
  const id = useId()
  const today = todayHere()
  const near = value === today ? uiCopy.today : value === addDays(today, -1) ? uiCopy.yesterday : undefined
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-3">
      <span id={id} className="text-body font-semibold">
        {label}
      </span>
      <div className="well flex items-center justify-between gap-2 rounded-control p-1.5">
        <IconButton icon={ChevronLeft} label={uiCopy.dayBefore} onClick={() => onChange(addDays(value, -1))} />
        <span aria-live="polite" className="flex flex-col items-center text-center">
          <span className="text-lead font-semibold">{dayName(value)}</span>
          {near && <span className="text-note text-dim">{near}</span>}
        </span>
        <IconButton icon={ChevronRight} label={uiCopy.dayAfter} disabled={value >= latest} onClick={() => onChange(addDays(value, 1))} />
      </div>
    </div>
  )
}
