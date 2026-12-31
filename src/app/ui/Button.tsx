// Buttons. `primary` is the one main action of a view: there is one, or none.
import { clsx } from 'clsx'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'

export type ButtonKind = 'primary' | 'glass' | 'quiet' | 'danger'

interface Look {
  kind?: ButtonKind
  /** `large` for the main action of a screen. */
  size?: 'regular' | 'large'
  /** Fills the width it is given. */
  wide?: boolean
  icon?: LucideIcon
  /** An icon after the words, such as the one for a link that leaves the app. */
  iconAfter?: LucideIcon
}

function look({ kind = 'glass', size = 'regular', wide }: Look, className?: string): string {
  return clsx(
    'press relative inline-flex select-none items-center justify-center gap-2.5 rounded-control text-center font-semibold no-underline disabled:opacity-45 aria-busy:opacity-80',
    size === 'large' ? 'min-h-16 px-7 py-3 text-lead' : 'min-h-13 px-4 py-2.5 text-body',
    wide && 'w-full',
    kind === 'primary' && 'glass-lit',
    kind === 'glass' && 'glass text-ink',
    kind === 'quiet' && 'text-beam-ink',
    kind === 'danger' && 'glass text-stop',
    className,
  )
}

function Inside({ icon: Icon, iconAfter: After, size, busy, children }: Look & { busy?: boolean; children: ReactNode }) {
  const px = size === 'large' ? 26 : 22
  return (
    <>
      {busy ? <LoaderCircle aria-hidden size={px} className="turning shrink-0" /> : Icon && <Icon aria-hidden size={px} strokeWidth={2.1} className="shrink-0" />}
      <span>{children}</span>
      {After && <After aria-hidden size={px - 3} strokeWidth={2.1} className="shrink-0 opacity-75" />}
    </>
  )
}

export interface ButtonProps extends Look, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  children: ReactNode
  /** The work is under way: the button shows it and takes no second press. */
  busy?: boolean
  type?: 'button' | 'submit'
}

export function Button({ kind, size, wide, icon, iconAfter, busy, children, className, type = 'button', disabled, onClick, ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} disabled={disabled} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={busy ? (event) => event.preventDefault() : onClick} className={look({ kind, size, wide }, className)}>
      <Inside icon={icon} iconAfter={iconAfter} size={size} busy={busy}>
        {children}
      </Inside>
    </button>
  )
}

interface ButtonLinkProps extends Look {
  children: ReactNode
  className?: string
  /** A path of the app. */
  to?: string
  /** An address outside the app, such as the phone's maps. */
  href?: string
}

/** A link that looks like a button: it goes somewhere, a button does something. */
export function ButtonLink({ to, href, kind, size, wide, icon, iconAfter, children, className }: ButtonLinkProps) {
  const inside = (
    <Inside icon={icon} iconAfter={iconAfter} size={size}>
      {children}
    </Inside>
  )
  const classes = look({ kind, size, wide }, className)
  return to === undefined ? (
    <a href={href} className={classes} rel="noreferrer">
      {inside}
    </a>
  ) : (
    <Link to={to} className={classes}>
      {inside}
    </Link>
  )
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label'> {
  icon: LucideIcon
  /** What it does, in words, for a screen reader and a long press. */
  label: string
  kind?: 'glass' | 'quiet' | 'primary'
  size?: 'regular' | 'large'
}

export function IconButton({ icon: Icon, label, kind = 'glass', size = 'regular', className, ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'press inline-flex shrink-0 items-center justify-center rounded-control disabled:opacity-35',
        size === 'large' ? 'size-16' : 'size-13',
        kind === 'glass' && 'glass-inner text-ink',
        kind === 'quiet' && 'text-soft',
        kind === 'primary' && 'glass-lit',
        className,
      )}
    >
      <Icon aria-hidden size={size === 'large' ? 30 : 24} strokeWidth={2.1} />
    </button>
  )
}
