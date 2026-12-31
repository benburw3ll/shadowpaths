import { mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { itemsAnswer } from '../../../fixtures/sources/index.ts'
import { type FakeCheckout, fakeCheckout } from '../../lib/fake-checkout.ts'
import { fakeIo } from '../../lib/fake-io.ts'
import { runnerFor } from '../../lib/run.ts'
import { DEFAULT_KINDS } from '../kinds.ts'
import { fetchItems, itemRecords } from './index.ts'

let checkout: FakeCheckout
beforeAll(() => {
  checkout = fakeCheckout()
  mkdirSync(join(checkout.privateDir, 'sources'), { recursive: true })
})
afterAll(() => checkout.close())

/** Hands out answers a moment later, and counts how many are waited for at once. */
function slowService(answer: (kind: string) => string) {
  const { io } = fakeIo({ root: checkout.root, env: {} })
  const seen = { now: 0, most: 0, agents: new Set<string | null>() }
  io.run = runnerFor(checkout.root)
  io.fetch = async (_url, init) => {
    seen.most = Math.max(seen.most, ++seen.now)
    seen.agents.add(new Headers(init?.headers).get('user-agent'))
    await new Promise((resolve) => setTimeout(resolve, 5))
    seen.now--
    return new Response(answer(/wd:(Q\d+)/.exec(new URLSearchParams(String(init?.body)).get('query')!)![1]!))
  }
  return { io, seen }
}

describe('the Wikidata adapter', () => {
  it('asks for no mine, quarry or dam, which may be at work', () => {
    const kinds = DEFAULT_KINDS.filter(({ source }) => source === 'wikidata').map(({ kind }) => kind)
    expect(kinds).toContain('Q109607')
    // A quarry is a kind of mine, so asking for mines would bring both.
    for (const working of ['Q820477', 'Q188040', 'Q12323']) expect(kinds).not.toContain(working)
  })

  it('asks about one kind at a time, names the app, and keeps nothing of a query that was cut short', async () => {
    const broken = slowService((kind) => itemsAnswer(kind).slice(0, kind === 'Q59772' ? 40 : undefined))
    await expect(fetchItems({ io: broken.io, contact: '', fresh: false }, 'zz', ['Q109607', 'Q59772'])).rejects.toThrow('broken answer')
    expect(readdirSync(join(checkout.privateDir, 'sources'))).toEqual([])

    const { io, seen } = slowService(itemsAnswer)
    const path = await fetchItems({ io, contact: 'mail@example.com', fresh: false }, 'zz', ['Q109607', 'Q59772', 'Q74047'])
    expect(seen).toEqual({ now: 0, most: 1, agents: new Set(['Shadowpaths/1.0 (a personal app; mail@example.com)']) })
    // What is kept is the item's own free words and an address. A kind the owner took away brings nothing.
    const { records, skipped } = await itemRecords(path, (kind) => (kind === 'Q109607' ? 'ruins' : undefined))
    expect(records).toMatchObject([{ source_ref: 'Q0001', summary: 'ruined flour mill by a stream', url: 'https://en.wikipedia.org/wiki/Example_Mill_Ruins', tags: ['ruins'] }])
    expect(skipped.nameless).toBe(1)
  })
})
