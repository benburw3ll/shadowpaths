import { afterEach, describe, expect, it, vi } from 'vitest'
import { askTheMap } from './map-search.ts'

/** The search's answer for an invented thing, cut to what is read. */
const found = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [-39.412, 30.563] }, properties: { osm_type: 'W', osm_id: 41, type: 'other', name: 'Example Mill Ruins', city: 'Sampletown', state: 'ZZ' } }],
}

const answerWith = (answer: () => Promise<Response>) => vi.spyOn(globalThis, 'fetch').mockImplementation(answer)

describe('the search of the map, asked from this device', () => {
  afterEach(() => vi.restoreAllMocks())

  it('asks the search itself, and tells it neither the page nor who is asking', async () => {
    const fetched = answerWith(async () => Response.json(found))
    expect(await askTheMap('https://search.example.com/api', 'example mill', { lat: 30.6, lon: -39.4 })).toEqual([
      { id: 'way/41', kind: 'place', name: 'Example Mill Ruins', about: 'Sampletown, ZZ', lat: 30.563, lon: -39.412, map_ref: 'way/41' },
    ])
    expect(fetched).toHaveBeenCalledTimes(1)
    const [asked, init] = fetched.mock.calls[0]!
    const url = new URL(String(asked))
    expect(url.origin + url.pathname).toBe('https://search.example.com/api')
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'example mill', limit: '6', lang: 'en', lat: '30.6', lon: '-39.4', zoom: '9' })
    expect(init).toMatchObject({ referrerPolicy: 'no-referrer', credentials: 'omit' })
    // Nothing that makes the browser ask leave first: one call for each pause.
    expect(init?.headers).toEqual({ accept: 'application/json' })
  })

  it('leaves it to the Worker when the search is busy, down, or answers a page', async () => {
    const failing = [async () => new Response('{}', { status: 429 }), () => Promise.reject(new TypeError('Failed to fetch')), async () => new Response('<h1>Busy</h1>'), async () => Response.json({ busy: true })]
    for (const answer of failing) {
      answerWith(answer)
      expect(await askTheMap('https://search.example.com/api', 'example mill', null)).toBeUndefined()
      vi.restoreAllMocks()
    }
  })

  it('stops when the owner types on, and that is not the search failing', async () => {
    const typing = new AbortController()
    const fetched = answerWith(() => new Promise<Response>(() => undefined))
    fetched.mockImplementation((_asked, init) => new Promise((_answered, failed) => init!.signal!.addEventListener('abort', () => failed(new DOMException('Aborted', 'AbortError')))))
    const asking = askTheMap('https://search.example.com/api', 'example mill', null, typing.signal)
    typing.abort()
    await expect(asking).rejects.toMatchObject({ name: 'AbortError' })
  })
})
