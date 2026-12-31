// One pin on the map: its face, and a bubble with its words once it is pressed.
import { clsx } from 'clsx'
import { ChevronRight, CircleParking, DoorOpen, House, type LucideIcon, MapPin as MapPinIcon } from 'lucide-react'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { createElement, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import type { MapPin, PinKind } from '../MapView.tsx'
import { tagIcon } from '../PlaceMark.tsx'

const icons: Record<PinKind, LucideIcon> = { place: MapPinIcon, parking: CircleParking, 'way-in': DoorOpen, start: House }

/** Told apart by shape as well as by colour: a place is a drop, a parking spot a square sign. */
const faces: Record<PinKind, string> = {
  place: 'size-12 rounded-full bg-linear-to-b from-[#5cb2ff] to-[#1560e8] text-white shadow-[inset_0_1px_0_rgb(255_255_255/.6),0_0_0_2.5px_rgb(255_255_255/.92),0_8px_22px_rgb(0_8_40/.6)]',
  parking: 'size-11 rounded-[0.8rem] bg-white text-[#0f55d6] shadow-[0_0_0_2.5px_#1560e8,0_8px_22px_rgb(0_8_40/.6)]',
  'way-in': 'size-9 rounded-full bg-[#0c2a66] text-[#bfe3ff] shadow-[0_0_0_2px_#8fcbff,0_6px_16px_rgb(0_8_40/.55)]',
  start: 'size-12 rounded-full bg-[#071b48] text-white shadow-[0_0_0_3px_#5cb2ff,0_0_26px_6px_rgb(60_150_255/.55)]',
}

const tails: Record<PinKind, string> = { place: 'bg-white', parking: 'bg-[#1560e8]', 'way-in': 'bg-[#8fcbff]', start: 'bg-[#5cb2ff]' }

function Bubble({ pin }: { pin: MapPin }) {
  const words = (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="text-body leading-snug font-semibold [overflow-wrap:anywhere]">{pin.label}</span>
        {pin.note && <span className="text-note leading-snug text-soft">{pin.note}</span>}
      </span>
      {pin.to && <ChevronRight aria-hidden size={22} className="-mr-1 shrink-0 text-beam-ink" />}
    </>
  )
  const look = 'glass-sheet absolute bottom-full left-1/2 mb-2.5 flex w-max max-w-60 min-h-11 -translate-x-1/2 items-center gap-2 rounded-chip px-4 py-2 text-left text-ink no-underline'
  return pin.to ? (
    <Link to={pin.to} className={clsx(look, 'press')} onClick={(event) => event.stopPropagation()}>
      {words}
    </Link>
  ) : (
    <span className={look}>{words}</span>
  )
}

export function Pin({ map, pin, open, onPress }: { map: MapLibreMap; pin: MapPin; open: boolean; onPress: () => void }) {
  const [element] = useState(() => document.createElement('div'))
  const { lat, lon } = pin

  useEffect(() => {
    const marker = new Marker({ element, anchor: 'bottom' }).setLngLat([lon, lat]).addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, element, lat, lon])

  return createPortal(
    <div data-pin={pin.kind} className="relative flex flex-col items-center font-sans">
      {open && <Bubble pin={pin} />}
      <button
        type="button"
        aria-label={pin.note ? `${pin.label}, ${pin.note}` : pin.label}
        aria-expanded={open}
        onClick={(event) => {
          // A tap goes on to the map, which may be taking a pin. A key press has no point to give it.
          if (event.detail === 0) event.stopPropagation()
          onPress()
        }}
        className="press flex min-h-12 min-w-12 flex-col items-center justify-end"
      >
        <span className={clsx('flex items-center justify-center transition-transform duration-200', faces[pin.kind], open && 'scale-110')}>
          {createElement(pin.tag ? tagIcon(pin.tag) : icons[pin.kind], { size: pin.kind === 'way-in' ? 19 : 26, strokeWidth: 2.2, 'aria-hidden': true })}
        </span>
        <span aria-hidden className={clsx('mt-0.5 h-2.5 w-1 rounded-full', tails[pin.kind])} />
      </button>
    </div>,
    element,
  )
}
