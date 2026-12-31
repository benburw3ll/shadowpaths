// Finding one place by part of its name, to pick it: which place a walk was, which place this one
// turned out to be.
import type { PlaceRowView } from '../../../shared/contracts/places.ts'
import { useState } from 'react'
import { ListGroup, ListRow } from '../../ui/Card.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { PlaceMark } from '../../ui/PlaceMark.tsx'
import { Failure } from '../../ui/States.tsx'
import { copy } from './copy.ts'
import { useFindPlaces, useSettled } from './data.ts'
import { tagWords } from './tags.ts'

export function PlaceFinder({ onPick, except }: { onPick: (place: PlaceRowView) => void; /** A place that can't be the answer. */ except?: string }) {
  const [text, setText] = useState('')
  const found = useFindPlaces(useSettled(text))
  const places = text.trim() === '' ? [] : (found.data?.places.filter((place) => place.id !== except) ?? [])
  return (
    <div className="flex flex-col gap-4">
      <SearchField label={copy.find} placeholder={copy.findHint} value={text} onChange={setText} />
      {found.isError && text.trim() !== '' && <Failure error={found.error} onRetry={() => void found.refetch()} />}
      <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
        {text.trim() !== '' && found.data && places.length === 0 && <p className="m-0 px-1 text-body text-soft">{copy.findNone}</p>}
        {places.length > 0 && (
          <ListGroup label={copy.find}>
            {places.map((place) => (
              <ListRow key={place.id} mark={<PlaceMark seed={place.id} tag={place.tags[0]} />} title={place.name} about={place.tags.map(tagWords).join(', ') || undefined} onPress={() => onPick(place)} />
            ))}
          </ListGroup>
        )}
        {places.length > 0 && found.data?.next && <p className="m-0 px-1 text-note text-dim">{copy.findMore}</p>}
      </div>
    </div>
  )
}
