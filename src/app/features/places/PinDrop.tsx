// Dropping one pin: a line that says what to do next, and the map. With `find` a search of the map
// sits over it, and what is found there takes the pin (docs/adr/0010). Without it no lookup is made.
import { useState } from 'react'
import type { LatLon } from '../../../shared/contracts/core.ts'
import { type MapPin, MapView, type PinKind } from '../../ui/MapView.tsx'
import { MapFinder } from '../start/OnTheMap.tsx'
import { copy } from './copy.ts'

/** Where a pin was dropped. It counts once the map was near enough for a tap to mean one spot. */
export type DroppedPin = LatLon & { close: boolean }

export interface PinDropProps {
  /** What the pin stands for, in its bubble. */
  label: string
  kind?: PinKind
  /** For a screen reader. */
  mapLabel: string
  pin: DroppedPin | null
  onPin: (pin: DroppedPin) => void
  /** What is there already, such as the place whose parking is being added. */
  others?: readonly MapPin[]
  /** What to say before the first tap. */
  ask?: string
  /** Offers a search of the map over it, starting from these words. */
  find?: string
  /** Where the map should go, such as a place the screen found by its own search. */
  lookAt?: LatLon
}

/** A pin that does not count yet is not drawn: the map moves to it and asks for the same spot again. */
export function PinDrop({ label, kind = 'place', mapLabel, pin, onPin, others = [], ask = copy.tapMap, find, lookAt }: PinDropProps) {
  const [found, setFound] = useState<LatLon>()
  return (
    <div className="flex flex-col gap-3">
      {find !== undefined && (
        <MapFinder
          label={copy.findOnMap}
          start={find}
          onPick={({ lat, lon }) => {
            setFound({ lat, lon })
            onPin({ lat, lon, close: true })
          }}
        />
      )}
      <p aria-live="polite" className="m-0 px-1 text-lead font-medium">
        {!pin ? ask : pin.close ? copy.gotIt : copy.tapNearer}
      </p>
      <MapView label={mapLabel} size="tall" pins={[...others, ...(pin?.close ? [{ id: 'dropped', kind, lat: pin.lat, lon: pin.lon, label, chosen: true }] : [])]} onDrop={(point, close) => onPin({ ...point, close })} lookAt={found ?? lookAt} />
    </div>
  )
}
