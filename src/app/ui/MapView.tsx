// The one map. It takes pins, fits itself to them, and can report a dropped pin.
//
//   <MapView label="Example Mill Ruins and its parking" pins={[
//     { id: spot.id, kind: 'parking', lat: spot.lat, lon: spot.lon, label: 'Lot', chosen: true },
//     { id: place.id, kind: 'place', lat, lon, label: place.name, tag: 'ruins', to: `/places/${place.id}` },
//   ]} />
//
// It opens on its pins and never on Home (docs/adr/0005, decision 9), and fetches no tile ahead.
// In development, in tests and with no signal it draws a plain grid, so the pins still show how
// things lie. What matters on it is always in words beside it too.
import { useQuery } from '@tanstack/react-query'
import { clsx } from 'clsx'
import { Minus, Plus } from 'lucide-react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { Suspense, lazy, useState } from 'react'
import { Link } from 'react-router'
import type { LatLon } from '../../shared/contracts/core.ts'
import { MapStyleAnswer } from '../../shared/contracts/start.ts'
import { api } from '../lib/api.ts'
import { uiCopy } from './copy.ts'

export type PinKind = 'place' | 'parking' | 'way-in' | 'start'

export interface MapPin extends LatLon {
  id: string
  kind: PinKind
  /** What it is, in a few words. Shown in a bubble when the pin is pressed. */
  label: string
  /** A second line in the bubble, such as a last rating. */
  note?: string
  /** A place's main tag, for its icon. */
  tag?: string
  /** A path of the app the bubble opens. */
  to?: string
  /** Its bubble is open from the start. Give it to one pin. */
  chosen?: boolean
}

export interface MapViewProps {
  /** What the map shows, for a screen reader. */
  label: string
  pins: readonly MapPin[]
  /**
   * Puts the map in the mode where a tap drops a pin, and reports where. `close` is false while the
   * map is too far out for a tap to mean one spot; it comes nearer with each tap. Hand the point
   * back as a pin to show it.
   */
  onDrop?: (point: LatLon, close: boolean) => void
  /** `card`: a panel in a longer page. `tall`: the map is what the screen is about. */
  size?: 'card' | 'tall'
  /**
   * A point the map goes to, close in: a place that was just found by name. Another object takes it
   * there again. Where the map first opens is still up to its pins.
   */
  lookAt?: LatLon
}

/** What a map is drawn on when the app can't say. */
const NO_ANSWER: MapStyleAnswer = { style_url: null, credit: [], opens_on: [-170, -55, 170, 70] } // box:allow

const load = () => import('./map/MapCanvas.tsx').then(({ MapCanvas }) => ({ default: MapCanvas }))
const MapCanvas = lazy(load)

function ZoomButton({ icon: Icon, label, onClick }: { icon: typeof Plus; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="press flex size-12 items-center justify-center text-ink">
      <Icon aria-hidden size={24} strokeWidth={2.3} />
    </button>
  )
}

export function MapView({ label, pins, onDrop, size = 'card', lookAt }: MapViewProps) {
  const style = useQuery({ queryKey: ['start', 'map-style'], queryFn: () => api(MapStyleAnswer, '/start/map-style'), staleTime: Infinity })
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [look, setLook] = useState<'light' | 'dark'>('dark')
  const [settled, setSettled] = useState(false)
  const [trouble, setTrouble] = useState<'no-style' | 'cannot-draw'>()

  const drawOn = style.data ?? (style.isError ? NO_ANSWER : undefined)
  const words = trouble === 'cannot-draw' ? uiCopy.mapCannotDraw : trouble === 'no-style' || style.isError ? uiCopy.mapNoSignal : undefined
  const real = drawOn?.style_url !== null && trouble === undefined

  return (
    <div role="group" aria-label={label} aria-busy={!settled && trouble !== 'cannot-draw'} className={clsx(look === 'light' && 'map-light', 'map well relative isolate w-full overflow-hidden rounded-card', size === 'tall' ? 'h-[clamp(20rem,54dvh,44rem)]' : 'h-80')}>
      {drawOn && trouble !== 'cannot-draw' && (
        <Suspense fallback={<span aria-hidden className="skeleton block size-full" />}>
          <MapCanvas label={label} pins={pins} onDrop={onDrop} size={size} lookAt={lookAt} drawOn={drawOn} onReady={(ready, itsLook) => {
              setMap(ready)
              setLook(itsLook)
            }} onSettled={setSettled} onNoStyle={() => setTrouble('no-style')} onCannotDraw={() => setTrouble('cannot-draw')} />
        </Suspense>
      )}
      {words && (
        <p role="status" className="glass-sheet absolute right-20 bottom-3 left-3 m-0 rounded-chip px-4 py-2.5 text-note font-medium">
          {words}
        </p>
      )}
      {map && (
        <div className="glass-bar absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-chip [&>button+button]:border-t [&>button+button]:border-line">
          <ZoomButton icon={Plus} label={uiCopy.zoomIn} onClick={() => map.zoomIn()} />
          <ZoomButton icon={Minus} label={uiCopy.zoomOut} onClick={() => map.zoomOut()} />
        </div>
      )}
      {map && real && drawOn && (
        <p className="glass-bar absolute bottom-3 left-3 m-0 flex max-w-[calc(100%-6rem)] flex-wrap gap-x-1.5 rounded-badge px-2.5 py-1.5 text-[0.8125rem] leading-snug">
          {drawOn.credit.map(({ text, url }) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" className="text-soft no-underline hover:underline">
              {text}
            </a>
          ))}
          <Link to="/sources" className="font-semibold text-beam-ink no-underline hover:underline">
            {uiCopy.sources}
          </Link>
        </p>
      )}
    </div>
  )
}
