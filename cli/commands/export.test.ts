// The way back, walked end to end on the invented places: the real wrangler on a throwaway local
// database, sealed, then opened into a fresh one.
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sampleCounty } from '../../fixtures/sample-county/index.ts'
import { TABLE_NAMES } from '../../src/worker/db/schema/index.ts'
import { REPO_ROOT } from '../lib/command.ts'
import { openDatabase } from '../lib/d1.ts'
import { type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import { fakeIo } from '../lib/fake-io.ts'
import { runnerFor } from '../lib/run.ts'
import { command as seed } from './dev-seed.ts'
import { command as exportCommand } from './export.ts'
import { command as restore } from './restore-local.ts'

const passphrase = randomUUID()
let checkout: FakeCheckout
let home: string

/** The repo's own code and migrations, with the throwaway private folder and database. */
function io(answers: string[] = []) {
  const fake = fakeIo({ root: REPO_ROOT, env: { SP_DEV_HOME: home }, answers })
  const [real, elsewhere] = [runnerFor(REPO_ROOT), runnerFor(checkout.root)]
  fake.io.run = (tool, args, options) => {
    fake.calls.push({ tool, args, options: options ?? {} })
    return (tool === 'git' ? elsewhere : real)(tool, args, options)
  }
  return fake
}

beforeAll(async () => {
  checkout = fakeCheckout()
  home = mkdtempSync(join(tmpdir(), 'sp-export-'))
  await seed.run(['--home'], io().io)
}, 60_000)
afterAll(() => {
  checkout.close()
  rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
})

describe('export and restore-local', () => {
  it('opens into a fresh database with the same rows, and only with the passphrase', { timeout: 90_000 }, async () => {
    const made = io([passphrase, passphrase])
    await exportCommand.run(['--local', 'practice.sealed'], made.io)
    // The plain copy went with the work folder: the sealed file is all there is.
    expect(readdirSync(checkout.privateDir)).toEqual(['practice.sealed'])
    expect(readFileSync(join(checkout.privateDir, 'practice.sealed')).includes('CREATE TABLE')).toBe(false)
    expect(made.asked.every((question) => question.hidden)).toBe(true)
    expect(JSON.stringify([made.calls, made.out, made.err])).not.toContain(passphrase)

    await expect(restore.run(['practice.sealed'], io([randomUUID()]).io)).rejects.toThrow('did not open')
    const back = io([passphrase])
    await restore.run(['practice.sealed'], back.io)
    expect(readdirSync(checkout.privateDir)).toEqual(['practice.sealed'])

    const db = await openDatabase(io().io)
    try {
      for (const table of TABLE_NAMES) {
        const count = await db.prepare(`SELECT count(*) AS n FROM ${table}`).bind().first<{ n: number }>()
        expect(back.out).toContain(`  ${String(count!.n).padStart(7)}  ${table}`)
      }
      expect(back.out).toContain(`  ${String(sampleCounty().places!.length).padStart(7)}  places`)
    } finally {
      await db.close()
    }
  })

  it('writes in the private folder only, over nothing, with the passphrase asked for', async () => {
    writeFileSync(join(checkout.privateDir, 'there.sealed'), 'x')
    const before = readdirSync(checkout.privateDir)
    for (const [args, message] of [
      [['--local', join(checkout.root, 'dist', 'out.sealed')], 'inside a checkout'],
      [['--local', join(home, 'out.sealed')], 'outside the private folder'],
      [['--local', '../out.sealed'], 'outside the private folder'],
      [['--local', 'there.sealed'], 'a file of that name'],
      [['--local', 'out.sealed', passphrase], 'never as an argument'],
      [['--passphrase', 'out.sealed'], 'never as an argument'],
      [['out.sealed'], 'no deploy.json'],
    ] as const) {
      await expect(exportCommand.run([...args], io().io)).rejects.toThrow(message)
    }
    await expect(exportCommand.run(['--local'], io(['too short']).io)).rejects.toThrow('too short')
    await expect(exportCommand.run(['--local'], io([passphrase, randomUUID()]).io)).rejects.toThrow('differ')
    expect(readdirSync(checkout.privateDir)).toEqual(before)
  })
})
