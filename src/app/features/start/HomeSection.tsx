// Home on the Settings screen: what it is, and the way to move it. No map: a map never opens on Home.
import { House } from 'lucide-react'
import { ButtonLink } from '../../ui/Button.tsx'
import { Loaded, Skeleton } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { useStartPoints } from './data.ts'

export function HomeSection() {
  const points = useStartPoints()
  return (
    <Loaded query={points} loading={<Skeleton className="h-32 w-full" />}>
      {({ home }) => (
        <>
          <div className="flex items-center gap-4">
            <span className="glass-inner flex size-15 shrink-0 items-center justify-center rounded-control text-beam-ink">
              <House aria-hidden size={30} strokeWidth={1.9} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-lead font-semibold [overflow-wrap:anywhere]">{home ? (home.address_text ?? copy.pinned) : copy.notSet}</span>
              <span className="text-body text-soft">{copy.about}</span>
            </div>
          </div>
          <ButtonLink to="/settings/home" size="large" wide>
            {home ? copy.move : copy.setHere}
          </ButtonLink>
        </>
      )}
    </Loaded>
  )
}
