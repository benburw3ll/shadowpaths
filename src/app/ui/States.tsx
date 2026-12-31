// The states every screen shares, one part each: loading, empty, failed, signed out, no signal,
// today's free limit used up, and not built yet. A screen that reads the API wraps itself in
// `Loaded` and gets all of them.
import type { UseQueryResult } from '@tanstack/react-query'
import { clsx } from 'clsx'
import { CircleAlert, Hammer, Hourglass, LogIn, type LucideIcon, RotateCw, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { isLimitReached, isNoSignal, isSignedOut } from '../lib/api.ts'
import { limitResetTime } from '../lib/format.ts'
import { Button } from './Button.tsx'
import { uiCopy } from './copy.ts'

/** The rings behind a state's icon: high ground, seen from above. */
function Rings() {
  return (
    <svg aria-hidden viewBox="0 0 240 240" className="absolute size-60 text-beam" fill="none" stroke="currentColor">
      <path d="M121 8C178 6 226 50 231 108S196 226 131 233 14 192 9 128 60 11 121 8Z" strokeOpacity=".16" strokeWidth="1.5" />
      <path d="M119 34C163 31 200 64 206 111S174 203 125 207 38 172 34 124 73 37 119 34Z" strokeOpacity=".3" strokeWidth="1.5" />
      <path d="M121 61C152 58 176 82 180 114S158 177 123 180 64 156 61 121 88 64 121 61Z" strokeOpacity=".5" strokeWidth="2" />
    </svg>
  )
}

export interface StateViewProps {
  icon: LucideIcon
  title: string
  children?: ReactNode
  /** One way on. */
  action?: ReactNode
  tone?: 'plain' | 'problem'
}

/** The frame of every state: an icon on high ground, one line, one sentence, one way on. */
export function StateView({ icon: Icon, title, children, action, tone = 'plain' }: StateViewProps) {
  return (
    <div role={tone === 'problem' ? 'alert' : undefined} className="settle mx-auto flex w-full max-w-md flex-col items-center px-4 py-6 text-center">
      <span className="relative mb-3 flex size-60 items-center justify-center">
        <Rings />
        <span className="glass flex size-22 items-center justify-center rounded-full">
          <Icon aria-hidden size={40} strokeWidth={1.7} className={tone === 'problem' ? 'text-stop' : 'text-beam-ink'} />
        </span>
      </span>
      <h2 className="wide m-0 text-title font-semibold">{title}</h2>
      {children && <p className="mt-2.5 mb-0 text-lead text-soft">{children}</p>}
      {action && <div className="mt-7 flex w-full flex-col gap-3">{action}</div>}
    </div>
  )
}

/** Nothing here yet, and what puts something here. */
export const EmptyState = (props: Omit<StateViewProps, 'tone'>) => <StateView {...props} />

export function ErrorState({ message, onRetry, title = uiCopy.errorTitle }: { message?: string; onRetry?: () => void; title?: string }) {
  return (
    <StateView
      icon={CircleAlert}
      tone="problem"
      title={title}
      action={
        onRetry && (
          <Button icon={RotateCw} size="large" wide onClick={onRetry}>
            {uiCopy.tryAgain}
          </Button>
        )
      }
    >
      {message}
    </StateView>
  )
}

/** The sign-in has ended. A page load goes to the network, so reloading reaches the sign-in page. */
export function SignedOut({ onSignIn = () => window.location.reload() }: { onSignIn?: () => void }) {
  return (
    <StateView
      icon={LogIn}
      title={uiCopy.signedOutTitle}
      action={
        <Button kind="primary" size="large" wide onClick={onSignIn}>
          {uiCopy.signInAgain}
        </Button>
      }
    >
      {uiCopy.signedOutBody}
    </StateView>
  )
}

export function NoSignal({ onRetry }: { onRetry?: () => void }) {
  return (
    <StateView
      icon={WifiOff}
      title={uiCopy.noSignalTitle}
      action={
        onRetry && (
          <Button icon={RotateCw} size="large" wide onClick={onRetry}>
            {uiCopy.tryAgain}
          </Button>
        )
      }
    >
      {uiCopy.noSignalBody}
    </StateView>
  )
}

/** Today's free limit is used up. There is no button: asking again would fail until the reset. */
export function LimitUsed() {
  return (
    <StateView icon={Hourglass} title={uiCopy.limitTitle}>
      {uiCopy.limitBody(limitResetTime())}
    </StateView>
  )
}

export function NotBuiltYet({ what }: { what: string }) {
  return (
    <StateView icon={Hammer} title={uiCopy.notBuiltTitle}>
      {uiCopy.notBuiltBody(what)}
    </StateView>
  )
}

/** The right state for anything a request can fail with. */
export function Failure({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (isSignedOut(error)) return <SignedOut />
  if (isNoSignal(error)) return <NoSignal onRetry={onRetry} />
  if (isLimitReached(error)) return <LimitUsed />
  return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={onRetry} />
}

/** A block that stands in for words or a card while they load. Give it the shape of what comes. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={clsx('skeleton block rounded-control', className ?? 'h-16 w-full')} />
}

/** The usual wait: three cards that are not here yet. */
export function Loading({ children }: { children?: ReactNode }) {
  return (
    <div role="status" aria-label={uiCopy.loading} className="flex flex-col gap-4">
      {children ?? (
        <>
          <Skeleton className="h-44 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
        </>
      )}
    </div>
  )
}

interface LoadedProps<T> {
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
  /** What to show while it loads, in the shape of what comes. */
  loading?: ReactNode
}

/** Shows what a query answered, or the right state while it has not. */
export function Loaded<T>({ query, children, loading }: LoadedProps<T>) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.isError) return <Failure error={query.error} onRetry={() => void query.refetch()} />
  return loading ? <Loading>{loading}</Loading> : <Loading />
}
