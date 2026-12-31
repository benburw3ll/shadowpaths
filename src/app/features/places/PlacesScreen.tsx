// The place list: a search, chips that narrow it, one line of counts, and the places.
import { CircleCheck, CircleDashed, Footprints, Layers2, ListFilter, MapPinOff, type LucideIcon, MapPinned, Plus, SearchX, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import type { PlaceState } from '../../../shared/contracts/core.ts'
import type { PlaceCounts, PlaceRowView } from '../../../shared/contracts/places.ts'
import { sourceName } from '../../../shared/contracts/sources.ts'
import { AccessBadge, AlreadyBeenBadge, Badge, DogsBadge } from '../../ui/Badge.tsx'
import { Button, ButtonLink } from '../../ui/Button.tsx'
import { ListGroup, ListRow } from '../../ui/Card.tsx'
import { Chip, ChipGroup } from '../../ui/Chip.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { PlaceMark, tagIcon } from '../../ui/PlaceMark.tsx'
import { Screen } from '../../ui/Screen.tsx'
import { Sheet } from '../../ui/Sheet.tsx'
import { EmptyState, Failure, Loading } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { NO_FILTERS, type PlaceFilters, usePlaceCounts, usePlaceList, useSettled } from './data.ts'
import { tagWords } from './tags.ts'

const STATE_ICONS: Record<PlaceState, LucideIcon> = { checked: CircleCheck, candidate: CircleDashed, unlocated: MapPinOff, retired: Undo2 }
const STATES: readonly PlaceState[] = ['checked', 'candidate', 'unlocated', 'retired']

/** What the list was narrowed to, so it is the same after a look at one place. In memory only: what was typed may be a name. */
let last: PlaceFilters = NO_FILTERS

const toggled = <T,>(list: readonly T[], item: T): T[] => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item])

export function PlacesScreen() {
  const [filters, setFilters] = useState(last)
  const [choosing, setChoosing] = useState(false)
  const counts = usePlaceCounts()
  const text = useSettled(filters.text)
  const list = usePlaceList({ ...filters, text: text.trim() })

  const change = (changes: Partial<PlaceFilters>) => {
    last = { ...filters, ...changes }
    setFilters(last)
  }
  const places = list.data?.pages.flatMap((page) => page.places) ?? []
  const total = counts.data && counts.data.states.checked + counts.data.states.candidate + counts.data.states.unlocated
  const seeded = counts.data?.sources.some(({ source }) => source === 'seed')
  const nothing = total === 0 && counts.data?.states.retired === 0
  const labels = new Map(counts.data?.tags.map(({ slug, label }) => [slug, label]))

  return (
    <Screen
      title={copy.title}
      width="wide"
      actions={
        <ButtonLink icon={Plus} to="/places/new">
          {copy.add}
        </ButtonLink>
      }
      lead={counts.data && !nothing ? copy.counts(total ?? 0, counts.data.states.checked, counts.data.walked) : undefined}
    >
      {nothing ? (
        <EmptyState
          icon={MapPinned}
          title={copy.noneTitle}
          action={
            <ButtonLink kind="primary" size="large" wide to="/settings#states">
              {copy.noneAction}
            </ButtonLink>
          }
        >
          {copy.noneBody}
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col gap-4">
            <SearchField label={copy.search} placeholder={copy.searchHint} value={filters.text} onChange={(value) => change({ text: value })} />
            <ChipGroup label={copy.show} hideLabel>
              {STATES.map((state) => (
                <Chip key={state} icon={STATE_ICONS[state]} on={filters.states.includes(state)} count={counts.data?.states[state]} onPress={() => change({ states: toggled(filters.states, state) })}>
                  {copy.states[state]}
                </Chip>
              ))}
              <Chip icon={Footprints} on={filters.walked === true} count={counts.data?.walked} onPress={() => change({ walked: filters.walked ? null : true })}>
                {copy.walked}
              </Chip>
              <Chip icon={ListFilter} onPress={() => setChoosing(true)}>
                {copy.kinds}
              </Chip>
              {(filters.doubles || (counts.data?.doubles ?? 0) > 0) && (
                <Chip icon={Layers2} on={filters.doubles} count={counts.data?.doubles} onPress={() => change({ doubles: !filters.doubles })}>
                  {copy.doubles}
                </Chip>
              )}
              {filters.tags.map((slug) => (
                <Chip key={slug} on onPress={() => setChoosing(true)} onRemove={() => change({ tags: toggled(filters.tags, slug) })}>
                  {labels.get(slug) ?? tagWords(slug)}
                </Chip>
              ))}
              {filters.sources.map((source) => (
                <Chip key={source} on onPress={() => setChoosing(true)} onRemove={() => change({ sources: toggled(filters.sources, source) })}>
                  {sourceName(source)}
                </Chip>
              ))}
            </ChipGroup>
          </div>
          {list.isError && !list.data ? (
            <Failure error={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data ? (
            <Loading />
          ) : places.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={copy.noMatchTitle}
              action={
                <Button size="large" wide onClick={() => change(NO_FILTERS)}>
                  {copy.clear}
                </Button>
              }
            >
              {copy.noMatchBody}
            </EmptyState>
          ) : (
            <>
              <ul aria-label={copy.title} className="m-0 grid list-none gap-3 p-0 desk:grid-cols-2 desk:gap-4">
                {places.map((place) => (
                  <PlaceRow key={place.id} place={place} labels={labels} />
                ))}
              </ul>
              {list.hasNextPage && (
                <Button size="large" wide busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  {copy.more}
                </Button>
              )}
            </>
          )}
          {seeded && (
            <ListGroup label={copy.known}>
              <ListRow icon={Footprints} title={copy.known} about={copy.knownAbout} to="/places/seed" />
            </ListGroup>
          )}
        </>
      )}
      {choosing && counts.data && <KindsSheet counts={counts.data} filters={filters} onChange={change} onClose={() => setChoosing(false)} />}
    </Screen>
  )
}

/** A place as a row: what it is, and the two facts that decide a walk. */
function PlaceRow({ place, labels }: { place: PlaceRowView; labels: ReadonlyMap<string, string> }) {
  const { state } = place
  return (
    <li className="min-w-0">
      <Link to={`/places/${place.id}`} className="press glass flex h-full flex-col justify-between gap-3.5 rounded-card p-4 text-ink no-underline desk:p-5">
        <span className="flex items-center gap-4">
          <PlaceMark seed={place.id} tag={place.tags[0]} muted={state === 'retired'} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-lead leading-snug font-semibold [overflow-wrap:anywhere]">{place.name}</span>
            {place.tags.length > 0 && <span className="text-body text-soft">{place.tags.map((slug) => labels.get(slug) ?? tagWords(slug)).join(', ')}</span>}
          </span>
        </span>
        <span className="flex flex-wrap gap-2">
          {state !== 'checked' && <Badge icon={STATE_ICONS[state]}>{copy.states[state]}</Badge>}
          {(state === 'checked' || state === 'candidate') && (
            <>
              <AccessBadge access={place.access} />
              <DogsBadge dogs={place.dogs} />
            </>
          )}
          {place.walked && <AlreadyBeenBadge />}
        </span>
      </Link>
    </li>
  )
}

function KindsSheet({ counts, filters, onChange, onClose }: { counts: PlaceCounts; filters: PlaceFilters; onChange: (changes: Partial<PlaceFilters>) => void; onClose: () => void }) {
  return (
    <Sheet
      open
      onClose={onClose}
      title={copy.kindsTitle}
      actions={
        <Button kind="primary" size="large" wide onClick={onClose}>
          {copy.showThem}
        </Button>
      }
    >
      <ChipGroup label={copy.kind}>
        {counts.tags
          .filter(({ slug, count }) => count > 0 || filters.tags.includes(slug))
          .map(({ slug, label, count }) => (
            <Chip key={slug} icon={tagIcon(slug)} on={filters.tags.includes(slug)} count={count} onPress={() => onChange({ tags: toggled(filters.tags, slug) })}>
              {label}
            </Chip>
          ))}
      </ChipGroup>
      <ChipGroup label={copy.source}>
        {counts.sources.map(({ source, count }) => (
          <Chip key={source} on={filters.sources.includes(source)} count={count} onPress={() => onChange({ sources: toggled(filters.sources, source) })}>
            {sourceName(source)}
          </Chip>
        ))}
      </ChipGroup>
    </Sheet>
  )
}
