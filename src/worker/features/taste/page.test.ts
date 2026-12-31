import { beforeEach, describe, expect, it } from 'vitest'
import { call } from '../../../../tests/worker/app.ts'
import { emptyDatabase, env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import type { PlaceFacts } from '../../../shared/contracts/core.ts'
import { TastePage } from '../../../shared/contracts/taste.ts'
import { newId } from '../../../shared/ids.ts'
import { loadTaste, scorePlace } from './index.ts'

const read = async () => TastePage.parse(await (await call('/api/v1/taste')).json())
const correct = (key: string, body: unknown) => call(`/api/v1/taste/corrections/${encodeURIComponent(key)}`, { method: 'PUT', json: body })
const back = (key: string) => call(`/api/v1/taste/corrections/${encodeURIComponent(key)}`, { method: 'DELETE' })
const railBed: PlaceFacts = { place_id: newId(), tags: ['rail-bed'], land_kind: null, walk_m: null, isolated: 'unknown', parking_kind: null }
const score = async () => scorePlace(await loadTaste(env), railBed).score

beforeEach(() => loadSample({ home: true }))

describe('the taste page', () => {
  it('has each signal in its group, with its words and the walks behind it', async () => {
    const page = await read()
    const [counted] = await rowsOf<{ walks: number; loved: number }>(
      `SELECT count(*) AS walks, sum(c.rating = 'loved') AS loved FROM cards c JOIN walks w ON w.id = c.walk_id JOIN place_tags t ON t.place_id = w.place_id WHERE t.tag_slug = 'rail-bed'`,
    )
    expect(counted!.walks).toBeGreaterThan(1)
    expect(page.signals.find((signal) => signal.key === 'tag:rail-bed')).toMatchObject({ group: 'tag', label: 'Rail bed', ...counted, verdict: null, lean: 'likes' })
    // Every kind of place on the list is there, walked or not.
    const tags = await rowsOf<{ slug: string }>('SELECT slug FROM tags WHERE active = 1 ORDER BY sort')
    expect(page.signals.filter((signal) => signal.group === 'tag').map((signal) => signal.key)).toEqual(tags.map((tag) => `tag:${tag.slug}`))
    expect(page.signals.filter((signal) => signal.walks === 0).every((signal) => signal.lean === 'none')).toBe(true)
    expect(page.cards).toBe((await rowsOf('SELECT 1 FROM cards')).length)
  })

  it('takes more, less and ignore, and goes back to what was learned', async () => {
    const learned = await score()
    const said: Record<string, number> = {}
    for (const verdict of ['more', 'less', 'neutral'] as const) {
      const page = TastePage.parse(await (await correct('tag:rail-bed', { verdict })).json())
      expect(page.signals.find((signal) => signal.key === 'tag:rail-bed')!.verdict).toBe(verdict)
      said[verdict] = await score()
    }
    expect(said.more).toBeGreaterThan(learned)
    expect(said.less).toBeLessThan(learned)
    expect(said.neutral).toBe(0)
    expect(await rowsOf('SELECT key, verdict FROM taste_corrections')).toEqual([{ key: 'tag:rail-bed', verdict: 'neutral' }])
    expect((await back('tag:rail-bed')).status).toBe(200)
    expect(await rowsOf('SELECT key FROM taste_corrections')).toEqual([])
    expect(await score()).toBe(learned)
  })

  it('refuses a key that is not a signal, and a word that is not a verdict', async () => {
    for (const key of ['tag:no-such-tag', 'walk:endless', 'ruins', 'land:', 'dogs:allowed']) expect((await correct(key, { verdict: 'more' })).status, key).toBe(422)
    expect((await back('tag:no-such-tag')).status).toBe(422)
    expect((await correct('walk:long', { verdict: 'always' })).status).toBe(400)
    expect(await rowsOf('SELECT key FROM taste_corrections')).toEqual([])
  })

  it('holds no card’s note', async () => {
    await env.DB.prepare(`UPDATE cards SET note = 'Owls in the wheel pit.'`).run()
    expect(await (await call('/api/v1/taste')).text()).not.toMatch(/owls|note/i)
  })

  it('has nothing learned on an empty database', async () => {
    await emptyDatabase()
    const page = await read()
    expect(page.cards).toBe(0)
    expect(page.signals.every((signal) => signal.walks === 0 && signal.lean === 'none' && signal.verdict === null)).toBe(true)
  })
})
