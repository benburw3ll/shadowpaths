// Which place was it? One box to type in: the places it may mean, and "Somewhere new" under them.
import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { NewWalkPlace, WalkPlace } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { ListGroup, ListRow } from '../../ui/Card.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Failure } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { usePlaceSearch } from './data.ts'

const LONGEST_NAME = 120

function PlaceRow({ place, onPick }: { place: WalkPlace; onPick: (place: WalkPlace) => void }) {
  return <ListRow mark={<PlaceMark seed={place.id} tag={place.tag ?? undefined} />} title={place.name} about={place.walks > 0 ? copy.beenBefore(place.walks) : copy.neverWalked} onPress={() => onPick(place)} />
}

interface WherePickerProps {
  /** The place the owner chose from their picks. It is offered before anything is typed. */
  chosen: WalkPlace | null
  onPick: (place: WalkPlace) => void
  onNew: (place: NewWalkPlace) => void
}

export function WherePicker({ chosen, onPick, onNew }: WherePickerProps) {
  const [text, setText] = useState('')
  const name = text.trim().slice(0, LONGEST_NAME)
  const search = usePlaceSearch(name)
  const found = name === '' ? [] : (search.data?.places ?? [])
  const addNew = () => onNew({ id: newId(), name, at: null })
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <SearchField label={copy.searchPlaces} value={text} onChange={setText} />
        {name === '' && <p className="m-0 px-1 text-body text-soft">{copy.searchHint}</p>}
      </div>
      {name === '' && chosen && (
        <section className="flex flex-col gap-3">
          <h2 className="m-0 px-1 text-body font-semibold text-dim">{copy.chosenPick}</h2>
          <ListGroup>
            <PlaceRow place={chosen} onPick={onPick} />
          </ListGroup>
        </section>
      )}
      {found.length > 0 && (
        <ListGroup label={copy.matches}>
          {found.map((place) => (
            <PlaceRow key={place.id} place={place} onPick={onPick} />
          ))}
        </ListGroup>
      )}
      {name !== '' && search.isError && <Failure error={search.error} onRetry={() => void search.refetch()} />}
      {name !== '' && (search.isFetched || found.length > 0) && !search.isError && (
        <ListGroup>
          <ListRow icon={Plus} title={copy.somewhereNew(name)} about={copy.somewhereNewAbout} onPress={addNew} />
        </ListGroup>
      )}
    </div>
  )
}
