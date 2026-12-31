// The real map style: whatever `map.style_url` holds, which is OpenFreeMap's until the owner's
// setting says otherwise (docs/adr/0005, decision 5).
import type { MapStyleAnswer } from '../../../shared/contracts/start.ts'
import type { Db } from '../../core/writes.ts'
import { loadSetting } from '../../lib/settings.ts'
import type { MapStyleSeam } from './types.ts'

const OPENFREEMAP_CREDIT: MapStyleAnswer['credit'] = [
  { text: 'OpenFreeMap', url: 'https://openfreemap.org' },
  { text: '© OpenMapTiles', url: 'https://www.openmaptiles.org/' },
  { text: 'Data from OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
]

/** The whole country, so an empty map says nothing about where the owner is. */
const COUNTRY: MapStyleAnswer['opens_on'] = [-125, 24, -66, 50] // box:allow

export function settingMapStyle(db: Db): MapStyleSeam {
  return {
    async style() {
      const style_url = await loadSetting(db, 'map.style_url')
      const host = new URL(style_url).hostname
      return { style_url, credit: /(^|\.)openfreemap\.org$/.test(host) ? OPENFREEMAP_CREDIT : [], opens_on: COUNTRY }
    },
  }
}
