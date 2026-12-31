// The places the owner already knew: one row each, to tick, rate and put on the map, and the walks
// that no place is known for.
import { CircleCheckBig, FileQuestion, Link2 } from 'lucide-react'
import { useState } from 'react'
import { type SeedPlace, type WalkWithoutPlace, isSettled } from '../../../shared/contracts/seed.ts'
import { dayName } from '../../lib/format.ts'
import { Badge } from '../../ui/Badge.tsx'
import { Button } from '../../ui/Button.tsx'
import { Card, Progress } from '../../ui/Card.tsx'
import { Segmented } from '../../ui/Choice.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { ConfirmSheet } from '../../ui/Sheet.tsx'
import { EmptyState, Loaded } from '../../ui/States.tsx'
import { useToast } from '../../ui/Toast.tsx'
import { copy } from './copy.ts'
import { useSeedPlaces, useSetWalked, useWalksWithoutPlace } from './data.ts'
import { RATINGS, SeedRow } from './SeedRow.tsx'
import { AttachSheet, MatchSheet, PinSheet } from './sheets.tsx'

type View = 'open' | 'all' | 'walks'

/** What is open over the list. */
type Open = { what: 'match' | 'pin' | 'never'; seed: SeedPlace } | { what: 'attach'; walk: WalkWithoutPlace } | null

const LIST = 'm-0 grid list-none items-start gap-4 p-0 desk:grid-cols-2 desk:gap-5'

export function SeedScreen() {
  const places = useSeedPlaces()
  const walks = useWalksWithoutPlace()
  return (
    <Screen title={copy.title} lead={copy.lead} back="/settings" width="wide">
      <Loaded query={places}>{({ places: seeds }) => <Loaded query={walks}>{(answer) => (seeds.length + answer.walks.length === 0 ? <EmptyState icon={FileQuestion} title={copy.emptyTitle}>{copy.emptyBody}</EmptyState> : <Review seeds={seeds} walks={answer.walks} />)}</Loaded>}</Loaded>
    </Screen>
  )
}

function Review({ seeds, walks }: { seeds: readonly SeedPlace[]; walks: readonly WalkWithoutPlace[] }) {
  const [view, setView] = useState<View>('open')
  /** What was changed while this view shows. It stays under the thumb until the view changes. */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const [open, setOpen] = useState<Open>(null)
  const set = useSetWalked()
  const toast = useToast()

  const settled = seeds.filter(isSettled).length
  const shown = view === 'all' ? seeds : seeds.filter((seed) => !isSettled(seed) || touched.has(seed.ref))
  const show = (next: View) => {
    setTouched(new Set())
    setView(next)
  }
  const touch = (seed: SeedPlace) => setTouched((before) => new Set(before).add(seed.ref))
  const failed = { onError: (error: Error) => toast({ text: error.message, tone: 'problem' }) }

  const tick = (seed: SeedPlace, walked: boolean) => {
    touch(seed)
    set.mutate({ placeId: seed.place.id, walked }, failed)
    const before = seed.tick
    if (!walked && before) toast({ text: copy.unticked, onUndo: () => set.mutate({ placeId: seed.place.id, walked: true, ...before }, failed) })
  }

  return (
    <>
      <div className="flex max-w-2xl flex-col gap-5">
        <div className="px-1">
          <Progress label={copy.settled} done={settled} of={seeds.length} />
        </div>
        <Segmented
          label={copy.show}
          hideLabel
          value={view}
          onChange={show}
          options={[
            { value: 'open', label: copy.toSettle },
            { value: 'all', label: copy.all },
            { value: 'walks', label: walks.length > 0 ? `${copy.noPlace} (${walks.length})` : copy.noPlace },
          ]}
        />
      </div>
      {view === 'walks' ? (
        <WalkList walks={walks} onAttach={(walk) => setOpen({ what: 'attach', walk })} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={CircleCheckBig}
          title={copy.doneTitle}
          action={
            <Button size="large" wide onClick={() => show('all')}>
              {copy.showAll}
            </Button>
          }
        >
          {copy.doneBody}
        </EmptyState>
      ) : (
        <ul aria-label={copy.title} className={LIST}>
          {shown.map((seed) => (
            <SeedRow
              key={seed.ref}
              seed={seed}
              onTick={(walked) => tick(seed, walked)}
              onRate={(rating) => {
                if (rating === 'never-again') return setOpen({ what: 'never', seed })
                touch(seed)
                set.mutate({ placeId: seed.place.id, walked: true, rating }, failed)
              }}
              onMatch={() => setOpen({ what: 'match', seed })}
              onPin={() => {
                touch(seed)
                setOpen({ what: 'pin', seed })
              }}
            />
          ))}
        </ul>
      )}
      {open?.what === 'match' && <MatchSheet seed={open.seed} onClose={() => setOpen(null)} />}
      {open?.what === 'pin' && <PinSheet seed={open.seed} onClose={() => setOpen(null)} />}
      {open?.what === 'attach' && <AttachSheet walk={open.walk} onClose={() => setOpen(null)} />}
      {open?.what === 'never' && (
        <ConfirmSheet
          open
          danger
          title={copy.neverTitle(open.seed.name)}
          confirm={copy.neverYes}
          onClose={() => setOpen(null)}
          onConfirm={() => {
            touch(open.seed)
            set.mutate({ placeId: open.seed.place.id, walked: true, rating: 'never-again' }, failed)
            setOpen(null)
          }}
        >
          {copy.neverBody}
        </ConfirmSheet>
      )}
    </>
  )
}

function WalkList({ walks, onAttach }: { walks: readonly WalkWithoutPlace[]; onAttach: (walk: WalkWithoutPlace) => void }) {
  if (walks.length === 0) return <EmptyState icon={CircleCheckBig} title={copy.walksEmpty} />
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 px-1 text-body text-soft">{copy.walksLead}</p>
      <ul aria-label={copy.noPlace} className={LIST}>
        {walks.map((walk) => {
          const rating = RATINGS.find(({ value }) => value === walk.rating)
          return (
            <Card key={walk.id} as="li">
              <p className="m-0 text-lead font-semibold [overflow-wrap:anywhere]">{walk.memo}</p>
              {(walk.walked_on ?? rating) && (
                <div className="flex flex-wrap gap-2">
                  {walk.walked_on && <Badge>{dayName(walk.walked_on)}</Badge>}
                  {rating && (
                    <Badge icon={rating.icon} tone="beam">
                      {copy.ratings[rating.value]}
                    </Badge>
                  )}
                </div>
              )}
              <Button wide icon={Link2} onClick={() => onAttach(walk)}>
                {copy.attach}
              </Button>
            </Card>
          )
        })}
      </ul>
    </div>
  )
}
