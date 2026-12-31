// A set dig over Sample County, which lies in open ocean (docs/adr/0002, decision 4). Tests and
// `pnpm dev` read it where a deployed Worker asks the model; what the map holds of its finds is in
// ./places.ts. Nothing in it is real. It brings back four finds: one that passes every check, one with nowhere to park,
// one the list already holds, and one that no page speaks of.
import type { AssessPoint, Assessment } from '../../src/shared/contracts/core.ts'
import type { DigFind } from '../../src/shared/contracts/digs.ts'

const page = (name: string) => `https://example.com/digs/${name}`

/** Every address the tools "returned". The signal tower's page is not among them. Marked pure, so a build drops it. */
export const SET_DIG_READ = /* @__PURE__ */ ['pump-house', 'pump-house-history', 'pump-house-parking', 'glass-works', 'mill-ruins'].map(page)

const find = (kind: string, more: Pick<DigFind, 'name' | 'what_is_there' | 'lat' | 'lon' | 'pages'> & Partial<DigFind>): DigFind => ({
  kind,
  parking: null,
  access_claim: 'walkable',
  access_page: null,
  access_note: '',
  dogs_claim: 'unknown',
  dogs_page: null,
  ...more,
})

/** The four finds, each of the kind asked for. */
export function setDigFinds(kind: string): DigFind[] {
  return [
    find(kind, {
      name: 'Placeholder Pump House',
      what_is_there: 'A brick pump house with its wheel still in place, on a dirt track by a dry canal.',
      lat: 30.62,
      lon: -39.71,
      parking: { lat: 30.6212, lon: -39.7096, kind: 'pull-off', note: 'Room for one car by the gate.', page: page('pump-house-parking') },
      access_page: page('pump-house'),
      access_note: 'The track is open to walkers.',
      dogs_claim: 'allowed',
      dogs_page: page('pump-house'),
      pages: [
        { url: page('pump-house'), title: 'The pump house at the dry canal' },
        { url: page('pump-house-history'), title: 'Who built the canal' },
      ],
    }),
    find(kind, {
      name: 'Imaginary Glass Works',
      what_is_there: 'Two furnace bases and a slope of green glass slag.',
      lat: 30.37,
      lon: -39.28,
      access_page: page('glass-works'),
      access_note: 'Open ground.',
      pages: [{ url: page('glass-works'), title: 'The glass works' }],
    }),
    // The same place as one of Sample County's own.
    find(kind, {
      name: 'The Example Mill Ruins',
      what_is_there: 'What is left of a mill by a stream.',
      lat: 30.5631,
      lon: -39.4121,
      pages: [{ url: page('mill-ruins'), title: 'Mill ruins' }],
    }),
    find(kind, {
      name: 'Nowhere Signal Tower',
      what_is_there: 'A signal tower that no page tells of.',
      lat: 30.71,
      lon: -39.32,
      pages: [{ url: page('signal-tower'), title: 'The signal tower' }],
    }),
  ]
}

/** What the map and the land records say of a point: a walkable place with a spot on its own land. */
export function goodAssessment(point: AssessPoint, more: Partial<Assessment> = {}): Assessment {
  const says = (value: string, source: string, evidence_note: string) => ({ value, source, evidence_url: `https://example.com/${source}`, evidence_note })
  return {
    ref: point.ref,
    checked: true,
    resolves: true,
    state_key: 'zz',
    spots: [
      {
        lat: point.lat - 0.0012,
        lon: point.lon + 0.0008,
        kind: 'lot',
        reach: 'adjacent',
        walk_to_place_m: 160,
        entrance_lat: null,
        entrance_lon: null,
        entrance_note: null,
        note: 'Gravel, room for six cars.',
        source: 'osm',
        source_ref: `way/${Math.round(point.lat * 1000)}`,
        on_fast_road: false,
      },
    ],
    access: says('walkable', 'padus', 'Public land, open to all.'),
    dogs: says('allowed', 'zz-parks', 'The rule for this kind of land.'),
    dogs_note: 'on a lead',
    land_kind: 'state-forest',
    walk_m: says('4800', 'osm', 'Measured along mapped paths.'),
    isolated_guess: 'yes',
    standout: false,
    lacks: [],
    ...more,
  }
}

/** The same for every point of the set dig, but nothing is mapped to park on at the glass works. */
export const setAssessments = (points: readonly AssessPoint[]): Assessment[] =>
  points.map((point) => goodAssessment(point, point.name?.includes('Glass Works') ? { spots: [], lacks: ['parking'] } : {}))
