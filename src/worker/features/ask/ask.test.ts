import { beforeEach, describe, expect, it } from 'vitest'
import { PICKABLE_IDS, SAMPLE_HOME, fixtureId, placeId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { AskAnswer, AskFormAnswer, PresetsAnswer, type ShownPlace, StoredAsk } from '../../../shared/contracts/ask.ts'
import type { Ask } from '../../../shared/contracts/core.ts'
import type { SettingKey } from '../../../shared/settings/index.ts'
import { newId } from '../../../shared/ids.ts'
import { SHOWN_SPOT_ID_SQL } from '../../core/pickable.ts'
import { applyWrites } from '../../core/writes.ts'
import { loadSettings, settingWrite } from '../../lib/settings.ts'
import { FITS_MAX, findFits } from './find.ts'

const HOME = SAMPLE_HOME.id
const anAsk = (over: Partial<Ask> = {}): Ask => ({ version: 1, start_point_id: HOME, drive_min: 40, walk_min: 20, tags: [], isolated: false, ...over })
const post = (ask: Ask, id = newId()) => call('/api/v1/ask', { method: 'POST', json: { id, ask } })
const answerTo = async (over: Partial<Ask> = {}, id?: string) => AskAnswer.parse(await (await post(anAsk(over), id)).json())
const names = (places: ShownPlace[]) => places.map((place) => place.name)
const everyone = (answer: AskAnswer) => [...answer.picks, ...answer.wildcards, ...answer.already_been, ...answer.extras]
const run = (sql: string, ...values: unknown[]) => env.DB.prepare(sql).bind(...values).run()
const set = (values: Partial<Record<SettingKey, number>>) => applyWrites(env.DB, Object.entries(values).map(([key, value]) => settingWrite(key as SettingKey, value as never, new Date().toISOString())))

/** The drive to the spot each place shows. A place that is not named has no drive, so it can not be shown. */
async function drives(minutes: Record<string, number>, method = 'routed') {
  await run('DELETE FROM drive_times')
  for (const [name, min] of Object.entries(minutes)) {
    await run(
      `INSERT INTO drive_times (start_point_id, parking_spot_id, drive_min, method, computed_at) SELECT ?, COALESCE(${SHOWN_SPOT_ID_SQL}, (SELECT id FROM parking_spots WHERE place_id = p.id)), ?, ?, '2026-12-01T12:00:00.000Z' FROM places p WHERE p.id = ?`,
      HOME, min, method, placeId(name),
    )
  }
}

beforeEach(() => loadSample({ home: true }))

describe('the drive', () => {
  it('prefers 35 to 45 for 40 minutes, accepts 30 to 50, and shows nothing outside', async () => {
    const minutes = { 'Example Mill Ruins': 35, 'Testbury Quarry Pond': 40, 'Demo Kiln Row': 45, 'Fixture Brickworks': 30, 'Example Ghost Town': 34, 'Example Ore Dock': 46, 'Fixture Tannery': 50, 'Mock Harbor Cannery': 29, 'Test Range Bunkers': 51 }
    await drives(minutes)
    // Only the drive differs.
    await run('UPDATE places SET walk_m = 1400 WHERE walk_m IS NOT NULL')
    await set({ 'ask.picks': 10, 'ask.wildcards': 0 })
    const answer = await answerTo()
    expect(answer.band).toEqual({ from: 30, to: 50 })
    expect(answer.picks.map((pick) => pick.drive_min).slice(0, 3).sort()).toEqual([35, 40, 45])
    expect(answer.picks.map((pick) => pick.drive_min).slice(3).sort()).toEqual([30, 34, 46, 50])
  })

  it('says when too few fit, and never widens the band', async () => {
    await drives({ 'Example Mill Ruins': 40, 'Mock Harbor Cannery': 29, 'Test Range Bunkers': 51 }, 'estimate')
    const answer = await answerTo()
    expect(names(everyone(answer))).toEqual(['Example Mill Ruins'])
    expect(answer.notes).toMatchObject({ too_few: true, estimates: true })
    expect(answer.notes.drives_todo).toBeGreaterThan(10)
    expect(answer.picks[0]!.drive_method).toBe('estimate')
  })
})

/** Adds so many copies of a row, each a place of its own. `change` gives a column's value for copy number `n.i`. */
async function copies(count: number, table: 'places' | 'parking_spots', id: string, change: Record<string, string>) {
  const columns = (await rowsOf<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`)).map(({ name }) => name)
  await run(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map((name) => change[name] ?? `t.${name}`).join(', ')} FROM ${table} t, n WHERE t.id = ?`,
    count, id,
  )
}

describe('a very long list', () => {
  it('reads no more than it has to, and still finds what was asked for, what was walked and what is to be seen', async () => {
    const [mill, spot] = [placeId('Example Mill Ruins'), fixtureId('spot', 1, 1)]
    // None of the copies has a tag, and each is just the drive asked for.
    const [place, parking] = ['1', '2'].map((kind) => `printf('01930000-000${kind}-7000-8000-9%011d', n.i)`) as [string, string]
    await drives({ 'Fixture Tannery': 50, 'Sample County Rail Bed': 50, 'Demo Smokestack': 50 })
    await copies(2100, 'places', mill, { id: place, name: "'Sample Ruin ' || n.i", source_ref: "'node/-9' || n.i" })
    await copies(2100, 'parking_spots', spot, { id: parking, place_id: place, source_ref: "'node/-8' || n.i" })
    await run("INSERT INTO drive_times (start_point_id, parking_spot_id, drive_min, method, computed_at) SELECT ?, id, 40, 'routed', '2026-12-01T12:00:00.000Z' FROM parking_spots WHERE id LIKE '01930000-0002-7000-8000-9%'", HOME)

    expect(await findFits(env.DB, anAsk(), await loadSettings(env.DB))).toHaveLength(FITS_MAX)
    expect((await answerTo()).picks).toHaveLength(3)
    const answer = await answerTo({ tags: ['ruins'] })
    expect([names(answer.picks), names(answer.already_been), names(answer.extras)]).toEqual([['Fixture Tannery'], [], ['Demo Smokestack']])
    expect(names((await answerTo({ tags: ['rail-bed'] })).already_been)).toEqual(['Sample County Rail Bed'])
  })
})

describe('what may be shown', () => {
  const NAME = 'Fixture Tannery'
  const place = (change: string) => [`UPDATE places SET ${change} WHERE id = ?`]
  const spot = (change: string) => [`UPDATE parking_spots SET ${change} WHERE place_id = ?`]

  // The cases of docs/adr/0003, decision 10, each differing from the first in one thing.
  it.each([
    [true, 'the first case', []],
    [true, 'dogs unknown', place(`dogs = 'unknown'`)],
    [false, 'dogs banned', place(`dogs = 'banned'`)],
    [false, 'access view-only', place(`access = 'view-only'`)],
    [false, 'access unknown', place(`access = 'unknown'`)],
    [false, 'access private', place(`access = 'private'`)],
    [false, 'no parking spot', ['DELETE FROM checks WHERE place_id = ?', 'DELETE FROM drive_times WHERE parking_spot_id IN (SELECT id FROM parking_spots WHERE place_id = ?)', 'DELETE FROM parking_spots WHERE place_id = ?']],
    [false, 'its only spot flagged', spot(`state = 'flagged'`)],
    [false, 'its only spot gone', spot(`state = 'gone'`)],
    [false, 'a reach that is unknown', spot(`reach = 'unknown', walk_to_place_m = NULL`)],
    [false, 'a candidate', place(`state = 'candidate'`)],
    [false, 'rated never again', place(`state = 'retired', retired_reason = 'never-again'`)],
  ])('is %s for %s', async (expected, _case, changes) => {
    await drives({ [NAME]: 40 })
    for (const sql of changes) await run(sql, placeId(NAME))
    const answer = await answerTo()
    expect(names(everyone(answer))).toEqual(expected ? [NAME] : [])
    expect(names(answer.picks)).toEqual(expected ? [NAME] : [])
  })

  it('never picks a walked place, and shows it as already been', async () => {
    await drives({ 'Sample County Rail Bed': 40, [NAME]: 40 })
    const answer = await answerTo()
    expect(names(answer.picks)).toEqual([NAME])
    expect(names(answer.wildcards)).toEqual([])
    expect(answer.already_been).toMatchObject([{ name: 'Sample County Rail Bed', role: 'already-been', last_walked_on: '2026-11-08' }])
  })

  it('shows one standout to look at from the road, marked, and never as a pick', async () => {
    await drives({ 'Mockford Grain Elevator': 40, 'Demo Smokestack': 40, 'Example Water Tower': 40 })
    const answer = await answerTo({ tags: ['quirky'] })
    expect(answer.extras).toMatchObject([{ name: 'Mockford Grain Elevator', role: 'extra', access: 'view-only' }])
    expect([...answer.picks, ...answer.wildcards]).toEqual([])
  })
})

describe('the walk and the quiet', () => {
  it('leaves out a place with too little walking, and ranks a closer walk higher', async () => {
    await drives({ 'Example Mill Ruins': 40, 'Testbury Quarry Pond': 40, 'Demo Kiln Row': 40, 'Fixture Brickworks': 40 })
    // An hour is 4,200 m, and 0.6 of it is 2,520.
    for (const [name, walk_m] of [['Example Mill Ruins', 2519], ['Testbury Quarry Pond', 2520], ['Demo Kiln Row', 14_000], ['Fixture Brickworks', 4000]] as const) await run('UPDATE places SET walk_m = ? WHERE id = ?', walk_m, placeId(name))
    expect(names((await answerTo({ walk_min: 60 })).picks)).toEqual(['Fixture Brickworks', 'Testbury Quarry Pond', 'Demo Kiln Row'])
  })

  it('with isolated on, drops a busy place and puts one not known after every quiet one', async () => {
    // The quiet one has the worst drive and the worst walk of the three.
    await drives({ 'Mock Harbor Cannery': 40, 'Demo Kiln Row': 40, 'Sample Creek Wildlife Area': 50 })
    const quiet = await answerTo({ isolated: true })
    expect(quiet.picks.map((pick) => [pick.name, pick.isolated])).toEqual([['Sample Creek Wildlife Area', 'yes'], ['Demo Kiln Row', 'unknown']])
    expect(names((await answerTo()).picks)).toHaveLength(3)
  })
})

describe('three picks and a wildcard', () => {
  beforeEach(async () => {
    expect((await call('/api/v1/drive/batch', { method: 'POST', json: { start_point_id: HOME } })).status).toBe(200)
  })

  it('come from Sample County, each with its parking', async () => {
    const answer = await answerTo({ tags: ['industrial', 'water'] })
    expect(answer.picks).toHaveLength(3)
    expect(answer.wildcards).toHaveLength(1)
    const shown = [...answer.picks, ...answer.wildcards]
    expect(new Set(shown.map((place) => place.place_id)).size).toBe(4)
    for (const place of shown) {
      expect(PICKABLE_IDS).toContain(place.place_id)
      expect(place.last_walked_on).toBeNull()
      expect(place.drive_min).toBeGreaterThanOrEqual(30)
      expect(place.drive_min).toBeLessThanOrEqual(50)
      expect(place.spot).toMatchObject({ place_id: place.place_id, state: 'ok' })
      expect(place.spot.reach).not.toBe('unknown')
    }
    for (const pick of answer.picks) expect(pick.tags.some((tag) => ['industrial', 'water'].includes(tag.slug))).toBe(true)
    // The owner has walked at none of the places with that tag.
    expect(answer.wildcards[0]!.unusual).toMatchObject({ walks: 0 })
    expect(answer.picks.every((pick) => pick.unusual === null)).toBe(true)
    expect(answer.notes).toEqual({ too_few: false, estimates: false, drives_todo: 0 })
  })

  it('follow the settings in number', async () => {
    await set({ 'ask.picks': 2, 'ask.wildcards': 2, 'ask.already_been_max': 0, 'ask.extras_max': 0 })
    const answer = await answerTo()
    expect([answer.picks.length, answer.wildcards.length, answer.already_been.length, answer.extras.length]).toEqual([2, 2, 0, 0])
    await set({ 'ask.wildcards': 0 })
    expect((await answerTo()).wildcards).toEqual([])
  })

  it('takes the wildcard from what the owner has walked least', async () => {
    await drives({ 'Example Ghost Town': 40, 'Sample Sculpture Field': 40, 'Fixture Tannery': 40, 'Testbury Quarry Pond': 40, 'Demo Kiln Row': 40 })
    await run(`UPDATE places SET walk_m = 1000 WHERE id = ?`, placeId('Sample Sculpture Field'))
    // The owner has walked at tags industrial, water and abandoned, and never at a quirky place.
    const answer = await answerTo({ tags: ['industrial', 'water'] })
    expect(answer.wildcards).toMatchObject([{ name: 'Sample Sculpture Field', role: 'wildcard', unusual: { tag: 'quirky', label: 'Quirky', walks: 0 } }])
  })
})

describe('what is kept', () => {
  it('is the ask and each place shown, and the one that was chosen', async () => {
    await drives({ 'Example Mill Ruins': 40, 'Fixture Tannery': 42, 'Sample County Rail Bed': 38, 'Mockford Grain Elevator': 40 })
    const id = newId()
    const answer = await answerTo({ tags: ['ruins', 'nature'] }, id)
    // Sent again, as after a lost answer: still one ask.
    await answerTo({ tags: ['ruins', 'nature'] }, id)
    expect((await post(anAsk({ drive_min: 60 }), id)).status).toBe(409)
    const stored = async () => StoredAsk.parse(await (await call(`/api/v1/ask/${id}`)).json())
    expect((await stored()).ask).toEqual(answer.ask)
    expect((await stored()).shown.map((row) => [row.role, row.rank, row.place_id, row.parking_spot_id, row.drive_min])).toEqual(
      [...answer.picks.map((place, i) => ['pick', i + 1, place] as const), ['already-been', 1, answer.already_been[0]!] as const, ['extra', 1, answer.extras[0]!] as const].map(([role, rank, place]) => [role, rank, place.place_id, place.spot.id, place.drive_min]),
    )
    expect(await rowsOf('SELECT id FROM asks')).toHaveLength(1)

    const chooseIt = (place_id: string) => call(`/api/v1/ask/${id}/chosen`, { method: 'PUT', json: { place_id } })
    for (const name of ['Example Mill Ruins', 'Fixture Tannery']) expect((await chooseIt(placeId(name))).status).toBe(200)
    expect((await stored()).shown.filter((row) => row.chosen_at).map((row) => row.place_id)).toEqual([placeId('Fixture Tannery')])
    expect((await chooseIt(placeId('Example Ghost Town'))).status).toBe(404)
  })

  it('says what each place it showed may be shown as now', async () => {
    const names = ['Example Mill Ruins', 'Fixture Tannery', 'Testbury Quarry Pond', 'Sample County Rail Bed', 'Mockford Grain Elevator']
    await drives(Object.fromEntries(names.map((name) => [name, 40])))
    await set({ 'ask.wildcards': 0 })
    const { id } = await answerTo()
    const now = async () => {
      const { shown } = StoredAsk.parse(await (await call(`/api/v1/ask/${id}`)).json())
      return Object.fromEntries(names.map((name) => [name, shown.find((row) => row.place_id === placeId(name))!.role_now]))
    }
    const asShown = { 'Example Mill Ruins': 'pick', 'Fixture Tannery': 'pick', 'Testbury Quarry Pond': 'pick', 'Sample County Rail Bed': 'already-been', 'Mockford Grain Elevator': 'extra' }
    expect(await now()).toEqual(asShown)

    await run(`UPDATE places SET state = 'retired', retired_reason = 'never-again' WHERE id = ?`, placeId('Example Mill Ruins'))
    await run('UPDATE walks SET place_id = ? WHERE place_id = ?', placeId('Fixture Tannery'), placeId('Sample County Rail Bed'))
    await run(`UPDATE parking_spots SET state = 'flagged' WHERE place_id = ?`, placeId('Testbury Quarry Pond'))
    await run(`UPDATE places SET access = 'private' WHERE id = ?`, placeId('Mockford Grain Elevator'))
    expect(await now()).toEqual({ ...asShown, 'Example Mill Ruins': null, 'Fixture Tannery': 'already-been', 'Testbury Quarry Pond': null, 'Mockford Grain Elevator': null })
  })

  it('refuses a drive past the longest, a start point out of use, and an id that is no id', async () => {
    expect((await post(anAsk({ drive_min: 125 }))).status).toBe(400)
    expect((await post(anAsk({ start_point_id: fixtureId('start', 9) }))).status).toBe(404)
    expect((await call('/api/v1/ask/form-letter')).status).toBe(404)
    expect(await rowsOf('SELECT id FROM asks')).toHaveLength(0)
  })

  it('has presets to save, change and remove, and a form that opens with the last ask', async () => {
    const form = async () => AskFormAnswer.parse(await (await call('/api/v1/ask/form')).json())
    expect(await form()).toMatchObject({ last: null, presets: [], limits: { max_drive_min: 120, flex_accept_min: 10, walk_pace_m_per_min: 70 } })
    expect((await form()).tags.slice(0, 2).map((tag) => tag.label)).toEqual(['Abandoned', 'Ruins'])

    const put = async (preset: object) => PresetsAnswer.parse(await (await call('/api/v1/ask/presets', { method: 'PUT', json: preset })).json()).presets
    const [near, far] = [{ id: newId(), name: 'Short and close', ask: anAsk({ drive_min: 20 }), sort: 2 }, { id: newId(), name: 'Long Sunday', ask: anAsk({ drive_min: 90 }), sort: 1 }]
    await put(near)
    expect(await put(far)).toEqual([far, near])
    expect(await put({ ...far, name: 'Long Saturday', sort: 3 })).toEqual([near, { ...far, name: 'Long Saturday', sort: 3 }])
    const left = PresetsAnswer.parse(await (await call(`/api/v1/ask/presets/${near.id}`, { method: 'DELETE' })).json())
    expect(left.presets.map((preset) => preset.name)).toEqual(['Long Saturday'])

    await answerTo({ drive_min: 55, tags: ['ruins'] })
    expect(await form()).toMatchObject({ last: { drive_min: 55, tags: ['ruins'] }, presets: [{ name: 'Long Saturday' }] })
  })
})
