// What the shell shows where there is no screen: a tab not built yet, a path that is not the
// app's, and a screen that failed.
import { CircleAlert, Signpost } from 'lucide-react'
import { useRouteError } from 'react-router'
import { ButtonLink } from '../ui/Button.tsx'
import { Screen } from '../ui/Screen.tsx'
import { NotBuiltYet, StateView } from '../ui/States.tsx'
import { shellCopy } from './copy.ts'

export function NotBuilt({ what }: { what: string }) {
  return (
    <Screen title={what}>
      <NotBuiltYet what={what} />
    </Screen>
  )
}

export function NoSuchPage() {
  return (
    <Screen title={null}>
      <StateView
        icon={Signpost}
        title={shellCopy.noSuchPageTitle}
        action={
          <ButtonLink to="/" size="large" wide>
            {shellCopy.backToAsk}
          </ButtonLink>
        }
      >
        {shellCopy.noSuchPageBody}
      </StateView>
    </Screen>
  )
}

export function RouteFault() {
  // The fault itself is not shown: its text can hold what the owner typed.
  useRouteError()
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div aria-hidden className="ground" />
      <StateView
        icon={CircleAlert}
        tone="problem"
        title={shellCopy.faultTitle}
        action={
          <ButtonLink href="/" size="large" wide>
            {shellCopy.reload}
          </ButtonLink>
        }
      >
        {shellCopy.faultBody}
      </StateView>
    </div>
  )
}
