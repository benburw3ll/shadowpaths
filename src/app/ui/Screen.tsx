// The frame of a screen: its title, one way back, and its main action at the bottom under the thumb.
import { clsx } from 'clsx'
import { ArrowLeft } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useId } from 'react'
import { Link } from 'react-router'
import { uiCopy } from './copy.ts'

export interface ScreenProps {
  title: ReactNode
  /** Shows the app's own mark over the title, for the one screen with no tabs and no way back. */
  brand?: boolean
  /** One sentence under the title. */
  lead?: ReactNode
  /** The path the back arrow goes to. A tab's own screen has none. */
  back?: string
  /** Buttons at the title's right: one, at most two. */
  actions?: ReactNode
  /** The main action. It stays in reach at the bottom while the screen scrolls. */
  bottom?: ReactNode
  /** `reading` for forms and one thing; `wide` for lists, maps and cards side by side. */
  width?: 'reading' | 'wide'
  children?: ReactNode
}

export function Screen({ title, brand, lead, back, actions, bottom, width = 'reading', children }: ScreenProps) {
  return (
    <div className={clsx('settle mx-auto flex w-full flex-col gap-6 px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] desk:gap-8 desk:px-10 desk:pt-12', width === 'reading' ? 'max-w-2xl' : 'max-w-6xl')}>
      <header className="flex flex-col gap-2 px-1">
        {brand && (
          <p className="wide m-0 mb-6 flex items-center gap-3 text-lead font-semibold desk:mb-10">
            <img src="/icons/icon.svg" alt="" width={48} height={48} className="rounded-[0.8rem]" />
            {uiCopy.appName}
          </p>
        )}
        {back !== undefined && (
          <Link to={back} className="press -ml-2 inline-flex min-h-12 items-center gap-2 self-start rounded-chip px-2 text-body font-semibold text-beam-ink no-underline">
            <ArrowLeft aria-hidden size={23} strokeWidth={2.2} />
            {uiCopy.back}
          </Link>
        )}
        <div className="flex items-start justify-between gap-4">
          <h1 className="wide m-0 text-display font-semibold [overflow-wrap:anywhere]">{title}</h1>
          {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
        </div>
        {lead && <p className="m-0 max-w-[36rem] text-lead text-soft">{lead}</p>}
      </header>
      {children}
      {bottom && <div className="sticky bottom-[calc(var(--tabs-room)+0.5rem)] z-10 flex flex-col gap-3 desk:bottom-8">{bottom}</div>}
    </div>
  )
}

export interface TabOption<T extends string> {
  value: T
  label: string
}

interface TabsProps<T extends string> {
  label: string
  tabs: readonly TabOption<T>[]
  value: T
  onChange: (value: T) => void
  /** The chosen tab's panel. */
  children: ReactNode
}

/** Tabs within a screen: one pane that switches, such as the list and the map of the walks. */
export function Tabs<T extends string>({ label, tabs, value, onChange, children }: TabsProps<T>) {
  const id = useId()
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (move === undefined) return
    event.preventDefault()
    const to = (tabs.findIndex((tab) => tab.value === value) + move + tabs.length) % tabs.length
    const next = tabs[to]
    if (next) onChange(next.value)
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[to]?.focus()
  }
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-7 border-b border-line px-1">
        {tabs.map((tab) => {
          const chosen = tab.value === value
          return (
            <button
              key={tab.value}
              id={`${id}-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={chosen}
              aria-controls={`${id}-panel`}
              tabIndex={chosen ? 0 : -1}
              onClick={() => onChange(tab.value)}
              className={clsx('relative -mb-px min-h-13 px-1 text-lead font-semibold transition-colors duration-200', chosen ? 'text-ink' : 'text-dim')}
            >
              {tab.label}
              <span aria-hidden className={clsx('absolute inset-x-0 bottom-0 h-1 rounded-full bg-beam shadow-[0_0_14px_var(--lit-glow)] transition-opacity duration-200', chosen ? 'opacity-100' : 'opacity-0')} />
            </button>
          )
        })}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${value}`}>
        {children}
      </div>
    </div>
  )
}
