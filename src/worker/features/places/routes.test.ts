import { beforeEach, describe, expect, it } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { type PlaceSearch, PlaceSearchAnswer } from '../../../shared/contracts/places.ts'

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
