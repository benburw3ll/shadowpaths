// Finding a real place or address as it is typed (docs/adr/0010): a list under the box that is
// typed in, and one tap takes the thing itself, with where it is. Every screen that asks where
// something is uses it:
//
//   <MapMatches text={name} onPick={(found) => setPin({ lat: found.lat, lon: found.lon, close: true })} />
//   <MapFinder start={place.name} onPick={...} />   // with a search box of its own
//   <MapMatches text={address} addressesOnly onPick={...} />   // a start point: exact addresses only
//
// The words typed for a place go from this device to the map's search. A start point's address
// never does (docs/adr/0011).
import { House, type LucideIcon, MapPin, Signpost } from 'lucide-react'
import { useState } from 'react'
import type { Suggestion, SuggestionKind } from '../../../shared/contracts/start.ts'
import { ListGroup, ListRow } from '../../ui/Card.tsx'
import { SearchField } from '../../ui/Field.tsx'
import { copy } from './copy.ts'
import { useSuggestions } from './data.ts'

const ICONS: Record<SuggestionKind, LucideIcon> = { place: MapPin, address: House, area: Signpost }

export interface MapMatchesProps {
  /** What is typed so far, in a box of the screen's own. */
  text: string
  onPick: (found: Suggestion) => void
  /** Places of the list the screen shows already, by id. A match that is one of them is left out. */
  shown?: readonly string[]
  /** What to say when the map has nothing by those words. Left out, nothing is said. */
  none?: string
  /** The list sits in a card. */
  inset?: boolean
  /** A few words over the list, where it is one of several. */
  title?: string
  /**
   * The box holds a start point's address: exact addresses are listed once the words read like
   * one, and the map's search is never asked (docs/adr/0011).
   */
  addressesOnly?: boolean
}

/** The rows. It draws nothing until there is something to say. */
export function MapMatches({ text, onPick, shown = [], none, inset, title, addressesOnly }: MapMatchesProps) {
  const { matches, answered, failed } = useSuggestions(text, { addressesOnly })
  const rows = matches.filter((found) => !found.known || !shown.includes(found.known.id))
  return (
    <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
      {rows.length > 0 && title && <h2 className="m-0 px-1 text-body font-semibold text-dim">{title}</h2>}
      {rows.length > 0 && (
        <ListGroup label={copy.onTheMap} inset={inset}>
          {rows.map((found) => (
            <ListRow key={found.id} icon={ICONS[found.kind]} title={found.name} about={found.known ? copy.inYourPlaces(found.about) : found.about || undefined} onPress={() => onPick(found)} />
          ))}
        </ListGroup>
      )}
      {failed ? <p className="m-0 px-1 text-body text-soft">{failed.message}</p> : answered && rows.length === 0 && none && <p className="m-0 px-1 text-body text-soft">{none}</p>}
    </div>
  )
}

export interface MapFinderProps {
  /** For the search box. */
  label: string
  /** The words it starts with, such as the name of the place being put on the map. */
  start?: string
  onPick: (found: Suggestion) => void
  none?: string
}

/** A search box with its list. The list folds away once one is taken, and comes back with the next letter. */
export function MapFinder({ label, start = '', onPick, none = copy.noneOnMap }: MapFinderProps) {
  const [text, setText] = useState(start)
  const [taken, setTaken] = useState<string>()
  return (
    <div className="flex flex-col gap-3">
      <SearchField label={label} value={text} onChange={setText} />
      {text.trim() !== taken && (
        <MapMatches
          text={text}
          none={none}
          onPick={(found) => {
            setTaken(text.trim())
            onPick(found)
          }}
        />
      )}
    </div>
  )
}
