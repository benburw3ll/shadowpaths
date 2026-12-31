// The map-style seam (docs/adr/0005, decisions 5 and 8): the style's address, its credit line, and
// what an empty map opens to. The browser draws it: src/app/ui/MapView.tsx.
import type { MapStyleAnswer } from '../../../shared/contracts/start.ts'

export interface MapStyleSeam {
  style(): Promise<MapStyleAnswer>
}
