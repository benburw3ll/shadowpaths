// Dropping one pin: a line that says what to do next, and the map. No lookup is made.
import type { LatLon } from '../../../shared/contracts/core.ts'
import { type MapPin, MapView, type PinKind } from '../../ui/MapView.tsx'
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
}

/**
 * A pin that does not count yet is not drawn: the map moves to it and asks for the same spot again,
 * and a pin standing there would take that tap.
 */
export function PinDrop({ label, kind = 'place', mapLabel, pin, onPin, others = [], ask = copy.tapMap }: PinDropProps) {
  return (
    <div className="flex flex-col gap-3">
      <p aria-live="polite" className="m-0 px-1 text-lead font-medium">
        {!pin ? ask : pin.close ? copy.gotIt : copy.tapNearer}
      </p>
      <MapView label={mapLabel} size="tall" pins={[...others, ...(pin?.close ? [{ id: 'dropped', kind, lat: pin.lat, lon: pin.lon, label, chosen: true }] : [])]} onDrop={(point, close) => onPin({ ...point, close })} />
    </div>
  )
}
