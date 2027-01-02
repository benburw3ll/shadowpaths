import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { placeId } from '../../../../fixtures/sample-county/index.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { StartPoint } from '../../../shared/contracts/core.ts'
import { LookupAnswer, MapSearchAnswer, MapStyleAnswer, type NewStartPoint, StartPointsAnswer, SuggestAnswer } from '../../../shared/contracts/start.ts'
import { newId } from '../../../shared/ids.ts'
import { handleError } from '../../lib/errors.ts'
import { FAKE_OUTAGE } from '../../seams/address-lookup/fake.ts'
import { fakeMapStyle } from '../../seams/map-style/fake.ts'
import { settingMapStyle } from '../../seams/map-style/openfreemap.ts'
import { roughlyHome, routes } from './routes.ts'

const app = new Hono().route('/', routes).onError(handleError)
const send = (method: string, path: string, body?: unknown, bindings: object = env) =>
  app.request(path, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, bindings)

const point = (over: Partial<NewStartPoint> = {}): NewStartPoint => ({ id: newId(), label: 'Home', lat: 30.5, lon: -39.5, address_text: '1 Example Street, Sampletown', ...over })
const points = async () => StartPointsAnswer.parse(await (await send('GET', '/points')).json())

beforeEach(emptyDatabase)

describe('Home', () => {
  it('is null on a fresh database', async () => {
    expect(await points()).toEqual({ home: null, others: [] })
  })

  it('is set from an answer of the lookup, and a move turns the old one off', async () => {
    const { matches } = LookupAnswer.parse(await (await send('POST', '/lookup', { address: '1 Example Street, Sampletown' })).json())
    expect(matches).toEqual([{ address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 }])
    const first = point()
    expect(StartPoint.parse(await (await send('PUT', '/home', first)).json())).toMatchObject({ ...first, kind: 'home', active: true })

    const second = point({ lat: 30.62, lon: -39.31, address_text: null })
    expect((await send('PUT', '/home', second)).status).toBe(200)
    expect((await points()).home).toMatchObject({ id: second.id, address_text: null })
    expect(await rowsOf('SELECT id, active FROM start_points ORDER BY created_at, id')).toEqual([
      { id: first.id, active: 0 },
      { id: second.id, active: 1 },
    ])
  })

  it('stays where it is when an old write arrives again', async () => {
    const [first, second] = [point(), point({ lat: 30.62 })]
    for (const body of [first, second, second, first]) expect((await send('PUT', '/home', body)).status).toBe(200)
    expect((await points()).home?.id).toBe(second.id)
    expect(await rowsOf('SELECT id FROM start_points')).toHaveLength(2)
  })
})

describe('another start point', () => {
  it('is added beside Home, once for each id', async () => {
    const [home, other] = [point(), point({ label: 'The cabin', lat: 30.78 })]
    await send('PUT', '/home', home)
    for (const status of [201, 201]) expect((await send('POST', '/points', other)).status).toBe(status)
    const all = await points()
    expect(all.home?.id).toBe(home.id)
    expect(all.others.map((p) => [p.id, p.label, p.kind])).toEqual([[other.id, 'The cabin', 'address']])
    expect((await send('POST', '/points', home)).status).toBe(409)
  })
})

describe('the map style', () => {
  it('is the plain grid here, and the setting with its credit line when it is real', async () => {
    expect(MapStyleAnswer.parse(await (await send('GET', '/map-style')).json())).toEqual(await fakeMapStyle().style())
    const real = await settingMapStyle(env.DB).style()
    expect(real.style_url).toBe('https://tiles.openfreemap.org/styles/liberty')
    expect(real.credit.map((c) => c.text).join(' ')).toBe('OpenFreeMap © OpenMapTiles Data from OpenStreetMap')
  })
})

describe('the search of the map', () => {
  const suggest = async (text: string) => SuggestAnswer.parse(await (await send('POST', '/suggest', { text })).json()).matches

  it('answers with what the words typed so far may mean, and says which are in the list already', async () => {
    await loadSample({ home: true })
    // The same record of the open map, and one known only by its name and where it is.
    expect(await suggest('exam mil')).toEqual([
      { id: 'fixture-1', kind: 'place', name: 'Example Mill Ruins', about: 'Sampletown, ZZ', lat: 30.563, lon: -39.412, known: { id: placeId('Example Mill Ruins'), name: 'Example Mill Ruins' } },
    ])
    expect((await suggest('the fixture brick'))[0]).toMatchObject({ id: 'way/9002', name: 'The Fixture Brickworks', known: { id: placeId('Fixture Brickworks'), name: 'Fixture Brickworks' } })
    // On the map, and in no list: a place, a street and an address.
    expect((await suggest('placeholder')).map((found) => [found.kind, found.name, found.known])).toEqual([
      ['place', 'The Placeholder Landing', null],
      ['place', 'Placeholder Weir', null],
      ['area', 'Placeholder Road', null],
      ['address', '22 Placeholder Road', null],
    ])
    expect(await suggest('nowhere at all')).toEqual([])
    expect((await send('POST', '/suggest', { text: 'ex' })).status, 'two letters are not a search').toBe(400)
  })

  it('takes what the device found on the map, says which are in the list, and asks no map itself', async () => {
    await loadSample({ home: true })
    const onMap = [
      { id: 'way/9002', kind: 'place', name: 'The Fixture Brickworks', about: 'Testbury, ZZ', lat: 30.2301, lon: -39.3901, map_ref: 'way/9002' },
      { id: 'node/9011', kind: 'place', name: 'Sample Overlook', about: 'Mockford, ZZ', lat: 30.61, lon: -39.33, map_ref: 'node/9011' },
    ]
    // The fake's map is down for these words: had the Worker asked it, this would be a 503.
    const answered = await send('POST', '/suggest', { text: FAKE_OUTAGE, on_map: onMap })
    expect(answered.status).toBe(200)
    expect(SuggestAnswer.parse(await answered.json()).matches).toEqual([
      { id: 'way/9002', kind: 'place', name: 'The Fixture Brickworks', about: 'Testbury, ZZ', lat: 30.2301, lon: -39.3901, known: { id: placeId('Fixture Brickworks'), name: 'Fixture Brickworks' } },
      { id: 'node/9011', kind: 'place', name: 'Sample Overlook', about: 'Mockford, ZZ', lat: 30.61, lon: -39.33, known: null },
    ])
    expect((await send('POST', '/suggest', { text: 'sample overlook', on_map: [{ ...onMap[1], lat: 'north' }] })).status, 'a row that is not a row is refused').toBe(400)
    expect((await send('POST', '/suggest', { text: 'sample overlook', on_map: Array.from({ length: 9 }, () => onMap[1]) })).status, 'and so is a long list').toBe(400)
  })

  it("lists only exact addresses for a start point's box", async () => {
    const only = async (text: string) => SuggestAnswer.parse(await (await send('POST', '/suggest', { text, addresses_only: true })).json()).matches
    expect(await only('22 Placeholder Road Testbury')).toEqual([{ id: 'address:22 Placeholder Road, Testbury', kind: 'address', name: '22 Placeholder Road', about: 'Testbury', lat: 30.34, lon: -39.72, known: null }])
    expect(await only('placeholder'), 'the map is not asked for it').toEqual([])
    expect(await only(FAKE_OUTAGE), 'and nothing is said when there is nothing to ask').toEqual([])
  })

  it('tells the device where the search is only when it is the real one, and roughly where Home is', async () => {
    const where = async () => MapSearchAnswer.parse(await (await send('GET', '/map-search')).json())
    expect(await where()).toEqual({ url: null, near: null })
    await send('PUT', '/home', point({ lat: 30.5678, lon: -39.4321 }))
    expect(await where()).toEqual({ url: null, near: { lat: 30.6, lon: -39.4 } })
  })

  it('is told only roughly where Home is, and nowhere when there is none', async () => {
    expect(await roughlyHome(env.DB)).toBeNull()
    await send('PUT', '/home', point({ lat: 30.5678, lon: -39.4321 }))
    expect(await roughlyHome(env.DB)).toEqual({ lat: 30.6, lon: -39.4 })
    await send('POST', '/points', point({ label: 'The cabin', lat: 30.78, lon: -39.12 }))
    expect(await roughlyHome(env.DB), 'another start point is not Home').toEqual({ lat: 30.6, lon: -39.4 })
  })
})

describe('a start point stays private', () => {
  it('is in no address, no log line and no error message', async () => {
    const lines: string[] = []
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation((...args) => void lines.push(args.map(String).join(' '))))
    const secret = point({ address_text: '1 Example Street, Sampletown' })
    const answers: Response[] = [
      await send('POST', '/lookup', { address: FAKE_OUTAGE }),
      await send('POST', '/lookup', { address: '1 Example Street '.repeat(20) }),
      await send('POST', '/suggest', { text: FAKE_OUTAGE }),
      await send('POST', '/suggest', { text: '1 Example Street '.repeat(20) }),
      await send('PUT', '/home', { ...secret, lat: '30.5 north' }),
      await send('PUT', '/home', { ...secret, id: '1 Example Street' }),
      await send('POST', '/points', { ...secret, lon: -3950 }), // box:allow
    ]
    // The database refuses: the fault is one nobody foresaw.
    const prepare = () => {
      throw new Error('D1_ERROR near "1 Example Street" 30.5 -39.5')
    }
    answers.push(await send('PUT', '/home', secret, { ...env, DB: { prepare } }))
    for (const spy of spies) spy.mockRestore()

    for (const answer of answers) expect(answer.status).toBeGreaterThanOrEqual(400)
    // The time of a log line may read like a coordinate, so it is taken out first.
    const said = [...lines, ...(await Promise.all(answers.map((answer) => answer.text())))].join('\n').replace(/\d+:\d+:\d+\.\d+Z/g, '')
    expect(lines, 'the unforeseen fault is logged, by its kind alone').toHaveLength(1)
    expect(said).toContain('The address lookup is not answering')
    expect(said).toContain('The map search is not answering')
    expect(said).not.toMatch(/example street|sampletown|30\.5|39\.5/i)
    for (const { path } of routes.routes) expect(path, 'no route takes a value in its path').not.toContain(':')
  })
})
