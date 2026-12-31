// Setting up the hosted side, with a stand-in for wrangler. Every value here is made up when the
// test runs.
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FAKE_DEPLOYMENT, type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import type { FakeCall } from '../lib/fake-io.ts'
import type { RunResult } from '../lib/run.ts'
import { command } from './cloud-setup.ts'
import { command as secret } from './secret.ts'

const { account_id, database_id } = FAKE_DEPLOYMENT
const VALUES = { ACCESS_TEAM_DOMAIN: 'example.example.com', ACCESS_AUD: randomUUID(), OWNER_EMAIL: 'owner@example.com' }

let checkout: FakeCheckout
let databases: { name: string; uuid: string }[]
beforeEach(() => {
  checkout = fakeCheckout()
  databases = []
})
afterEach(() => checkout.close())

/** An account with no database yet, that takes every secret. */
function cloudflare(call: FakeCall): Partial<RunResult> {
  const [group, name] = call.args
  if (group === 'whoami') return { stdout: JSON.stringify({ loggedIn: true, accounts: [{ id: account_id, name: 'Example' }] }) }
  if (group === 'd1' && name === 'list') return { stdout: JSON.stringify(databases) }
  if (group === 'd1' && name === 'create') databases.push({ name: 'shadowpaths', uuid: database_id })
  return {}
}

describe('cloud-setup', () => {
  it('makes the database once, writes deploy.json and hands over each secret unseen', async () => {
    const fake = checkout.io({ answers: Object.values(VALUES), onRun: cloudflare })
    await command.run([], fake.io)

    expect(JSON.parse(readFileSync(join(checkout.privateDir, 'deploy.json'), 'utf8'))).toEqual({ account_id, database_id, worker_name: 'shadowpaths' })
    const secrets = fake.calls.filter((call) => call.args[0] === 'secret')
    expect(secrets.map((call) => [call.args[2], call.options.input])).toEqual(Object.entries(VALUES))
    expect(fake.asked.every((question) => question.hidden)).toBe(true)

    // Not printed, not an argument, not in a file.
    const seen = [...fake.out, ...fake.err, ...fake.asked.map((q) => q.question), ...fake.calls.flatMap((call) => call.args)].join('\n')
    for (const value of [...Object.values(VALUES), database_id]) expect(seen).not.toContain(value)
    expect(readdirSync(checkout.privateDir)).toEqual(['deploy.json'])
    expect(checkout.git('status', '--porcelain')).toBe('')

    // Again, with every value skipped: nothing is made or placed twice.
    const again = checkout.io({ answers: ['', '', ''], onRun: cloudflare })
    await command.run([], again.io)
    expect(again.calls.filter((call) => call.args[0] === 'secret' || call.args[1] === 'create')).toEqual([])
    expect(databases).toHaveLength(1)
  })

  it('says how to sign in when this machine is not', async () => {
    const fake = checkout.io({ onRun: () => ({ code: 1, stdout: '{"loggedIn":false}' }) })
    await expect(command.run([], fake.io)).rejects.toThrow('wrangler.js login')
    expect(readdirSync(checkout.privateDir)).toEqual([])
  })

  it('takes nothing as an argument, and repeats nothing that was typed', async () => {
    const setup = checkout.io({ answers: Object.values(VALUES), onRun: cloudflare })
    await command.run([], setup.io)
    const typed = randomUUID()
    const { io, calls } = checkout.io({ answers: [typed], onRun: (call) => (call.args[0] === 'secret' ? { code: 1, stderr: `bad value ${typed} for ${account_id}` } : {}) })
    for (const attempt of [command.run([typed], io), secret.run([typed], io), secret.run(['ORS_API_KEY', typed], io)]) {
      const error: Error = await attempt.then(() => expect.fail('it was taken'), (reason: Error) => reason)
      expect(error.message).not.toContain(typed)
    }
    expect(calls).toEqual([])

    // Wrangler repeating the value in an error is no way out either.
    const error: Error = await secret.run(['ORS_API_KEY'], io).then(() => expect.fail('it went on'), (reason: Error) => reason)
    expect(error.message).toContain('bad value [hidden] for [id]')
  })
})
