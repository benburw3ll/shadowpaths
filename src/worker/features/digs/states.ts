// The states by name, each with the whole degrees around it. A dig names the states that its rough
// box touches (docs/adr/0006, decision 7). These are wide on purpose, and nothing is checked with
// them: whether a find lies in a state that is on is for the map to say. The marker box:allow
// belongs here: a state's outline in whole degrees is no place.
import type { DigRegion } from '../../../shared/contracts/digs.ts'

type Edges = readonly [name: string, south: number, north: number, west: number, east: number]

const STATES: Readonly<Record<string, Edges>> = {
  al: ['Alabama', 30, 36, -89, -84],
  ak: ['Alaska', 51, 72, -180, -129],
  az: ['Arizona', 31, 38, -115, -109],
  ar: ['Arkansas', 33, 37, -95, -89],
  ca: ['California', 32, 43, -125, -114],
  co: ['Colorado', 36, 42, -110, -102],
  ct: ['Connecticut', 40, 43, -74, -71],
  de: ['Delaware', 38, 40, -76, -75],
  dc: ['District of Columbia', 38, 40, -78, -76],
  fl: ['Florida', 24, 32, -88, -79],
  ga: ['Georgia', 30, 36, -86, -80],
  hi: ['Hawaii', 18, 23, -161, -154],
  id: ['Idaho', 41, 50, -118, -111],
  il: ['Illinois', 36, 43, -92, -87],
  in: ['Indiana', 37, 42, -89, -84],
  ia: ['Iowa', 40, 44, -97, -90],
  ks: ['Kansas', 36, 41, -103, -94],
  ky: ['Kentucky', 36, 40, -90, -81],
  la: ['Louisiana', 28, 34, -95, -88],
  me: ['Maine', 42, 48, -72, -66],
  md: ['Maryland', 37, 40, -80, -75],
  ma: ['Massachusetts', 41, 43, -74, -69],
  mi: ['Michigan', 41, 49, -91, -82],
  mn: ['Minnesota', 43, 50, -98, -89],
  ms: ['Mississippi', 30, 36, -92, -88],
  mo: ['Missouri', 35, 41, -96, -89],
  mt: ['Montana', 44, 50, -117, -104],
  ne: ['Nebraska', 39, 44, -105, -95],
  nv: ['Nevada', 35, 43, -121, -114],
  nh: ['New Hampshire', 42, 46, -73, -70],
  nj: ['New Jersey', 38, 42, -76, -73],
  nm: ['New Mexico', 31, 38, -110, -102],
  ny: ['New York', 40, 46, -80, -71],
  nc: ['North Carolina', 33, 37, -85, -75],
  nd: ['North Dakota', 45, 50, -105, -96],
  oh: ['Ohio', 38, 43, -85, -80],
  ok: ['Oklahoma', 33, 38, -104, -94],
  or: ['Oregon', 41, 47, -125, -116],
  pa: ['Pennsylvania', 39, 43, -81, -74],
  ri: ['Rhode Island', 41, 43, -72, -71],
  sc: ['South Carolina', 32, 36, -84, -78],
  sd: ['South Dakota', 42, 46, -105, -96],
  tn: ['Tennessee', 34, 37, -91, -81],
  tx: ['Texas', 25, 37, -107, -93],
  ut: ['Utah', 36, 43, -115, -109],
  vt: ['Vermont', 42, 46, -74, -71],
  va: ['Virginia', 36, 40, -84, -75],
  wa: ['Washington', 45, 50, -125, -116],
  wv: ['West Virginia', 37, 41, -83, -77],
  wi: ['Wisconsin', 42, 48, -93, -86],
  wy: ['Wyoming', 40, 46, -112, -104],
  // The invented one (docs/adr/0002).
  zz: ['Sample State', 30, 31, -40, -39],
}

/** Which of the states that are on a box may touch. One with no row here may, for all we know. */
export function statesTouched(box: Omit<DigRegion, 'states'>, on: readonly string[]): string[] {
  return on.filter((key) => {
    const edges = STATES[key]
    if (!edges) return true
    const [, south, north, west, east] = edges
    return south <= box.north && north >= box.south && west <= box.east && east >= box.west
  })
}

export const stateName = (key: string): string => STATES[key]?.[0] ?? key.toUpperCase()
