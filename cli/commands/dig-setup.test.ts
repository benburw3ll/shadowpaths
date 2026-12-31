// The owner's one step before a dig, with a fake wrangler: no account is reached and no key is real.
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { DEPLOY_FILE } from '../lib/deployment.ts'
import { FAKE_DEPLOYMENT, type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import type { FakeCall } from '../lib/fake-io.ts'
import { command } from './dig-setup.ts'

let checkout: FakeCheckout
/** The settings of the hosted database, as the fake wrangler keeps them. */
let settings: Map<string, string>
let files: string[]

beforeEach(() => {
  checkout = fakeCheckout()
  writeFileSync(join(checkout.privateDir, DEPLOY_FILE), JSON.stringify(FAKE_DEPLOYMENT))
  settings = new Map([['ai.monthly_cap_usd', '20']])
  files = []
})
afterEach(() => checkout.close())

function wrangler({ args }: FakeCall) {
  if (args[0] === 'secret') return {}
  const file = args[args.indexOf('--file') + 1]!
  if (args.includes('--file')) {
    const sql = readFileSync(file, 'utf8')
    files.push(sql)
    const wrote = /VALUES \('(ai\.[a-z_]+)', '([^']*)'/.exec(sql)
    if (wrote) settings.set(wrote[1]!, wrote[2]!)
    return { stdout: '[{"results":[],"meta":{"rows_written":1}}]' }
  }
  const key = /key = '([^']+)'/.exec(args[args.indexOf('--command') + 1]!)?.[1]
  const value = key === undefined ? undefined : settings.get(key)
  return { stdout: JSON.stringify([{ results: value === undefined ? [] : [{ value }] }]) }
}

it('takes the key at a prompt, hands it to the secret store and shows nothing of it', async () => {
  const key = `not-a-real-key-${randomUUID()}`
  const fake = checkout.io({ answers: [key, '$20'], onRun: wrangler })
  await command.run(['--remote'], fake.io)

  expect(fake.asked.map((question) => question.hidden)).toEqual([true, false])
  const placed = fake.calls.filter((call) => call.args[0] === 'secret')
  expect(placed.map((call) => [call.args.slice(0, 3), call.options.input])).toEqual([[['secret', 'put', 'MODEL_API_KEY'], key]])
  // On standard input and nowhere else: not in an argument, a line, a question or a file.
  expect(JSON.stringify([fake.calls.map((call) => call.args), fake.out, fake.err, fake.asked, files, [...settings]])).not.toContain(key)
  expect(readdirSync(checkout.privateDir)).toEqual([DEPLOY_FILE])

  expect(settings.get('ai.provider_limit_usd')).toBe('20')
  expect(settings.get('ai.monthly_cap_usd')).toBe('20')
  expect(fake.out.at(-1)).toBe('The dig is ready.')
})

it('says when a dig would still be refused', async () => {
  const none = checkout.io({ answers: ['', ''], onRun: wrangler })
  await command.run(['--remote'], none.io)
  expect(none.out.at(-1)).toBe('Until it is recorded, every dig is refused.')

  const above = checkout.io({ answers: ['', '50'], onRun: wrangler })
  await command.run(['--remote'], above.io)
  expect(above.out.at(-1)).toContain('Every dig is refused while that is above')
})

it('takes no value as an argument, never repeats one, and needs --remote', async () => {
  const typed = `not-a-real-key-${randomUUID()}`
  const fake = checkout.io({ onRun: wrangler })
  const error = await command.run(['--remote', typed], fake.io).catch((thrown: unknown) => thrown)
  expect(String(error)).toContain('takes no value')
  expect(String(error)).not.toContain(typed)
  await expect(command.run([], fake.io)).rejects.toThrow('--remote')
  await expect(command.run(['--remote'], checkout.io({ answers: ['', 'lots'], onRun: wrangler }).io)).rejects.toThrow('not recorded')
  expect([fake.calls, settings.has('ai.provider_limit_usd')]).toEqual([[], false])
})
