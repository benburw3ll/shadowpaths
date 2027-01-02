// Panels of glass, and what sits in them.
import { clsx } from 'clsx'
import { ArrowUpRight, ChevronRight, CircleAlert, Info, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

export interface CardProps {
  children: ReactNode
  /**
   * `plain`: a panel. `lit`: the one that matters now (a chosen pick), with a bright edge.
   * `muted`: beside the point (an already been). `odd`: a dashed edge, for the wildcard.
   */
  tone?: 'plain' | 'lit' | 'muted' | 'odd'
  /** Leaves out the padding, for a card that holds a map or a list edge to edge. */
  flush?: boolean
  as?: 'div' | 'section' | 'article' | 'li'
  label?: string
  className?: string
}

export function Card({ children, tone = 'plain', flush, as: Tag = 'section', label, className }: CardProps) {
  return (
    <Tag
      aria-label={label}
      className={clsx(
        'relative flex min-w-0 flex-col gap-5 rounded-card',
        !flush && 'p-5 desk:p-7',
        flush && 'overflow-hidden',
        tone === 'muted' ? 'glass-inner' : 'glass',
        tone === 'lit' && 'outline-2 -outline-offset-2 outline-beam',
        tone === 'odd' && 'outline-2 -outline-offset-2 outline-beam-ink/55 outline-dashed',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

/** The title of a card or a part of a screen, with room for one small action beside it. */
export function SectionTitle({ children, id, action }: { children: ReactNode; id?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 id={id} className="wide m-0 text-title font-semibold">
        {children}
      </h2>
      {action}
    </div>
  )
}

/** Rows in one panel, with a hairline between them. Put `ListRow`s inside. `inset`: the panel sits in a card. */
export function ListGroup({ children, label, inset }: { children: ReactNode; label?: string; inset?: boolean }) {
  return (
    <ul aria-label={label} className={clsx('m-0 flex list-none flex-col p-0 [&>li+li]:border-t [&>li+li]:border-line', inset ? 'glass-inner rounded-control' : 'glass rounded-card')}>
      {children}
    </ul>
  )
}

interface ListRowProps {
  title: ReactNode
  /** One line under the title. */
  about?: ReactNode
  /** Badges or chips under that. */
  children?: ReactNode
  /** At the left: an icon, or a `PlaceMark`. */
  icon?: LucideIcon
  mark?: ReactNode
  /** At the right: a short fact, such as a drive time. */
  end?: ReactNode
  /** Where the row goes. A row with neither `to` nor `onPress` is only read. */
  to?: string
  href?: string
  onPress?: () => void
}

export function ListRow({ title, about, children, icon: Icon, mark, end, to, href, onPress }: ListRowProps) {
  const goes = to !== undefined || href !== undefined || onPress !== undefined
  const inside = (
    <>
      {mark ?? (Icon && <Icon aria-hidden size={28} strokeWidth={1.9} className="shrink-0 text-beam-ink" />)}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-lead font-semibold [overflow-wrap:anywhere]">{title}</span>
        {about && <span className="text-body text-soft">{about}</span>}
        {children && <span className="mt-1.5 flex flex-wrap gap-2">{children}</span>}
      </span>
      {end && <span className="numbers shrink-0 text-right text-body font-medium text-soft">{end}</span>}
      {goes && (href ? <ArrowUpRight aria-hidden size={24} className="shrink-0 text-dim" /> : <ChevronRight aria-hidden size={24} className="shrink-0 text-dim" />)}
    </>
  )
  const classes = clsx('flex min-h-19 w-full items-center gap-4 rounded-card px-5 py-4 text-left text-ink no-underline', goes && 'press')
  return (
    <li>
      {to !== undefined ? (
        <Link to={to} className={classes}>
          {inside}
        </Link>
      ) : href !== undefined ? (
        <a href={href} rel="noreferrer" className={classes}>
          {inside}
        </a>
      ) : onPress ? (
        <button type="button" onClick={onPress} className={classes}>
          {inside}
        </button>
      ) : (
        <div className={classes}>{inside}</div>
      )}
    </li>
  )
}

export interface Stat {
  value: ReactNode
  label: string
}

/** Two to four numbers, each with its words. A number with no label is noise. */
export function StatRow({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className="m-0 grid auto-cols-fr grid-flow-col gap-2.5">
      {stats.map((stat) => (
        <div key={stat.label} className="glass flex min-w-0 flex-col-reverse justify-end gap-1 rounded-control px-4 py-4">
          <dt className="text-note leading-tight text-soft">{stat.label}</dt>
          <dd className="wide numbers m-0 text-display leading-none font-semibold">{stat.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** One line that says something about what is on the screen: a caution, or how a thing works. */
export function Notice({ children, tone = 'info', action }: { children: ReactNode; tone?: 'info' | 'care' | 'stop'; action?: ReactNode }) {
  const Icon = tone === 'info' ? Info : CircleAlert
  return (
    <div role={tone === 'stop' ? 'alert' : 'note'} className="glass-inner flex items-start gap-3.5 rounded-control px-4 py-3.5 text-body">
      <Icon aria-hidden size={24} strokeWidth={2} className={clsx('mt-px shrink-0', tone === 'info' && 'text-beam-ink', tone === 'care' && 'text-care', tone === 'stop' && 'text-stop')} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

/** How far along a piece of work is, in one line. */
export function Progress({ label, done, of }: { label: string; done: number; of: number }) {
  const share = of > 0 ? Math.min(1, done / of) : 0
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-4 text-body">
        <span className="text-soft">{label}</span>
        <span className="numbers shrink-0 font-semibold">
          {done} of {of}
        </span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={done} className="well h-3 overflow-hidden rounded-full">
        <span className="glass-lit block h-full rounded-full transition-transform duration-500 ease-out" style={{ transform: `translateX(${(share - 1) * 100}%)` }} />
      </div>
    </div>
  )
}
