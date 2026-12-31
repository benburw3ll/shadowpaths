// The invented region covers what the app has to show, and no row in it breaks a rule.
import { describe, expect, it } from 'vitest'
import * as core from '../../src/shared/contracts/core.ts'
import { SEEDED_TAGS } from '../../src/worker/db/seeded.ts'
import { PICKABLE_IDS, SAMPLE_HOME, TOWNS, placeId, sampleCounty } from './index.ts'

const rows = sampleCounty({ home: true })
const places = rows.places!
const spots = rows.parking_spots!
const checks = rows.checks!
const seen = <T>(values: Iterable<T>) => [...new Set(values)].sort()

describe('Sample County', () => {
  it('has every state, reason, access, dogs answer, parking kind, reach, tag and rating', () => {
    expect(seen(places.map((p) => p.state))).toEqual([...core.PLACE_STATES].sort())
    expect(seen(places.flatMap((p) => p.retired_reason ?? []))).toEqual([...core.RETIRED_REASONS].sort())
    expect(seen(places.map((p) => p.access!))).toEqual([...core.ACCESS_VALUES].sort())
    expect(seen(places.map((p) => p.dogs!))).toEqual([...core.DOGS_VALUES].sort())
    expect(seen(places.map((p) => p.isolated_guess!))).toEqual([...core.ISOLATED_GUESSES].sort())
    expect(seen(spots.map((s) => s.kind))).toEqual([...core.PARKING_KINDS].sort())
    expect(seen(spots.map((s) => s.state!))).toEqual([...core.PARKING_STATES].sort())
    expect(seen(spots.map((s) => s.reach!))).toEqual([...core.REACH_VALUES].sort())
    expect(seen(rows.place_tags!.map((t) => t.tag_slug))).toEqual(SEEDED_TAGS.map((t) => t.slug).sort())
    expect(seen(rows.cards!.map((c) => c.rating))).toEqual([...core.RATINGS].sort())
    expect(PICKABLE_IDS.length).toBeGreaterThan(15)
  })

  it('has a full set of facts behind every checked place, each with a checks row', () => {
    const checked = places.filter((p) => p.state === 'checked')
    expect(checked.length).toBeGreaterThan(20)
    for (const place of checked) {
      const facts = new Set(checks.filter((c) => c.place_id === place.id).map((c) => c.fact))
      for (const fact of ['location', 'parking', 'reach', 'access', 'dogs', 'walk-m'] as const) expect(facts, place.name).toContain(fact)
      expect(place.lat, place.name).not.toBeNull()
      expect(place.walk_m, place.name).toBeGreaterThanOrEqual(200)
      expect(['walkable', 'view-only'], place.name).toContain(place.access)
      expect(spots.some((s) => s.place_id === place.id && s.state === 'ok' && s.reach !== 'unknown'), place.name).toBe(true)
    }
  })

  it('puts each place kept out of the picks in the state its one fault gives it', () => {
    const stateOf = (name: string) => places.find((p) => p.id === placeId(name))!.state
    for (const name of ['Fixture Boathouse', 'Mock Culvert Tunnel', 'Test Overlook Ruins', 'Example Ferry Landing', 'Demo Island Foundry', 'Mock Radar Station', 'Test Powerhouse']) {
      expect(stateOf(name), name).toBe('candidate')
    }
    // A ban on dogs is a known answer: the place is checked, and it is not a pick.
    for (const name of ['Test Pioneer Cemetery', 'Sample Natural Area']) expect(stateOf(name), name).toBe('checked')
  })

  it('has ids and moments of the right shape, and every point in the box', () => {
    for (const table of ['places', 'parking_spots', 'checks', 'walks', 'start_points'] as const) {
      const ids = rows[table]!.map((row) => row.id)
      expect(new Set(ids).size, table).toBe(ids.length)
      for (const id of ids) expect(core.Id.safeParse(id).success, id).toBe(true)
    }
    const points = [...places, ...spots, SAMPLE_HOME, ...Object.values(TOWNS)].filter((p) => p.lat !== null && p.lat !== undefined)
    for (const { lat, lon } of points) {
      expect(lat! >= 30 && lat! <= 31 && lon! >= -40 && lon! <= -39).toBe(true)
    }
  })
})
