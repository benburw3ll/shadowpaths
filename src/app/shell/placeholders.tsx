// What the shell shows where there is no screen: a tab not built yet, a path that is not the
// app's, and a screen that failed.
import { Link, useRouteError } from 'react-router'
import { shellCopy } from './copy.ts'

function Notice({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-start gap-3 px-6 py-16">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-base opacity-80">{body}</p>
      {children}
    </section>
  )
}

export function NotBuilt({ what }: { what: string }) {
  return <Notice title={what} body={shellCopy.notBuilt} />
}

export function NoSuchPage() {
  return (
    <Notice title={shellCopy.noSuchPageTitle} body={shellCopy.noSuchPageBody}>
      <Link to="/" className="underline">
        {shellCopy.backToAsk}
      </Link>
    </Notice>
  )
}

export function RouteFault() {
  // The fault itself is not shown: its text can hold what the owner typed.
  useRouteError()
  return (
    <Notice title={shellCopy.faultTitle} body={shellCopy.faultBody}>
      <a href="/" className="underline">
        {shellCopy.reload}
      </a>
    </Notice>
  )
}
