// Every walk, read back: the list, newest first, and the walked places on a map. One pane that
// switches on a phone, side by side where there is room.
import { clsx } from 'clsx'
import { Footprints } from 'lucide-react'
import { type ReactNode, useState, useSyncExternalStore } from 'react'
import type { Rating } from '../../../shared/contracts/core.ts'
import type { WalkInList, WalkedPlace } from '../../../shared/contracts/walks.ts'
import { dayName, todayHere } from '../../lib/format.ts'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { Card, ListGroup, ListRow } from '../../ui/Card.tsx'
import { type MapPin, MapView } from '../../ui/MapView.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Screen, Tabs } from '../../ui/Screen.tsx'
import { EmptyState, Loaded } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { useWalkList, useWalkMap } from './data.ts'
import { ratingIcons } from './RatingSlabs.tsx'

/** The width at which the tabs move to the side, as in app.css (`desk`). */
const roomy = () => window.matchMedia('(min-width: 60rem)')
const watchRoom = (changed: () => void) => {
  const room = roomy()
  room.addEventListener('change', changed)
  return () => room.removeEventListener('change', changed)
}

export function Log() {
  const list = useWalkList()
  const sideBySide = useSyncExternalStore(watchRoom, () => roomy().matches)
  const [tab, setTab] = useState<'list' | 'map'>('list')
  const counts = list.data?.pages[0]?.counts
  const empty = counts?.walks === 0
  const logOne = (wide?: boolean) => (
    <ButtonLink to="/walks/new" kind="primary" size="large" wide={wide} icon={Footprints}>
      {copy.logOne}
    </ButtonLink>
  )
  if (empty) {
    return (
      <Screen title={copy.logTitle}>
        <EmptyState icon={Footprints} title={copy.noWalks} action={logOne(true)}>
          {copy.noWalksAbout}
        </EmptyState>
      </Screen>
    )
  }
  return (
    <Screen
      title={copy.logTitle}
      lead={counts && copy.counts(counts.walks, counts.places)}
      width="wide"
      actions={sideBySide && logOne()}
      bottom={!sideBySide && logOne(true)}
    >
      <Loaded query={list}>
        {({ pages }) => {
          const walks = (
            <>
              <WalkRows walks={pages.flatMap((page) => page.walks)} />
              {list.hasNextPage && (
                <Button wide size="large" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {copy.older}
                </Button>
              )}
            </>
          )
          return sideBySide ? (
            <div className="grid grid-cols-2 items-start gap-8">
              <div className="flex flex-col gap-7">{walks}</div>
              <div className="sticky top-8">
                <WalkedMap />
              </div>
            </div>
          ) : (
            <Tabs
              label={copy.logTitle}
              tabs={[
                { value: 'list', label: copy.listTab },
                { value: 'map', label: copy.mapTab },
              ]}
              value={tab}
              onChange={setTab}
            >
              {tab === 'list' ? <div className="flex flex-col gap-7">{walks}</div> : <WalkedMap />}
            </Tabs>
          )
        }}
      </Loaded>
    </Screen>
  )
}

/** The month a day is in: "December", with its year when it is not this one. */
function monthName(day: string): string {
  const [year = '', month = ''] = day.split('-')
  return new Intl.DateTimeFormat(undefined, { month: 'long', ...(year === todayHere().slice(0, 4) ? {} : { year: 'numeric' }) }).format(new Date(Number(year), Number(month) - 1, 15))
}

function WalkRows({ walks }: { walks: readonly WalkInList[] }) {
  // The list comes in order, so each month is one run of it.
  const months = new Map<string, WalkInList[]>()
  for (const walk of walks) {
    const month = walk.walked_on === null ? copy.beforeTheApp : monthName(walk.walked_on)
    months.set(month, [...(months.get(month) ?? []), walk])
  }
  return [...months].map(([month, those]) => (
    <section key={month} className="flex flex-col gap-3">
      <h2 className="wide m-0 px-1 text-title font-semibold">{month}</h2>
      <ListGroup label={month}>
        {those.map((walk) => (
          <WalkRow key={walk.id} walk={walk} />
        ))}
      </ListGroup>
    </section>
  ))
}

function WalkRow({ walk }: { walk: WalkInList }) {
  const { place } = walk
  const day = walk.walked_on === null ? null : dayName(walk.walked_on)
  return (
    <ListRow
      to={`/walks/${walk.id}`}
      mark={<PlaceMark seed={place?.id ?? walk.id} tag={place?.tag ?? undefined} muted={!place || place.state === 'retired'} />}
      title={place?.name ?? copy.notIdentified}
      about={[day, place ? !place.on_map && copy.notOnMap : walk.memo].filter(Boolean).join(', ') || undefined}
      end={walk.rating && <RatingMark rating={walk.rating} />}
    />
  )
}

/** A rating as its sign alone, for a row. */
function RatingMark({ rating }: { rating: Rating }): ReactNode {
  const Icon = ratingIcons[rating]
  return <Icon role="img" aria-label={copy.ratingShort[rating]} size={27} strokeWidth={2} fill={rating === 'loved' ? 'currentColor' : 'none'} fillOpacity={0.3} className={clsx(rating === 'never-again' ? 'text-stop' : rating === 'loved' ? 'text-beam-ink' : 'text-soft')} />
}

const pinOf = (place: WalkedPlace): MapPin => ({
  id: place.id,
  kind: 'place',
  lat: place.lat,
  lon: place.lon,
  label: place.name,
  note: [place.last_rating && copy.ratingShort[place.last_rating], copy.walks(place.walks)].filter(Boolean).join(', '),
  tag: place.tag ?? undefined,
  to: `/walks/${place.last_walk_id}`,
})

function WalkedMap() {
  const map = useWalkMap()
  return (
    <Loaded query={map} loading={<span aria-hidden className="skeleton block h-[clamp(20rem,54dvh,44rem)] w-full rounded-card" />}>
      {({ places }) =>
        places.length > 0 ? (
          <MapView label={copy.mapLabel} pins={places.map(pinOf)} size="tall" />
        ) : (
          <Card>
            <p className="m-0 text-lead text-soft">{copy.nothingOnMap}</p>
          </Card>
        )
      }
    </Loaded>
  )
}
