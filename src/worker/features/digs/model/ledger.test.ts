// The rules that keep the month under the cap (docs/adr/0006, decision 5), each with the fake client.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDatabase, env } from '../../../../../tests/worker/db.ts'
import { AT, SAMPLE_REQUEST, addDig, addSpend, ledger, recordProviderLimit, setSetting } from '../testing.ts'
import { AiPrices } from '../../../../shared/settings/ai.ts'
import { loadSettings } from '../../../lib/settings.ts'
import { fakeModelClient } from './fake.ts'
import { budget, callModel, canStartDig } from './index.ts'
import { holdFor } from './ledger.ts'
import { ModelCallError } from './types.ts'

const now = new Date(AT)
const at = () => now
const why = async (when = now) => {
  const answer = await canStartDig(env, when)
  return answer.ok ? null : answer.reason
}

beforeEach(async () => {
  await emptyDatabase()
  await recordProviderLimit()
})

describe('the ten rules', () => {
  it('1: refuses every dig when the cap is missing, unreadable or not above zero', async () => {
    expect(await why()).toBeNull()
    const dig = await addDig('running')
    for (const value of [null, '"lots"', '0', '-5', '{']) {
      await env.DB.prepare("DELETE FROM settings WHERE key = 'ai.monthly_cap_usd'").run()
      if (value !== null) await env.DB.prepare("INSERT INTO settings VALUES ('ai.monthly_cap_usd', ?, ?)").bind(value, AT).run()
      expect(await why()).toBe('cap')
      const client = fakeModelClient([])
      expect(await callModel(env, dig, SAMPLE_REQUEST, { client })).toEqual({ ok: false, sent: false, reason: 'cap' })
      expect(client.sent).toEqual([])
    }
  })

  it('2: adds up this UTC month, pending rows included, and starts a new month at zero', async () => {
    const dig = await addDig()
    await addSpend(dig, 0.9)
    await addSpend(dig, 5, { state: 'pending' })
    await addSpend(dig, 3, { month: '2026-11' })
    expect(await budget(env, now)).toMatchObject({ month: '2026-12', spent_micro_usd: 5_900_000, left_micro_usd: 14_100_000 })
    // One second before midnight in UTC and one after.
    expect(await budget(env, new Date('2026-12-31T23:59:59Z'))).toMatchObject({ month: '2026-12', spent_micro_usd: 5_900_000 })
    expect(await budget(env, new Date('2027-01-01T00:00:01Z'))).toMatchObject({ month: '2027-01', spent_micro_usd: 0, left_micro_usd: 20_000_000 })
  })

  it('3: starts a dig only when the whole reserve still fits under the cap', async () => {
    for (let i = 0; i < 3; i++) await addSpend(await addDig(), 5)
    expect(await why()).toBeNull()
    await addSpend(await addDig(), 0.000001)
    expect(await why()).toBe('cap')
    // The one door says the same, whoever asks it.
    const client = fakeModelClient([])
    expect(await callModel(env, await addDig('running'), SAMPLE_REQUEST, { client, now: at })).toEqual({ ok: false, sent: false, reason: 'cap' })
    expect(client.sent).toEqual([])
  })

  it("4: writes a row that holds what is left of the dig's reserve, then settles it from the usage", async () => {
    const dig = await addDig('running')
    const seen: unknown[] = []
    const look = async () => {
      seen.push((await ledger()).map((row) => [row.state, row.cost_micro_usd]))
      return { usage: { input_tokens: 101, output_tokens: 7, cache_read_tokens: 3, cache_write_tokens: 0, web_searches: 2 } }
    }
    const client = fakeModelClient([look, look])
    const first = await callModel(env, dig, SAMPLE_REQUEST, { client, now: at })
    // 101 x 4 + 7 x 20 + 3 x 0.2 + 2 searches at a cent: 20,544.6 millionths, rounded up.
    expect(first).toMatchObject({ ok: true, cost_micro_usd: 20_545 })
    await callModel(env, dig, SAMPLE_REQUEST, { client, now: at })
    expect(seen).toEqual([
      [['pending', 5_000_000]],
      [
        ['settled', 20_545],
        ['pending', 5_000_000 - 20_545],
      ],
    ])
    expect((await ledger())[0]).toMatchObject({
      dig_id: dig, month: '2026-12', model: 'claude-opus-5-6', mode: 'direct', state: 'settled', input_tokens: 101, output_tokens: 7, cache_read_tokens: 3, cache_write_tokens: 0, web_searches: 2, request_id: 'req_fake_1', called_at: AT, settled_at: AT,
    })
  })

  it('4: sends nothing once the reserve is used up', async () => {
    const dig = await addDig('running')
    await addSpend(dig, 5)
    const client = fakeModelClient([])
    expect(await callModel(env, dig, SAMPLE_REQUEST, { client, now: at })).toEqual({ ok: false, sent: false, reason: 'reserve' })
    expect(client.sent).toEqual([])
    expect(await ledger()).toHaveLength(1)
  })

  it('5: goes on counting a request that got no answer, and one that was turned away costs nothing', async () => {
    const lost = await addDig('running')
    const client = fakeModelClient([new ModelCallError('timeout', { turned_away: false }), new ModelCallError('authentication_error', { turned_away: true, request_id: 'req_no' })])
    expect(await callModel(env, lost, SAMPLE_REQUEST, { client, now: at })).toEqual({ ok: false, sent: true, code: 'timeout' })
    expect(await ledger()).toMatchObject([{ state: 'pending', cost_micro_usd: 5_000_000, settled_at: null }])
    expect(await budget(env, now)).toMatchObject({ spent_micro_usd: 5_000_000 })
    // It holds all that dig may cost, so the dig can't ask again.
    expect(await callModel(env, lost, SAMPLE_REQUEST, { client, now: at })).toEqual({ ok: false, sent: false, reason: 'reserve' })

    expect(await callModel(env, await addDig('running'), SAMPLE_REQUEST, { client, now: at })).toEqual({ ok: false, sent: true, code: 'authentication_error' })
    expect((await ledger())[1]).toMatchObject({ state: 'settled', cost_micro_usd: 0, request_id: 'req_no' })
    expect(await budget(env, now)).toMatchObject({ spent_micro_usd: 5_000_000 })
  })

  it('6: never calls a model that has no price', async () => {
    const client = fakeModelClient([])
    const dig = await addDig('running')
    for (const model of ['another-model', 'toString']) {
      expect(await callModel(env, dig, { ...SAMPLE_REQUEST, model }, { client })).toEqual({ ok: false, sent: false, reason: 'no-price' })
    }
    expect([client.sent, await ledger()]).toEqual([[], []])
    await setSetting('ai.dig_model', 'another-model')
    expect(await why()).toBe('no-price')
  })

  it('7: runs one dig at a time', async () => {
    for (const status of ['queued', 'running', 'checking'] as const) {
      const dig = await addDig(status)
      expect(await why()).toBe('busy')
      await env.DB.prepare("UPDATE digs SET status = 'done' WHERE id = ?").bind(dig).run()
    }
    await addDig('failed')
    await addDig('refused')
    expect(await why()).toBeNull()
  })

  it('7: a dig that ran out of time holds up the next one while its request may still be open', async () => {
    const minutes = (n: number) => new Date(now.getTime() - n * 60_000).toISOString()
    const late = await addDig('failed', { fail_reason: 'timeout', created_at: minutes(16) })
    // Settled: it is over, and the next may start.
    await addSpend(late, 1)
    expect(await why()).toBeNull()
    await addSpend(late, 1, { state: 'pending' })
    expect(await why()).toBe('busy')
    // Fifteen minutes past its time the request has been given up, and its row goes on counting.
    expect(await why(new Date(now.getTime() + 15 * 60_000))).toBeNull()
  })

  it('3 and 7: of two requests at once, only the one that fits under the cap is held', async () => {
    // Twelve dollars spent, none of it by a dig that went past the reserve: eight are left.
    for (let n = 0; n < 3; n++) await addSpend(await addDig(), 4)
    const digs = [await addDig('running'), await addDig('running')]
    const settings = await loadSettings(env.DB)
    const held = await Promise.all(digs.map((dig) => holdFor(env.DB, settings, dig, SAMPLE_REQUEST, now)))
    expect(held.filter((one) => one === 'cap')).toHaveLength(1)
    expect(held.filter((one) => typeof one !== 'string')).toMatchObject([{ held_micro_usd: 5_000_000 }])
    expect((await ledger()).filter((row) => row.state === 'pending')).toHaveLength(1)
  })

  it('6: a price of nothing is not a price', async () => {
    const model = { input_per_mtok_usd: 4, output_per_mtok_usd: 20, web_search_per_1000_usd: 10 }
    const prices = (more: Partial<typeof model>) => ({ read_on: '2026-12-31', models: { 'claude-opus-5-6': { ...model, ...more } } })
    expect(AiPrices.safeParse(prices({})).success).toBe(true)
    for (const free of [{ input_per_mtok_usd: 0 }, { output_per_mtok_usd: 0 }, { web_search_per_1000_usd: 0 }]) expect(AiPrices.safeParse(prices(free)).success).toBe(false)
    // One that got into the database anyway can't be read, so the prices in the code count.
    await env.DB.prepare("INSERT INTO settings VALUES ('ai.prices', ?, ?)").bind(JSON.stringify(prices({ input_per_mtok_usd: 0, output_per_mtok_usd: 0 })), AT).run()
    const spent = await callModel(env, await addDig('running'), SAMPLE_REQUEST, { client: fakeModelClient([{}]), now: at })
    expect(spent).toMatchObject({ ok: true, cost_micro_usd: 900_000 })
  })

  it('8: says what is left and about how many digs that is at their average cost', async () => {
    expect(await budget(env, now)).toEqual({
      month: '2026-12', cap_micro_usd: 20_000_000, spent_micro_usd: 0, left_micro_usd: 20_000_000, reserve_micro_usd: 5_000_000, average_micro_usd: null, about_digs: null, mode: 'direct', refusal: null,
    })
    const [one, two] = [await addDig(), await addDig()]
    await addSpend(one, 0.4)
    await addSpend(one, 0.4)
    await addSpend(two, 1, { month: '2026-11' })
    // A dig that cost nothing says nothing about what one costs, and neither does one still held.
    await addSpend(await addDig(), 0)
    await addSpend(await addDig(), 5, { state: 'pending' })
    expect(await budget(env, now)).toMatchObject({ left_micro_usd: 14_200_000, average_micro_usd: 900_000, about_digs: 15 })
  })

  it('9: stops after a dig that cost more than the reserve, until the reserve is above it', async () => {
    const dear = await addDig()
    await addSpend(dear, 3, { month: '2026-10' })
    await addSpend(dear, 2.5, { month: '2026-11' })
    expect(await why()).toBe('reserve')
    await setSetting('ai.dig_reserve_usd', 5.5)
    expect(await why()).toBeNull()
  })

  it("10: refuses until the provider's own limit is recorded, at or under the cap", async () => {
    await env.DB.prepare("DELETE FROM settings WHERE key = 'ai.provider_limit_usd'").run()
    expect(await why()).toBe('no-provider-limit')
    for (const [limit, reason] of [[0, 'no-provider-limit'], [20.01, 'no-provider-limit'], [20, null], [12, null]] as const) {
      await setSetting('ai.provider_limit_usd', limit)
      expect(await why()).toBe(reason)
    }
  })
})

it('is built for the direct way only: the batch way is refused and never sent', async () => {
  const client = fakeModelClient([])
  expect(await callModel(env, await addDig('running'), { ...SAMPLE_REQUEST, mode: 'batch' }, { client })).toEqual({ ok: false, sent: false, reason: 'no-batch' })
  await env.DB.prepare('DELETE FROM digs').run()
  await setSetting('ai.dig_mode', 'batch')
  expect(await why()).toBe('no-batch')
})
