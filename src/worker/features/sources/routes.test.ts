import { beforeEach, describe, expect, it } from 'vitest'
import { fixtureId } from '../../../../fixtures/sample-county/index.ts'
import { call } from '../../../../tests/worker/app.ts'
import { env, loadSample, rowsOf } from '../../../../tests/worker/db.ts'
import { SourcesAnswer } from '../../../shared/contracts/sources.ts'
import { applyWrites, insertRow } from '../../core/writes.ts'

beforeEach(() => loadSample({ home: true }))

const sources = async () => SourcesAnswer.parse(await (await call('/api/v1/sources')).json())

describe('the sources', () => {
  it('credits each national source in the words it asks for, and an agency once its data is on', async () => {
    const words = (await sources()).credits.map((credit) => credit.words)
    expect(words).toEqual(['© OpenStreetMap contributors', 'Geofabrik', 'Protected Areas Database of the United States, U.S. Geological Survey', 'Wikidata', 'National Register of Historic Places, National Park Service'])
    await applyWrites(env.DB, [insertRow('source_pulls', { id: fixtureId('pull', 90), source: 'zz-parks', state_key: 'zz', status: 'done', rows_written: 12, started_at: '2026-12-03T10:00:00.000Z' })])
    expect((await sources()).credits.map((credit) => credit.key)).toContain('zz-parks')
  })

  it('answers the last pull for each source and state', async () => {
    const before = (await sources()).pulls
    expect(before.map(({ source, state_key, status }) => [source, state_key, status])).toEqual([
      ['osm', 'zz', 'done'],
      ['padus', 'zz', 'paused'],
    ])
    await applyWrites(env.DB, [insertRow('source_pulls', { id: fixtureId('pull', 91), source: 'osm', state_key: 'zz', status: 'running', rows_written: 3, started_at: '2026-12-30T10:00:00.000Z' })])
    const after = (await sources()).pulls
    expect(after).toHaveLength(2)
    expect(after[0]).toMatchObject({ source: 'osm', status: 'running', rows_written: 3, finished_at: null })
  })
})

describe('the states that are on', () => {
  it('are a list of lower-case state keys and nothing else', async () => {
    const put = (value: unknown) => call('/api/v1/settings/sources.states', { method: 'PUT', json: { value } })
    expect((await put(['zz', 'mn'])).status).toBe(200)
    for (const wrong of [['ZZ'], ['zzz'], 'zz', [1], { zz: true }]) expect((await put(wrong)).status, JSON.stringify(wrong)).toBe(400)
    expect(await rowsOf(`SELECT value FROM settings WHERE key = 'sources.states'`)).toEqual([{ value: '["zz","mn"]' }])
  })
})
