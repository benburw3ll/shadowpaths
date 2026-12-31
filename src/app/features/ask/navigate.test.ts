import { describe, expect, it } from 'vitest'
import { deviceOf, navigateLinks } from './navigate.ts'

const agents = {
  phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 16; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36',
}

describe('the navigate link', () => {
  // More places than a link holds, so the rounding shows. A name and a Home ride along on purpose.
  const spot = { lat: 30.5621512, lon: -39.4127049, name: 'Example Mill Ruins', home: { lat: 30.5, lon: -39.5 } }

  it('is the maps app of the device, and holds the parking spot and nothing else', () => {
    expect(navigateLinks(spot, deviceOf(agents.phone))).toEqual({ main: 'https://maps.apple.com/directions?destination=30.56215,-39.41270&mode=driving' })
    expect(navigateLinks(spot, deviceOf(agents.mac))).toEqual(navigateLinks(spot, 'apple'))
    expect(navigateLinks(spot, deviceOf(agents.android))).toEqual({
      main: 'https://www.google.com/maps/dir/?api=1&destination=30.56215%2C-39.41270&travelmode=driving',
      another: 'geo:0,0?q=30.56215,-39.41270(Parking)',
    })
    expect(navigateLinks(spot, deviceOf(agents.windows))).toEqual({ main: 'https://www.google.com/maps/dir/?api=1&destination=30.56215%2C-39.41270&travelmode=driving' })
    for (const device of ['apple', 'android', 'other'] as const) {
      const links = Object.values(navigateLinks(spot, device)).join(' ')
      expect(links).not.toMatch(/mill|ruins|origin|saddr|30\.50000|39\.50000/i)
    }
  })
})
