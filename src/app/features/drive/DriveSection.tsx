// Drive times on the Settings screen: how many are known, and the button that works out the rest.
import { CircleDashed, type LucideIcon, Route, Ruler } from 'lucide-react'
import type { DriveStatusAnswer } from '../../../shared/contracts/drive.ts'
import { Button } from '../../ui/Button.tsx'
import { Notice, Progress } from '../../ui/Card.tsx'
import { Loaded, Skeleton } from '../../ui/States.tsx'
import { useStartPoints } from '../start/data.ts'
import { copy } from './copy.ts'
import { useDriveRun, useDriveStatus, worthARun } from './data.ts'

function Counts({ status }: { status: DriveStatusAnswer }) {
  const rows: { label: string; count: number; icon: LucideIcon }[] = [
    { label: copy.routed, count: status.routed, icon: Route },
    { label: copy.estimated, count: status.estimated, icon: Ruler },
    { label: copy.todo, count: status.todo, icon: CircleDashed },
  ]
  return (
    <dl aria-label={copy.counts} className="well m-0 flex flex-col rounded-control px-5 [&>div+div]:border-t [&>div+div]:border-line">
      {rows.map(({ label, count, icon: Icon }) => (
        <div key={label} className="flex min-h-16 items-center gap-3.5 py-3">
          <Icon aria-hidden size={24} strokeWidth={1.9} className="shrink-0 text-beam-ink" />
          <dt className="min-w-0 flex-1 text-body text-soft">{label}</dt>
          <dd className="numbers m-0 text-title font-semibold">{count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  )
}

function HomeDrives({ homeId }: { homeId: string }) {
  const status = useDriveStatus(homeId)
  const run = useDriveRun(homeId)
  return (
    <Loaded query={status} loading={<Skeleton className="h-52 w-full" />}>
      {(counts) => (
        <>
          <Counts status={counts} />
          {!counts.service && <Notice>{copy.noKey}</Notice>}
          {run.ended === 'down' && <Notice tone="care">{copy.down}</Notice>}
          {run.ended === 'failed' && <Notice tone="stop">{copy.failed}</Notice>}
          {run.running && run.progress ? (
            <Progress label={copy.working} {...run.progress} />
          ) : worthARun(counts) ? (
            <Button size="large" wide busy={run.running} onClick={run.start}>
              {counts.todo > 0 ? copy.workOut : copy.tryAgain}
            </Button>
          ) : (
            counts.service && <p className="m-0 text-body text-soft">{copy.allDone}</p>
          )}
        </>
      )}
    </Loaded>
  )
}

export function DriveSection() {
  const points = useStartPoints()
  return (
    <>
      <p className="m-0 -mt-3 text-body text-soft">{copy.about}</p>
      <Loaded query={points} loading={<Skeleton className="h-52 w-full" />}>
        {({ home }) => home && <HomeDrives key={home.id} homeId={home.id} />}
      </Loaded>
      <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-note text-dim">
        {copy.credit.map(({ text, url }) => (
          <a key={url} href={url} rel="noreferrer" className="py-1 text-soft underline decoration-line underline-offset-4">
            {text}
          </a>
        ))}
      </p>
    </>
  )
}
