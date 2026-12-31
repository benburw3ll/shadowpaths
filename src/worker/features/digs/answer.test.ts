// How each end of the model's turn is taken (docs/adr/0006, decision 3), with the fake client.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDatabase, env } from '../../../../tests/worker/db.ts'
import { findsIn, pagesRead, research } from './answer.ts'
import { type FakeAnswer, fakeModelClient } from './model/fake.ts'
import { ModelCallError } from './model/types.ts'
import { SAMPLE_REQUEST, addDig, ledger, recordProviderLimit, setSetting } from './testing.ts'

beforeEach(async () => {
  await emptyDatabase()
  await recordProviderLimit()
})

async function ask(...answers: (FakeAnswer | ModelCallError)[]) {
  const client = fakeModelClient(answers)
  const dig = await addDig('running')
  const came = await research(env, dig, SAMPLE_REQUEST, { client, max_continues: 2, deadline: Date.now() + 60_000 })
  return { client, came }
}

const found = { json: { finds: [{ name: 'One' }] }, read: ['https://example.com/a'] }

describe('the end of the turn', () => {
  it('reads a turn that ended', async () => {
    const { came, client } = await ask(found)
    expect(came).toEqual({ ok: true, text: JSON.stringify(found.json), read: found.read, searches: 6, fetches: 4 })
    expect(client.sent).toHaveLength(1)
  })

  it.each([
    ['max_tokens', 'max-tokens'],
    ['refusal', 'refusal'],
    ['schema_enforcement_failed', 'schema'],
    ['something_new', 'bad-answer'],
  ])('fails a turn that ended with %s, and never sends it again', async (stop, reason) => {
    const { came, client } = await ask({ ...found, stop })
    expect(came).toMatchObject({ ok: false, reason })
    expect(client.sent).toHaveLength(1)
  })

  it('sends a paused turn back as it came, and keeps the pages of every turn', async () => {
    const { came, client } = await ask({ stop: 'pause_turn', text: 'part', read: ['https://example.com/b'] }, found)
    expect(came).toMatchObject({ ok: true, read: ['https://example.com/b', 'https://example.com/a'], searches: 12 })
    expect(client.sent[1]).toEqual({ ...SAMPLE_REQUEST, paused: [[{ type: 'text', text: 'part' }]] })
    expect(await ledger()).toHaveLength(2)
  })

  it('stops sending back at the ceiling', async () => {
    const paused = { stop: 'pause_turn', text: '', usage: { input_tokens: 1000 } }
    const { came, client } = await ask(paused, paused, paused, found)
    expect(came).toMatchObject({ ok: false, reason: 'paused' })
    expect(client.sent).toHaveLength(3)
  })

  it('ends when the reserve is used up, with nothing sent past it', async () => {
    await setSetting('ai.dig_reserve_usd', 1)
    const { came, client } = await ask({ stop: 'pause_turn', text: '', usage: { input_tokens: 400_000 } }, found)
    expect(came).toMatchObject({ ok: false, reason: 'reserve' })
    expect(client.sent).toHaveLength(1)
  })

  it('never tries a failed call again', async () => {
    const { came, client } = await ask(new ModelCallError('overloaded', { turned_away: false, request_id: null }), found)
    expect(came).toMatchObject({ ok: false, reason: 'model-error' })
    expect(client.sent).toHaveLength(1)
  })

  it('sends nothing once the time is up', async () => {
    const client = fakeModelClient([found])
    const came = await research(env, await addDig('running'), SAMPLE_REQUEST, { client, max_continues: 2, deadline: Date.now() })
    expect(came).toMatchObject({ ok: false, reason: 'timeout' })
    expect(client.sent).toHaveLength(0)
  })
})

describe('reading the text', () => {
  it('takes the finds, and nothing that is not the object asked for', () => {
    expect(findsIn('{"finds":[1,2]}')).toEqual([1, 2])
    for (const text of ['', 'Here you go: {"finds":[]}', '[]', 'null', '{"finds":{}}']) expect(findsIn(text), text).toBeNull()
  })

  it('knows a page again by its address, and no other page of the same site', () => {
    const wasRead = pagesRead(['https://example.com/a/?q=1#top', 'not an address'])
    expect(wasRead('http://example.com/a?q=1')).toBe(true)
    for (const url of ['https://example.com/a', 'https://example.com/b', 'https://example.org/a?q=1', 'also not', null]) expect(wasRead(url), String(url)).toBe(false)
  })
})
