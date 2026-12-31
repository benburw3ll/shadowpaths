import { beforeEach, describe, expect, it } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { PlaceCounts, type PlaceSearch, PlaceSearchAnswer, PlaceView } from '../../../shared/contracts/places.ts'
import { changePlace, retire, setFact } from '../../core/places.ts'

const search = async (body: Partial<PlaceSearch>) => {
  const response = await call('/api/v1/places/search', { method: 'POST', json: body })
  expect(response.status).toBe(200)
  return PlaceSearchAnswer.parse(await response.json())
}

beforeEach(() => loadSample({ home: true }))

describe('the place list', () => {
  it('narrows by words, state, tag, source and walked', async () => {
    expect((await search({ text: 'pond quarry' })).places).toMatchObject([{ id: placeId('Testbury Quarry Pond'), walked: false }])
    expect((await search({ text: 'schoolhouse', states: ['unlocated'] })).places.map((place) => place.name)).toEqual(['Mock Schoolhouse'])
    const all = (await search({ limit: 100 })).places
    for (const place of (await search({ tags: ['rail-bed', 'ruins'], limit: 100 })).places) expect(place.tags.some((tag) => tag === 'rail-bed' || tag === 'ruins')).toBe(true)
    const walked = (await search({ walked: true, limit: 100 })).places
    const not = (await search({ walked: false, limit: 100 })).places
    expect(walked.every((place) => place.walked)).toBe(true)
    expect(walked.length + not.length).toBe(all.length)
    const seeded = (await search({ sources: ['seed'], limit: 100 })).places.map((place) => place.name)
    // The pond is another source's place, and the seed knows it too.
    expect(seeded).toEqual(expect.arrayContaining(['Sample Timber Bridge', 'Mock Schoolhouse', 'Testbury Quarry Pond']))
  })

  it('shows a retired place only when retired is asked for', async () => {
    expect((await search({ limit: 100 })).places.filter((place) => place.state === 'retired')).toEqual([])
    const retired = (await search({ states: ['retired'], limit: 100 })).places
    expect(retired.length).toBeGreaterThan(0)
    expect(retired.every((place) => place.state === 'retired' && place.retired_reason !== null)).toBe(true)
  })

  it('goes page by page through every place once, by name', async () => {
    const names: string[] = []
    let cursor: string | null = null
    do {
      const page: PlaceSearchAnswer = await search({ limit: 7, cursor })
      names.push(...page.places.map((place) => place.name))
      cursor = page.next
    } while (cursor !== null)
    const expected = await rowsOf<{ name: string }>(`SELECT name FROM places WHERE state <> 'retired' ORDER BY name COLLATE NOCASE, id`)
    expect(names).toEqual(expected.map((row) => row.name))
  })

  it('takes the longest words and all the marks a name can hold', async () => {
    expect((await search({ text: `${'Übergrößenträger'.repeat(8)} % _ ' "` })).places).toEqual([])
  })
})

const view = async (id: string) => {
  const response = await call(`/api/v1/places/${id}`)
  expect(response.status).toBe(200)
  return PlaceView.parse(await response.json())
}
const AT = '2026-12-30T09:00:00.000Z'

describe('one place', () => {
  it('shows every fact with its source and day, and a spot that is only near as not counting', async () => {
    const mill = await view(placeId('Example Mill Ruins'))
    expect(mill).toMatchObject({ state: 'checked', access: 'walkable', dogs: 'allowed', walk_m: 1800, isolated: 'yes', lacks: [], pickable: true, merged_into: null })
    for (const fact of Object.values(mill.evidence)) expect(fact).toMatchObject({ source: expect.any(String), checked_at: expect.any(String) })
    expect(mill.evidence.access!.evidence_url).toMatch(/^https:/)
    expect(mill.spots.map(({ kind, reach, counts, shown, walk_to_place_m }) => [kind, reach, counts, shown, walk_to_place_m])).toEqual([
      ['pull-off', 'routed', true, true, 140],
      ['lot', 'unknown', false, false, null],
    ])
    expect(mill.sources.map((source) => source.source).sort()).toEqual(['osm', 'wikidata'])
  })

  it('says what a candidate lacks and which place a duplicate is', async () => {
    for (const { id } of (await search({ states: ['candidate'], limit: 100 })).places) {
      const place = await view(id)
      expect(place.lacks.length).toBeGreaterThan(0)
      expect(place.pickable).toBe(false)
    }
    expect(await view(placeId('Testbury Quarry'))).toMatchObject({ state: 'retired', retired_reason: 'duplicate', merged_into: { id: placeId('Testbury Quarry Pond'), name: 'Testbury Quarry Pond' } })
  })

  it('keeps the word in force apart from what another source says later, and links only web addresses', async () => {
    const id = placeId('Example Mill Ruins')
    await changePlace(env.DB, id, AT, [
      (draft) => setFact(draft, { fact: 'dogs', value: 'banned', source: 'owner', checked_at: AT, evidence_note: 'A sign at the gate.', evidence_url: 'javascript:alert(1)' }),
      (draft) => setFact(draft, { fact: 'dogs', value: 'allowed', source: 'osm', checked_at: '2026-12-31T09:00:00.000Z' }),
    ])
    const mill = await view(id)
    expect(mill).toMatchObject({ dogs: 'banned', pickable: false })
    expect(mill.evidence.dogs).toEqual({ source: 'owner', checked_at: AT, evidence_url: null, evidence_note: 'A sign at the gate.' })
  })

  it('is not found under an id that is none', async () => {
    expect((await call('/api/v1/places/not-an-id')).status).toBe(404)
    expect((await call('/api/v1/places/01930000-0001-7000-8000-999999999999')).status).toBe(404)
  })
})

describe('the counts', () => {
  it('agree with the list, and a retired place counts only as retired', async () => {
    const counts = async () => PlaceCounts.parse(await (await call('/api/v1/places/counts')).json())
    const before = await counts()
    expect(before.states.checked).toBe((await search({ states: ['checked'], limit: 100 })).places.length)
    expect(before.walked).toBe((await search({ walked: true, limit: 100 })).places.length)
    for (const { slug, count } of before.tags) expect(count, slug).toBe((await search({ tags: [slug], limit: 100 })).places.length)
    for (const { source, count } of before.sources) expect(count, source).toBe((await search({ sources: [source], limit: 100 })).places.length)

    await changePlace(env.DB, placeId('Example Mill Ruins'), AT, (draft) => retire(draft, 'gone', { source: 'owner', checked_at: AT }))
    const after = await counts()
    expect(after.states).toEqual({ ...before.states, checked: before.states.checked - 1, retired: before.states.retired + 1 })
    expect(after.tags.find((tag) => tag.slug === 'ruins')!.count).toBe(before.tags.find((tag) => tag.slug === 'ruins')!.count - 1)
  })
})
