import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDatabase, env, rowsOf } from '../../../../tests/worker/db.ts'
import { type PlaceFacts, type Rating, TasteScore, type TasteVerdict } from '../../../shared/contracts/core.ts'
import { newId } from '../../../shared/ids.ts'
import { createPlace, setFact, tagPlace, writesOf } from '../../core/places.ts'
import { applyWrites, insertRow } from '../../core/writes.ts'
import { settingWrite } from '../../lib/settings.ts'
import { CARDS_SQL, loadTaste, scorePlace } from './index.ts'

const AT = '2026-12-01T12:00:00.000Z'

interface Walked {
  name?: string
  tags?: string[]
  rating: Rating
  would_come_back?: boolean
  walk_m?: number
  isolated?: 'yes' | 'no'
}

/** A walk with its card at a place of its own. */
async function walked({ name = 'Sample Weir', tags = [], rating, would_come_back, walk_m, isolated }: Walked, day = 1): Promise<string> {
  const from = { source: 'owner', checked_at: AT }
  let place = createPlace({ name, source: 'owner', at_point: { lat: 30.5, lon: -39.5 }, at: AT })
  if (walk_m !== undefined) place = setFact(place, { fact: 'walk-m', value: walk_m, ...from })
  if (isolated) place = setFact(place, { fact: 'isolated', value: isolated, ...from, source: 'card' })
  place = tagPlace(place, tags, { source: 'owner', at: AT, known: new Set(tags) }).draft
  const id = newId()
  await applyWrites(env.DB, [
    ...writesOf(place),
    insertRow('walks', { id, place_id: place.place.id, parking_spot_id: null, walked_on: `2026-11-${String(day).padStart(2, '0')}`, origin: 'log', memo: null, created_at: AT }),
    insertRow('cards', { walk_id: id, rating, parking: null, people: null, access_problem: null, would_come_back: would_come_back === undefined ? null : would_come_back ? 1 : 0, note: 'Owls.', created_at: AT, updated_at: AT }),
  ])
  return place.place.id
}
const correct = (key: string, verdict: TasteVerdict) => env.DB.prepare('INSERT INTO taste_corrections (key, verdict, updated_at) VALUES (?, ?, ?)').bind(key, verdict, AT).run()

const facts = (...tags: string[]): PlaceFacts => ({ place_id: newId(), tags, land_kind: null, walk_m: null, isolated: 'unknown', parking_kind: null })
const score = async (...tags: string[]) => scorePlace(await loadTaste(env), facts(...tags))

beforeEach(emptyDatabase)

describe('what the cards say', () => {
  it('says nothing with no cards', async () => {
    expect(scorePlace(await loadTaste(env), { ...facts('ruins'), walk_m: 2000, isolated: 'yes', land_kind: 'state-forest', parking_kind: 'lot' })).toEqual({ score: 0, reasons: [] })
  })

  it('puts a kind of place that was loved three times first, and says why with a real walk', async () => {
    for (const day of [1, 3, 2]) await walked({ name: day === 3 ? 'Example Mill Ruins' : 'Sample Lime Works', tags: ['ruins'], rating: 'loved' }, day)
    const [ruins, cemetery] = [await score('ruins'), await score('cemetery')]
    expect(ruins.score).toBeGreaterThan(cemetery.score)
    // The latest loved walk is the one named.
    expect(ruins.reasons).toEqual([{ key: 'tag:ruins', from: 'learned', walks: 3, loved: 3, example: 'Example Mill Ruins' }])
    expect(cemetery).toEqual({ score: 0, reasons: [] })
    // Its name is still there once the ask has read it back.
    expect(TasteScore.parse(ruins).reasons[0]!.example).toBe('Example Mill Ruins')
  })

  it('moves less for one card than for three of the same', async () => {
    await walked({ tags: ['ruins'], rating: 'loved' })
    for (let i = 0; i < 3; i++) await walked({ tags: ['water'], rating: 'loved' })
    const [one, three] = [(await score('ruins')).score, (await score('water')).score]
    expect(one).toBeGreaterThan(0)
    expect(three).toBeGreaterThan(one)
  })

  it('goes down for never again and for would not come back, and a rating alone still votes', async () => {
    await walked({ tags: ['urban'], rating: 'never-again' })
    await walked({ tags: ['water'], rating: 'fine', would_come_back: false })
    await walked({ tags: ['ruins'], rating: 'loved' })
    await walked({ tags: ['nature'], rating: 'loved', would_come_back: true })
    const [urban, water, ruins, nature] = [await score('urban'), await score('water'), await score('ruins'), await score('nature')]
    expect(urban.score).toBeLessThan(water.score)
    expect(water.score).toBeLessThan(0)
    expect(ruins.score).toBeGreaterThan(0)
    expect(nature.score).toBeGreaterThan(ruins.score)
    // What is against a place is no reason to pick it.
    expect([...urban.reasons, ...water.reasons]).toEqual([])
  })

  it('reads how long the walk is and who was there, by the edges in the settings', async () => {
    await walked({ rating: 'loved', walk_m: 7000, isolated: 'yes' })
    const place = { ...facts(), walk_m: 6000, isolated: 'yes' as const }
    expect(scorePlace(await loadTaste(env), place).reasons.map((reason) => reason.key)).toEqual(['isolated:yes', 'walk:long'])
    await applyWrites(env.DB, [settingWrite('taste.long_walk_m', 6500, AT)])
    expect(scorePlace(await loadTaste(env), place).reasons.map((reason) => reason.key)).toEqual(['isolated:yes'])
  })

  it('lets a walk from the seed vote, with no day and a card that holds the rating alone', async () => {
    await walked({ name: 'Sample Timber Bridge', tags: ['rail-bed'], rating: 'loved' })
    await walked({ name: 'Mock Schoolhouse', tags: ['urban'], rating: 'never-again' })
    await applyWrites(env.DB, [
      { sql: `UPDATE walks SET origin = 'seed', walked_on = NULL`, params: [] },
      { sql: 'UPDATE cards SET note = NULL', params: [] },
    ])
    const bare = { origin: 'seed', walked_on: null, parking: null, people: null, access_problem: null, would_come_back: null, note: null }
    expect(await rowsOf('SELECT w.origin, w.walked_on, c.rating, c.parking, c.people, c.access_problem, c.would_come_back, c.note FROM walks w JOIN cards c ON c.walk_id = w.id ORDER BY c.rating')).toEqual([
      { ...bare, rating: 'loved' },
      { ...bare, rating: 'never-again' },
    ])
    const [bridge, school] = [await score('rail-bed'), await score('urban')]
    expect(bridge.score).toBeGreaterThan(0)
    expect(bridge.reasons).toEqual([{ key: 'tag:rail-bed', from: 'learned', walks: 1, loved: 1, example: 'Sample Timber Bridge' }])
    expect(school.score).toBeLessThan(0)
  })
})

describe('corrections', () => {
  it('override what was learned, and their reason says so', async () => {
    for (let i = 0; i < 3; i++) await walked({ tags: ['ruins'], rating: 'loved' })
    const learned = await score('ruins')
    await correct('tag:ruins', 'less')
    await correct('tag:cemetery', 'more')
    const [ruins, cemetery] = [await score('ruins'), await score('cemetery')]
    expect(ruins).toEqual({ score: -0.8, reasons: [] })
    expect(cemetery).toEqual({ score: 0.8, reasons: [{ key: 'tag:cemetery', from: 'correction', walks: 0, loved: 0, verdict: 'more' }] })
    expect(learned.score).toBeLessThan(cemetery.score)
  })

  it('do no harm when a stored one names no signal', async () => {
    await walked({ tags: ['ruins'], rating: 'loved' })
    const before = await score('ruins')
    for (const key of ['ruins', 'mood:eerie']) await correct(key, 'more')
    expect((await score('ruins')).score).toBe(before.score)
  })

  it('leave an ignored signal out of the score altogether', async () => {
    for (let i = 0; i < 3; i++) await walked({ tags: ['ruins', 'water'], rating: 'loved' })
    await correct('tag:water', 'neutral')
    const alone = await score('ruins')
    const both = await score('ruins', 'water')
    expect(both.score).toBe(alone.score)
    expect(both.reasons.map((reason) => reason.key)).toEqual(['tag:ruins'])
    expect(await score('water')).toEqual({ score: 0, reasons: [] })
  })
})

describe('what taste never does', () => {
  it('reads no note, in one statement over the cards', async () => {
    expect(CARDS_SQL).not.toMatch(/note|\*/i)
    // It is the only statement that reads a card.
    const seen: string[] = []
    const DB = {
      prepare: (sql: string) => {
        seen.push(sql)
        return env.DB.prepare(sql)
      },
    }
    await walked({ tags: ['ruins'], rating: 'loved' })
    const taste = await loadTaste({ ...env, DB: DB as unknown as typeof env.DB })
    expect(seen.filter((sql) => /\bcards\b/.test(sql))).toEqual([CARDS_SQL])
    expect(JSON.stringify([...taste.signals])).not.toContain('Owls')
  })

  it('gives no reason without a card or a correction behind it', async () => {
    const loved = await walked({ name: 'Test Overlook Ruins', tags: ['ruins'], rating: 'loved' })
    for (let i = 0; i < 5; i++) await walked({ tags: ['urban'], rating: 'fine', would_come_back: true })
    const taste = await loadTaste(env)
    for (const tag of ['ruins', 'urban', 'quirky', 'nature']) {
      for (const reason of scorePlace(taste, facts(tag)).reasons) expect(reason.loved > 0 || reason.from === 'correction').toBe(true)
    }
    // The only loved walk was at this very place: that says nothing about it.
    expect(scorePlace(taste, { ...facts('ruins'), place_id: loved }).reasons).toEqual([])
    expect(await rowsOf('SELECT key FROM taste_corrections')).toEqual([])
  })
})
