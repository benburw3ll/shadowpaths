// What a dig sends out (docs/adr/0006, decisions 1 and 7): a rough box and the kinds of place
// wanted, and nothing of Home or of the list.
import { beforeEach, describe, expect, it } from 'vitest'
import { SAMPLE_HOME, TOWNS } from '../../../../fixtures/sample-county/index.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import type { LatLon } from '../../../shared/contracts/core.ts'
import { loadSettings } from '../../lib/settings.ts'
import { messageBody } from './model/client.ts'
import { buildDigRequest, regionFor } from './request.ts'
import { SAMPLE_ASK, setSetting } from './testing.ts'

const start: LatLon = { lat: SAMPLE_HOME.lat, lon: SAMPLE_HOME.lon }
const TAGS = [
  { slug: 'ruins', label: 'Ruins' },
  { slug: 'industrial', label: 'Industrial' },
  { slug: 'nature', label: 'Nature' },
]

beforeEach(async () => {
  await emptyDatabase()
  await loadSample({ home: true })
  await setSetting('sources.states', ['zz'])
})

const build = async (ask = SAMPLE_ASK, tags = TAGS) => buildDigRequest(ask, { settings: await loadSettings(env.DB), start, tags })

describe('what is sent', () => {
  it('holds nothing of Home and no place from the list', async () => {
    const { request } = await build()
    // The whole message as the provider would get it, not only the question.
    const sent = JSON.stringify(messageBody(request))
    for (const secret of [String(start.lat), String(start.lon), SAMPLE_HOME.id, SAMPLE_HOME.label, SAMPLE_HOME.address_text ?? '', 'Sampletown']) {
      // Home sits on a whole tenth of a degree, which no edge of the box may echo.
      expect(new RegExp(`(?<![\\d.])${secret.replace(/[.]/g, '\\.')}(?![\\d])`).test(sent), secret).toBe(false)
    }
    const places = await rowsOf<{ name: string }>('SELECT name FROM places')
    expect(places.length).toBeGreaterThan(30)
    for (const { name } of places) expect(sent).not.toContain(name)
    expect(sent).not.toContain('user_location')
  })

  it('carries the box, the state, the kinds, the walk and that it should be isolated', async () => {
    const { request, region, kinds } = await build()
    expect(request.question).toContain(`latitude ${region.south} to ${region.north}, longitude ${region.west} to ${region.east}`)
    expect(request.question).toContain('Only in: Sample State.')
    expect(request.question).toContain('The kinds of place wanted: Ruins, Industrial.')
    expect(request.question).toContain('about 60 minutes')
    expect(request.question).toContain('isolated')
    expect(kinds.map((kind) => kind.slug)).toEqual(['ruins', 'industrial'])
    expect((await build({ ...SAMPLE_ASK, tags: [], isolated: false })).kinds).toHaveLength(3)
    expect((await build({ ...SAMPLE_ASK, isolated: false })).request.question).not.toContain('isolated')
  })

  it('carries the ceilings, the blocked sites and the effort', async () => {
    await setSetting('ai.dig_max_searches', 3)
    await setSetting('ai.dig_max_fetches', 2)
    const { request } = await build()
    expect(request).toMatchObject({ mode: 'direct', effort: 'medium', max_output_tokens: 16_000, paused: [] })
    expect(request.tools).toMatchObject({ max_searches: 3, max_fetches: 2, max_page_tokens: 15_000 })
    expect(request.tools.blocked_domains).toContain('atlasobscura.com')
    const body = JSON.stringify(messageBody(request))
    expect(body).toContain('"max_uses":3')
    expect(body).toContain('"max_uses":2')
    expect(body.match(/atlasobscura\.com/g)).toHaveLength(2)
  })
})

describe('the rough box', () => {
  it('is pushed out to the grid, so it does not sit around the start point', async () => {
    const settings = await loadSettings(env.DB)
    const near = { lat: 30.52, lon: -39.44 }
    const region = regionFor({ ...SAMPLE_ASK, drive_min: 20 }, near, settings)
    // 30 minutes at 1.2 km is 36 km, about a third of a degree up and down.
    expect(region).toEqual({ south: 30, west: -40, north: 31, east: -39, states: ['zz'] })
    // Every start point near by gives the same box.
    expect(regionFor({ ...SAMPLE_ASK, drive_min: 20 }, { lat: 30.42, lon: -39.56 }, settings)).toEqual(region)
    // The invented towns stay inside it.
    for (const town of Object.values(TOWNS)) expect(town.lat > region.south && town.lat < region.north).toBe(true)
  })

  it('names no state that is off, or that is far away', async () => {
    await setSetting('sources.states', ['zz', 'me'])
    expect(regionFor(SAMPLE_ASK, start, await loadSettings(env.DB)).states).toEqual(['zz'])
    await setSetting('sources.states', ['me'])
    expect(regionFor(SAMPLE_ASK, start, await loadSettings(env.DB)).states).toEqual([])
  })
})
