// The map itself, on MapLibre GL JS (docs/adr/0005, decision 5). Loaded on demand by MapView, since
// the library is larger than the rest of the app: import `MapView`, never this.
import { type GeoJSONSource, type LngLat, Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { MapStyleAnswer } from '../../../shared/contracts/start.ts'
import type { MapPin, MapViewProps } from '../MapView.tsx'
import { GRID_SOURCE, gridLines, gridStyle } from './grid.ts'
import { Pin } from './Pin.tsx'

setWorkerUrl(workerUrl)

/** How far in a tap means one address and not a neighbourhood. */
const CLOSE_ZOOM = 13
/** A tap from further out brings the map this much nearer, so a thumb alone gets there. */
const NEARER_BY = 4
/** How close the map goes to a point that was found by name: a tap there means one spot. */
const FOUND_ZOOM = 15

export interface MapCanvasProps extends Pick<MapViewProps, 'label' | 'pins' | 'onDrop' | 'size' | 'lookAt'> {
  drawOn: MapStyleAnswer
  /** The map as it can be steered, once it is drawn. */
  onReady: (map: MapLibreMap, look: 'light' | 'dark') => void
  /** Everything on it is drawn, or it has more to draw. */
  onSettled: (settled: boolean) => void
  /** The real style could not be reached, so the pins stand on the grid. */
  onNoStyle: () => void
  /** This device can't draw a map at all. */
  onCannotDraw: () => void
}

/** Whether a style is drawn for daylight, by the colour of its paper. The browser reads the colour. */
function lookOf(map: MapLibreMap): 'light' | 'dark' {
  const paper = map.getStyle().layers.find((layer) => layer.type === 'background')
  const colour: unknown = paper && map.getPaintProperty(paper.id, 'background-color')
  if (typeof colour !== 'string') return paper ? 'light' : 'dark'
  const pen = document.createElement('canvas').getContext('2d')
  if (!pen) return 'light'
  pen.fillStyle = colour
  pen.fillRect(0, 0, 1, 1)
  const [r = 255, g = 255, b = 255] = pen.getImageData(0, 0, 1, 1).data
  return r * 0.3 + g * 0.59 + b * 0.11 > 128 ? 'light' : 'dark'
}

function around(pins: readonly MapPin[]): [number, number, number, number] | undefined {
  if (pins.length === 0) return undefined
  const lats = pins.map((pin) => pin.lat)
  const lons = pins.map((pin) => pin.lon)
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
}

// Room for a pin's own height, and for the bubble above it.
const FIT = { padding: { top: 104, bottom: 48, left: 56, right: 72 }, maxZoom: 15 }

export function MapCanvas({ label, pins, onDrop, size, lookAt, drawOn, onReady, onSettled, onNoStyle, onCannotDraw }: MapCanvasProps) {
  const holder = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [pressed, setPressed] = useState<string | null>()
  const styleUrl = drawOn.style_url

  const opensOn = useEffectEvent(() => {
    const bounds = around(pins)
    return bounds ? { bounds, fitBoundsOptions: FIT } : { bounds: drawOn.opens_on, fitBoundsOptions: { padding: 4 } }
  })
  const ready = useEffectEvent(onReady)
  const settled = useEffectEvent(onSettled)
  const noStyle = useEffectEvent(onNoStyle)
  const cannotDraw = useEffectEvent(onCannotDraw)

  useEffect(() => {
    if (!holder.current) return
    let made: MapLibreMap
    try {
      made = new MapLibreMap({
        container: holder.current,
        style: styleUrl ?? gridStyle,
        ...opensOn(),
        attributionControl: false,
        // A map inside a longer page takes two fingers, so one thumb still scrolls the page.
        cooperativeGestures: size !== 'tall',
        dragRotate: false,
        touchPitch: false,
        maxZoom: 18,
        locale: { 'Map.Title': label },
      })
    } catch {
      cannotDraw()
      return
    }
    made.touchZoomRotate.disableRotation()
    made.keyboard.disableRotation()

    let styled = false
    let fellBack = false
    const drawGrid = () => {
      const [[west, south], [east, north]] = made.getBounds().toArray() as [[number, number], [number, number]]
      made.getSource<GeoJSONSource>(GRID_SOURCE)?.setData(gridLines([west, south, east, north], made.getZoom()))
    }
    made.on('moveend', () => {
      if (styled) drawGrid()
    })
    made.on('idle', () => settled(true))
    made.on('movestart', () => settled(false))
    made.on('style.load', () => {
      styled = true
      drawGrid()
      setMap(made)
      ready(made, lookOf(made))
    })
    // A tile that does not come is a hole in the map. A style that does not come is no map.
    made.on('error', () => {
      if (styled || fellBack) return
      fellBack = true
      made.setStyle(gridStyle)
      noStyle()
    })
    return () => {
      setMap(null)
      made.remove()
    }
  }, [styleUrl, size, label])

  // Shows every pin again when there is another set of them. While a pin is being dropped the map
  // stays where the thumb left it.
  const dropping = onDrop !== undefined
  const which = pins.map((pin) => pin.id).join(' ')
  const fit = useEffectEvent((to: MapLibreMap) => {
    const bounds = around(pins)
    if (bounds && !dropping) to.fitBounds(bounds, { ...FIT, duration: 500 })
  })
  useEffect(() => {
    if (map) fit(map)
  }, [map, which])

  // A point found by name: the map goes there, even while a pin is being dropped. It goes at once:
  // a tap on the way would land too far out to count, and the way there is tiles nobody looks at.
  useEffect(() => {
    if (map && lookAt) map.jumpTo({ center: [lookAt.lon, lookAt.lat], zoom: Math.max(map.getZoom(), FOUND_ZOOM) })
  }, [map, lookAt])

  const drop = useEffectEvent((on: MapLibreMap, at: LngLat) => {
    const zoom = on.getZoom()
    const close = zoom >= CLOSE_ZOOM
    if (!close) on.easeTo({ center: at, zoom: Math.min(zoom + NEARER_BY, CLOSE_ZOOM + 1) })
    // The map goes on past the date line, where its longitudes run over 180.
    const { lat, lng } = at.wrap()
    const digits = 6
    onDrop?.({ lat: Number(lat.toFixed(digits)), lon: Number(lng.toFixed(digits)) }, close)
  })
  useEffect(() => {
    if (!map || !dropping) return
    const canvas = map.getCanvas()
    canvas.style.cursor = 'crosshair'
    const tapped = map.on('click', (event) => drop(map, event.lngLat))
    const typed = (event: KeyboardEvent) => {
      if (event.key === 'Enter') drop(map, map.getCenter())
    }
    canvas.addEventListener('keydown', typed)
    return () => {
      canvas.style.cursor = ''
      canvas.removeEventListener('keydown', typed)
      tapped.unsubscribe()
    }
  }, [map, dropping])

  // Until one is pressed, the chosen pin says its words, or the only one.
  const open = pressed === undefined ? (pins.find((pin) => pin.chosen)?.id ?? (pins.length === 1 ? pins[0]?.id : undefined)) : pressed
  return (
    <>
      <div ref={holder} className="size-full" />
      {map && pins.map((pin) => <Pin key={pin.id} map={map} pin={pin} open={pin.id === open} onPress={() => setPressed(pin.id === open ? null : pin.id)} />)}
    </>
  )
}
