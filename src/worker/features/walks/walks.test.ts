import { beforeEach, describe, expect, it, vi } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { app, call, signedInEnv, tokenWith } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { type CardAnswers, PlaceSearchAnswer, type WalkInput, WalkPlace, WalkList, WalkMap, WalkSaved, WalkView } from '../../../shared/contracts/walks.ts'
import { newId } from '../../../shared/ids.ts'
import { PICKABLE_SQL } from '../../core/pickable.ts'
import { type SpotRow, changePlace, describePlace, loadPlace, mergeInto, setFact, writesOf } from '../../core/places.ts'
import { applyWrites } from '../../core/writes.ts'
import { routes } from './routes.ts'

const MILL = placeId('Example Mill Ruins')

const card = (over: Partial<CardAnswers> = {}): CardAnswers => ({ rating: 'loved', parking: 'as-described', people: 'empty', access_problem: false, would_come_back: true, note: 'Owls in the wheel pit.', ...over })
const walk = (over: Partial<WalkInput> = {}): WalkInput => ({ walked_on: '2026-12-20', place_id: MILL, new_place: null, parking_spot_id: null, card: card(), ...over })
const put = (id: string, body: unknown) => call(`/api/v1/walks/${id}`, { method: 'PUT', json: body })
const saved = async (id: string, body: WalkInput) => {
  const response = await put(id, body)
  expect(response.status, await response.clone().text()).toBe(200)
  return WalkSaved.parse(await response.json())
}
const counts = async () => (await rowsOf<{ walks: number; cards: number; places: number; checks: number }>('SELECT (SELECT count(*) FROM walks) AS walks, (SELECT count(*) FROM cards) AS cards, (SELECT count(*) FROM places) AS places, (SELECT count(*) FROM checks) AS checks'))[0]!
const pickable = async (id: string) => (await rowsOf<{ yes: number }>(`SELECT ${PICKABLE_SQL} AS yes FROM places p WHERE p.id = ?`, id))[0]!.yes === 1
const spotsOf = (id: string) => rowsOf<SpotRow>('SELECT * FROM parking_spots WHERE place_id = ? ORDER BY id', id)

beforeEach(() => loadSample({ home: true }))

describe('logging a walk', () => {
  it('stores the walk and its card once, however often it is sent', async () => {
    const [spot] = await spotsOf(MILL)
    const [id, before] = [newId(), await counts()]
    const body = walk({ parking_spot_id: spot!.id })
    const first = await saved(id, body)
    expect(first.walk).toMatchObject({ id, walked_on: '2026-12-20', origin: 'log', memo: null, place: { id: MILL, name: 'Example Mill Ruins', tag: 'abandoned' }, parking_spot: { id: spot!.id, kind: 'pull-off' }, card: body.card })

    const after = await counts()
    expect(after).toMatchObject({ walks: before.walks + 1, cards: before.cards + 1, places: before.places })
    expect((await saved(id, body)).walk).toEqual(first.walk)
    expect(await counts()).toEqual(after)
    expect(WalkView.parse(await (await call(`/api/v1/walks/${id}`)).json())).toEqual(first.walk)
  })

  it('takes the rating alone, and an answer given later', async () => {
    const id = newId()
    const quick = card({ parking: null, people: null, access_problem: null, would_come_back: null, note: null })
    expect((await saved(id, walk({ card: quick }))).walk.card).toEqual(quick)
    expect((await saved(id, walk({ walked_on: '2026-12-19', card: { ...quick, people: 'a-few', note: '  ' } }))).walk).toMatchObject({ walked_on: '2026-12-19', card: { ...quick, people: 'a-few' } })
    expect(await rowsOf('SELECT id FROM walks WHERE id = ?', id)).toHaveLength(1)
  })

  it('refuses a card with no rating or with an answer left out, and a walk that makes no sense', async () => {
    const before = await counts()
    const { rating: _rating, ...unrated } = card()
    const { people: _people, ...short } = card()
    const trestleSpot = (await spotsOf(placeId('Exampleton Trestle')))[0]!.id
    const bad: [string, unknown, number][] = [
      ['no rating', { ...walk(), card: unrated }, 400],
      ['an answer left out', { ...walk(), card: short }, 400],
      ['no place', walk({ place_id: null }), 400],
      ['two places', walk({ new_place: { id: newId(), name: 'Sample Weir', at: null } }), 400],
      ['no day', walk({ walked_on: null }), 400],
      ['a day that has not come', walk({ walked_on: '2999-01-01' }), 400],
      ["another place's spot", walk({ parking_spot_id: trestleSpot }), 400],
      ['a place that is not there', walk({ place_id: newId() }), 404],
    ]
    for (const [why, body, status] of bad) expect((await put(newId(), body)).status, why).toBe(status)
    expect((await put('not-an-id', walk())).status).toBe(404)
    expect(await counts()).toEqual(before)
  })
})

describe('a walk whose place became one with another', () => {
  it('keeps the spot it was logged with, and its card can still be answered', async () => {
    const [id, from] = [newId(), placeId('Fixture Brickworks')]
    const [spot] = await spotsOf(from)
    await saved(id, walk({ place_id: from, parking_spot_id: spot!.id, card: card({ people: null }) }))
    const at = new Date().toISOString()
    const merged = mergeInto((await loadPlace(env.DB, from))!, (await loadPlace(env.DB, MILL))!, at)
    await applyWrites(env.DB, [...writesOf(merged.from), ...writesOf(merged.into)])

    const { walk: view } = await saved(id, walk({ parking_spot_id: spot!.id, card: card({ people: 'crowded' }) }))
    expect(view).toMatchObject({ place: { id: MILL }, parking_spot: { id: spot!.id }, card: { people: 'crowded' } })
    expect((await put(id, walk({ parking_spot_id: (await spotsOf(placeId('Exampleton Trestle')))[0]!.id }))).status).toBe(400)
  })
})

describe('somewhere new', () => {
  it('is unlocated by its name alone and a candidate with a pin, on the owner\'s word, and no pick', async () => {
    for (const [at, state] of [[null, 'unlocated'], [{ lat: 30.61, lon: -39.52 }, 'candidate']] as const) {
      const place = { id: newId(), name: 'Sample Weir', at }
      const { walk: view } = await saved(newId(), walk({ place_id: null, new_place: place }))
      expect(view.place).toMatchObject({ id: place.id, name: 'Sample Weir', state, lat: at?.lat ?? null })
      expect(await rowsOf('SELECT source, access FROM places WHERE id = ?', place.id)).toEqual([{ source: 'owner', access: 'unknown' }])
      expect(await pickable(place.id)).toBe(false)
    }
  })
})

describe('taking a walk back', () => {
  it('removes the walk, its card, and a place that came with it', async () => {
    const before = await counts()
    const [known, fresh] = [newId(), newId()]
    await saved(known, walk({ card: card({ parking: null, people: null, access_problem: null }) }))
    await saved(fresh, walk({ place_id: null, new_place: { id: newId(), name: 'Sample Weir', at: { lat: 30.61, lon: -39.52 } }, card: card({ people: null }) }))
    // The second time finds nothing to do.
    for (const id of [known, fresh, fresh]) expect((await call(`/api/v1/walks/${id}`, { method: 'DELETE' })).status).toBe(200)
    expect(await counts()).toMatchObject({ walks: before.walks, cards: before.cards, places: before.places })
    expect((await call(`/api/v1/walks/${fresh}`)).status).toBe(404)
  })

  it('keeps a place that came with the walk once the owner has said more about it', async () => {
    const [id, place] = [newId(), newId()]
    await saved(id, walk({ place_id: null, new_place: { id: place, name: 'Sample Weir', at: null } }))
    const later = new Date(Date.now() + 60_000).toISOString()
    await changePlace(env.DB, place, later, (draft) => setFact(draft, { fact: 'location', value: { lat: 30.61, lon: -39.52 }, source: 'owner', checked_at: later }))
    expect((await call(`/api/v1/walks/${id}`, { method: 'DELETE' })).status).toBe(200)
    expect(await rowsOf('SELECT name, state FROM places WHERE id = ?', place)).toEqual([{ name: 'Sample Weir', state: 'candidate' }])
  })

  it("keeps a place that came with the walk and holds the owner's own words", async () => {
    const [id, place] = [newId(), newId()]
    await saved(id, walk({ place_id: null, new_place: { id: place, name: 'Sample Weir', at: null } }))
    await changePlace(env.DB, place, new Date().toISOString(), (draft) => describePlace(draft, { summary: 'A stone weir with a fish ladder.' }, { source: 'owner', at: new Date().toISOString() }))
    expect((await call(`/api/v1/walks/${id}`, { method: 'DELETE' })).status).toBe(200)
    expect(await rowsOf('SELECT summary FROM places WHERE id = ?', place)).toEqual([{ summary: 'A stone weir with a fish ladder.' }])
  })

  it('leaves a place out for good after a never again, a new one too, and Undo takes back both in one step', async () => {
    const stateOf = (id: string) => rowsOf('SELECT state, retired_reason FROM places WHERE id = ?', id)
    const never = (over: Partial<WalkInput> = {}) => walk({ card: card({ rating: 'never-again', parking: null }), ...over })
    const out = [{ state: 'retired', retired_reason: 'never-again' }]
    const fresh = () => ({ place_id: null, new_place: { id: newId(), name: 'Sample Weir', at: { lat: 30.61, lon: -39.52 } } })

    const [deleted, undone] = [fresh(), fresh()]
    for (const [place, query] of [[deleted, ''], [undone, '?bring_back=1']] as const) {
      const id = newId()
      await saved(id, never(place))
      expect((await call(`/api/v1/walks/${id}${query}`, { method: 'DELETE' })).status).toBe(200)
    }
    expect(await stateOf(deleted.new_place.id)).toEqual(out)
    expect(await stateOf(undone.new_place.id)).toEqual([])

    // At a place in the list, only the walk that took it out brings it back.
    const [first, second] = [newId(), newId()]
    await saved(first, never())
    await saved(second, never())
    expect((await call(`/api/v1/walks/${second}?bring_back=1`, { method: 'DELETE' })).status).toBe(200)
    expect(await stateOf(MILL)).toEqual(out)
    expect((await call(`/api/v1/walks/${first}?bring_back=1`, { method: 'DELETE' })).status).toBe(200)
    expect(await stateOf(MILL)).toEqual([{ state: 'checked', retired_reason: null }])
    expect(await pickable(MILL)).toBe(true)
  })

  it('leaves a walk from the seed where it is', async () => {
    const [seed] = await rowsOf<{ id: string }>(`SELECT id FROM walks WHERE origin = 'seed' LIMIT 1`)
    expect((await call(`/api/v1/walks/${seed!.id}`, { method: 'DELETE' })).status).toBe(422)
    expect(await rowsOf('SELECT id FROM walks WHERE id = ?', seed!.id)).toHaveLength(1)
  })
})

describe('finding the place', () => {
  const search = async (name: string) => PlaceSearchAnswer.parse(await (await call('/api/v1/walks/place-search', { method: 'POST', json: { name } })).json()).places

  it('answers with places that are not retired, each with the spots a person can walk from', async () => {
    const [mill, ...rest] = await search('mill ruins')
    expect(rest).toEqual([])
    // The lot on the far bank is near, and no way on foot joins it.
    expect(mill).toMatchObject({ id: MILL, walks: 0, last_logged_at: null, spots: [{ kind: 'pull-off' }] })
    expect((await search('Fixture Brickworks'))[0]!.spots.map((spot) => spot.preferred)).toEqual([true, false])
    expect(await search('Test Strip Pit')).toEqual([])
    expect((await search('sample')).length).toBeLessThanOrEqual(10)
  })

  it('finds the one place an old id turned out to be', async () => {
    const place = WalkPlace.parse(await (await call(`/api/v1/walks/places/${placeId('Testbury Quarry')}`)).json())
    expect(place.name).toBe('Testbury Quarry Pond')
    expect((await call(`/api/v1/walks/places/${newId()}`)).status).toBe(404)
  })
})

describe('reading the log', () => {
  const page = async (after?: string | null) => WalkList.parse(await (await call(`/api/v1/walks${after ? `?after=${after}` : ''}`)).json())

  it('is newest first, a page at a time, with the walks that have no day last', async () => {
    const before = await page()
    // Two walks on each day, so a page can end in the middle of one.
    const day = (i: number) => `2026-10-${String((i % 30) + 1).padStart(2, '0')}`
    await env.DB.batch(Array.from({ length: 60 }, (_, i) => env.DB.prepare(`INSERT INTO walks (id, place_id, walked_on, origin, created_at) VALUES (?, ?, ?, 'log', ?)`).bind(newId(), MILL, day(i), `${day(i)}T12:00:00.000Z`)))

    const read: WalkList['walks'] = []
    let next: string | null = null
    do {
      const got = await page(next)
      expect(got.walks.length).toBeLessThanOrEqual(50)
      expect(got.counts).toEqual({ walks: before.counts.walks + 60, places: before.counts.places + 1 })
      read.push(...got.walks)
      next = got.next
    } while (next !== null)
    expect(new Set(read.map((walk) => walk.id)).size).toBe(before.counts.walks + 60)
    const key = (walk: (typeof read)[number]) => `${walk.walked_on ?? '0000'}_${walk.id}`
    expect(read.map(key)).toEqual(read.map(key).sort().reverse())
    expect(read.at(-1)!.walked_on).toBeNull()
    expect((await call('/api/v1/walks?after=2026-13-45_nothing')).status).toBe(400)
  })

  it('shows a walk with no place by its memo, and keeps places with no location off the map', async () => {
    const { walks } = await page()
    expect(walks.find((walk) => walk.place === null)).toMatchObject({ memo: 'the walk along the old timber bridge', rating: null })
    const bridge = placeId('Sample Timber Bridge')
    expect(walks.find((walk) => walk.place?.id === bridge)!.place).toMatchObject({ state: 'unlocated', on_map: false })

    const { places } = WalkMap.parse(await (await call('/api/v1/walks/map')).json())
    const located = [...new Set(walks.flatMap((walk) => (walk.place?.on_map ? [walk.place.id] : [])))].sort()
    expect(places.map((place) => place.id)).toEqual(located)
    expect(places.find((place) => place.name === 'Sample County Rail Bed')).toMatchObject({ walks: 2, last_rating: 'loved' })
  })
})

describe('what the owner typed stays private', () => {
  it('has no way into an address: each names a walk or a place by its id, and nothing else', async () => {
    const paths = [...new Set(routes.routes.map(({ path }) => path))]
    expect(paths.flatMap((path) => path.match(/:\w+/g) ?? []).every((part) => part === ':id')).toBe(true)
    for (const { method, path } of routes.routes.filter((route) => route.path.includes(':id'))) {
      for (const typed of ['Sample Weir', 'Owls in the wheel pit.', '30.61,-39.52']) {
        const response = await call(`/api/v1/walks${path.replace(':id', encodeURIComponent(typed))}`, method === 'PUT' ? { method, json: walk() } : { method })
        expect(response.status, `${method} ${path}`).toBe(404)
      }
    }
    // The one address the API itself hands out is the next page's.
    const { next } = WalkList.parse(await (await call('/api/v1/walks')).json())
    if (next !== null) expect(next).toMatch(/^(none|\d{4}-\d\d-\d\d)_[0-9a-f-]{36}$/)
    expect((await call('/api/v1/walks?after=Sample%20Weir')).status).toBe(400)
  })

  it('is in no log line and no error', async () => {
    const lines: string[] = []
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation((...args) => void lines.push(args.map(String).join(' '))))
    const secret = walk({ place_id: null, new_place: { id: newId(), name: 'Sample Weir', at: { lat: 30.61, lon: -39.52 } } })
    const answers = [await put(newId(), secret), await put(newId(), { ...secret, walked_on: 'Owls' }), await put('Sample Weir', secret)]
    for (const path of ['', '/map']) expect((await call(`/api/v1/walks${path}`)).status).toBe(200)
    // The database refuses: the fault is one nobody foresaw.
    const DB = {
      prepare() {
        throw new Error('D1_ERROR near "Sample Weir": Owls in the wheel pit.')
      },
    }
    const headers = { 'Cf-Access-Jwt-Assertion': await tokenWith(), 'content-type': 'application/json' }
    answers.push(await app.fetch(new Request(`http://localhost/api/v1/walks/${newId()}`, { method: 'PUT', headers, body: JSON.stringify(secret) }), { ...signedInEnv, DB: DB as unknown as typeof env.DB }))
    for (const spy of spies) spy.mockRestore()

    expect(answers.map((response) => response.status)).toEqual([200, 400, 404, 500])
    expect(lines, 'the unforeseen fault is logged, by its kind alone').toHaveLength(1)
    // The time of a log line may read like a coordinate, so it is taken out first.
    const said = [...lines, ...(await Promise.all(answers.slice(1).map((response) => response.text())))].join('\n').replace(/\d+:\d+:\d+\.\d+Z/g, '')
    expect(said).not.toMatch(/weir|owls|30\.61|39\.52/i)
  })
})
