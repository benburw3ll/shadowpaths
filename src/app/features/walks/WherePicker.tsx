// Which place was it? One box to type in. Under it: the places of the list it may mean, the real
// things the map has by those words (docs/adr/0010), and "Somewhere new" for what the map lacks.
import { Plus } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { Suggestion } from '../../../shared/contracts/start.ts'
import type { NewWalkPlace, WalkPlace } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { ListGroup, ListRow, Notice } from '../../ui/Card.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Failure } from '../../ui/States.tsx'
import { MapMatches } from '../start/OnTheMap.tsx'
import { copy } from './copy.ts'
import { useOpenPlace, usePlaceSearch } from './data.ts'

const LONGEST_NAME = 120

function PlaceRow({ place, onPick }: { place: WalkPlace; onPick: (place: WalkPlace) => void }) {
  return <ListRow mark={<PlaceMark seed={place.id} tag={place.tag ?? undefined} />} title={place.name} about={place.walks > 0 ? copy.beenBefore(place.walks) : copy.neverWalked} onPress={() => onPick(place)} />
}

/** One kind of answer, under its own few words. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 px-1 text-body font-semibold text-dim">{title}</h2>
      {children}
    </section>
  )
}

interface WherePickerProps {
  /** The place the owner chose from their picks. It is offered before anything is typed. */
  chosen: WalkPlace | null
  onPick: (place: WalkPlace) => void
  /** A new place, and where the map says it is when it was found there. */
  onNew: (place: NewWalkPlace, where?: string) => void
}

export function WherePicker({ chosen, onPick, onNew }: WherePickerProps) {
  const [text, setText] = useState('')
  const name = text.trim().slice(0, LONGEST_NAME)
  const search = usePlaceSearch(name)
  const open = useOpenPlace()
  const found = name === '' ? [] : (search.data?.places ?? [])
  const addNew = () => onNew({ id: newId(), name, at: null })
  // What the map has is either a place of the list already, or a new one that comes with its point.
  const take = (match: Suggestion) => {
    if (match.known) open.mutate(match.known.id, { onSuccess: onPick })
    else onNew({ id: newId(), name: match.name.slice(0, LONGEST_NAME), at: { lat: match.lat, lon: match.lon } }, match.about)
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <SearchField label={copy.searchPlaces} value={text} onChange={setText} />
        {name === '' && <p className="m-0 px-1 text-body text-soft">{copy.searchHint}</p>}
      </div>
      {name === '' && chosen && (
        <Part title={copy.chosenPick}>
          <ListGroup>
            <PlaceRow place={chosen} onPick={onPick} />
          </ListGroup>
        </Part>
      )}
      {found.length > 0 && (
        <Part title={copy.yourPlaces}>
          <ListGroup label={copy.matches}>
            {found.map((place) => (
              <PlaceRow key={place.id} place={place} onPick={onPick} />
            ))}
          </ListGroup>
        </Part>
      )}
      {name !== '' && search.isError && <Failure error={search.error} onRetry={() => void search.refetch()} />}
      {name !== '' && <MapMatches text={name} title={copy.onTheMap} shown={found.map((place) => place.id)} onPick={take} />}
      {name !== '' && open.isError && <Notice tone="stop">{open.error.message}</Notice>}
      {name !== '' && (search.isFetched || found.length > 0) && !search.isError && (
        <ListGroup>
          <ListRow icon={Plus} title={copy.somewhereNew(name)} about={copy.somewhereNewAbout} onPress={addNew} />
        </ListGroup>
      )}
    </div>
  )
}
