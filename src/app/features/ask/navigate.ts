// Handing a parking spot to the phone's own maps app (docs/adr/0005, decision 7). A link holds the
// spot's coordinates and nothing else: never Home, and never the place's name.
import type { LatLon } from '../../../shared/contracts/core.ts'

export type Device = 'apple' | 'android' | 'other'

/** What kind of device this is, from what its browser says it is. */
export function deviceOf(userAgent: string): Device {
  if (/android/i.test(userAgent)) return 'android'
  return /iphone|ipad|ipod|macintosh/i.test(userAgent) ? 'apple' : 'other'
}

export interface NavigateLinks {
  main: string
  /** Lets an Android phone offer any other maps app. */
  another?: string
}

/** Five decimal places are about a metre. */
export function navigateLinks({ lat, lon }: LatLon, device: Device): NavigateLinks {
  const [y, x] = [lat.toFixed(5), lon.toFixed(5)]
  if (device === 'apple') return { main: `https://maps.apple.com/directions?destination=${y},${x}&mode=driving` }
  const main = `https://www.google.com/maps/dir/?api=1&destination=${y}%2C${x}&travelmode=driving`
  return device === 'android' ? { main, another: `geo:0,0?q=${y},${x}(Parking)` } : { main }
}
