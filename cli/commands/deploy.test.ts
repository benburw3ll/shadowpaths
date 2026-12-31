// The deploy, with real git on a throwaway checkout and a stand-in for wrangler and pnpm. Nothing
// here reaches an account.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FAKE_DEPLOYMENT, type FakeCheckout, fakeCheckout } from '../lib/fake-checkout.ts'
import { REPO_ROOT } from '../lib/command.ts'
import type { FakeCall } from '../lib/fake-io.ts'
import type { RunResult } from '../lib/run.ts'
import { command } from './deploy.ts'

const ADDRESS = 'https://example-worker.example.workers.dev'

let checkout: FakeCheckout
beforeEach(() => {
  checkout = fakeCheckout()
  writeFileSync(join(checkout.privateDir, 'deploy.json'), JSON.stringify(FAKE_DEPLOYMENT))
})
afterEach(() => checkout.close())

/** What each program was asked to do, in short. */
const step = (call: FakeCall) => (call.tool === 'pnpm' ? 'gate' : call.args[0] === 'd1' ? 'migrate' : call.args[0]!)

/** A run where every program does its part, but for `failing`. */
function run(options: { failing?: string; answer?: () => Response } = {}) {
  const joined: unknown[] = []
  const urls: string[] = []
  const fake = checkout.io({
    onRun: (call): Partial<RunResult> => {
      if (step(call) === options.failing) return { code: 1, stderr: `it broke for ${FAKE_DEPLOYMENT.account_id}` }
      if (call.tool === 'pnpm') {
        mkdirSync(join(checkout.root, 'dist', 'shadowpaths'), { recursive: true })
        writeFileSync(join(checkout.root, 'dist', 'shadowpaths', 'wrangler.json'), JSON.stringify({ name: 'shadowpaths', main: 'index.js', d1_databases: [{ binding: 'DB', database_name: 'shadowpaths' }] }))
      }
      if (call.tool === 'wrangler') joined.push(JSON.parse(readFileSync(call.args[call.args.indexOf('--config') + 1]!, 'utf8')))
      if (step(call) === 'deploy') writeFileSync(call.options.env!.WRANGLER_OUTPUT_FILE_PATH!, `${JSON.stringify({ type: 'wrangler-session' })}\n${JSON.stringify({ type: 'deploy', targets: [ADDRESS] })}\n`)
      return {}
    },
    onFetch: (url, init) => {
      expect(Object.keys(init!.headers!)).toEqual(['user-agent'])
      urls.push(url)
      return (options.answer ?? (() => new Response(null, { status: 403 })))()
    },
  })
  const steps = () => fake.calls.filter((call) => call.tool !== 'git').map(step)
  return { ...fake, joined, urls, steps, done: command.run([], fake.io) }
}

describe('deploy', () => {
  it('runs its seven steps in order and leaves the checkout as it was', async () => {
    const { done, out, steps, joined, urls } = run()
    await done

    expect(out.filter((line) => /^\d\/7/.test(line)).map((line) => line[0])).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    expect(out.join('\n')).toMatch(/4\/7 The restore point is \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/)
    expect(steps()).toEqual(['gate', 'migrate', 'deploy'])
    // Both wrangler runs saw the built config with the ids in it.
    for (const config of joined) {
      expect(config).toMatchObject({ main: 'index.js', name: FAKE_DEPLOYMENT.worker_name, account_id: FAKE_DEPLOYMENT.account_id, d1_databases: [{ binding: 'DB', database_id: FAKE_DEPLOYMENT.database_id }] })
    }
    expect(urls).toEqual([`${ADDRESS}/api/v1/health`])

    expect(checkout.git('status', '--porcelain')).toBe('')
    expect(readdirSync(join(checkout.root, 'dist', 'shadowpaths'))).toEqual(['wrangler.json'])
    expect(readdirSync(checkout.privateDir)).toEqual(['deploy.json'])
    expect(out.join('\n')).not.toMatch(new RegExp(`${FAKE_DEPLOYMENT.account_id}|${FAKE_DEPLOYMENT.database_id}`))
  })

  it.each([
    ['gate', ['gate'], /gate failed/],
    ['migrate', ['gate', 'migrate'], /migrations did not apply/],
    ['deploy', ['gate', 'migrate', 'deploy'], /was not deployed/],
  ])('stops when the %s fails', async (failing, ran, message) => {
    const { done, steps } = run({ failing })
    const error: Error = await done.then(() => expect.fail('it went on'), (reason: Error) => reason)
    expect(error.message).toMatch(message)
    expect(error.message).not.toContain(FAKE_DEPLOYMENT.account_id)
    expect(steps()).toEqual(ran)
    expect(existsSync(join(checkout.root, 'dist', 'shadowpaths', 'wrangler.deploy.json'))).toBe(false)
  })

  it('deploys only a clean main', async () => {
    writeFileSync(join(checkout.root, 'new.txt'), 'x')
    const dirty = run()
    await expect(dirty.done).rejects.toThrow('not committed')
    checkout.git('switch', '--quiet', '--create', 'other')
    checkout.git('add', '.')
    checkout.git('commit', '--quiet', '--message', 'more')
    const other = run()
    await expect(other.done).rejects.toThrow('not on main')
    // The same commit on main, which GitHub has not seen.
    checkout.git('switch', '--quiet', 'main')
    checkout.git('merge', '--quiet', '--ff-only', 'other')
    const ahead = run()
    await expect(ahead.done).rejects.toThrow('not the main on GitHub')
    checkout.git('remote', 'set-url', 'origin', join(checkout.privateDir, 'gone.git'))
    const alone = run()
    await expect(alone.done).rejects.toThrow('could not be asked')
    expect([dirty, other, ahead, alone].flatMap((r) => r.steps())).toEqual([])
  })

  it('leaves no id behind when it is stopped half way', () => {
    const folder = join(checkout.root, 'dist', 'shadowpaths')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'wrangler.json'), JSON.stringify({ d1_databases: [{ binding: 'DB' }] }))
    const load = (path: string) => JSON.stringify(pathToFileURL(join(REPO_ROOT, 'cli', path)).href)
    // Ctrl+C ends the process from its signal handler, so no `finally` runs.
    const script = `
      import { readdirSync } from 'node:fs'
      import { command } from ${load('commands/deploy.ts')}
      import { fakeIo } from ${load('lib/fake-io.ts')}
      import { runnerFor } from ${load('lib/run.ts')}
      const [root, folder] = process.argv.slice(1)
      const git = runnerFor(root)
      const onRun = (call) => {
        if (call.tool === 'git') return git('git', call.args)
        if (call.tool === 'wrangler') { console.log(readdirSync(folder).join()); process.exit(130) }
      }
      await command.run([], fakeIo({ root, onRun }).io)`
    const stopped = spawnSync(process.execPath, ['--input-type=module', '--eval', script, checkout.root, folder], { encoding: 'utf8' })
    expect([stopped.status, stopped.stdout.trim()]).toEqual([130, 'wrangler.deploy.json,wrangler.json'])
    expect(readdirSync(folder)).toEqual(['wrangler.json'])
    expect(readdirSync(checkout.privateDir)).toEqual(['deploy.json'])
  })

  it('takes a sign-in page from Access as closed, and shouts when a stranger gets in', async () => {
    const signIn = run({ answer: () => new Response(null, { status: 302, headers: { location: 'https://example.cloudflareaccess.com/cdn-cgi/access/login' } }) })
    await signIn.done
    expect(signIn.out.at(-1)).toContain('live')

    await expect(run({ answer: () => new Response('{}') }).done).rejects.toThrow('ANSWERED A STRANGER')
    // Cloudflare's edge refusing the request is not the Worker refusing it.
    await expect(run({ answer: () => new Response('error code: 1010', { status: 403 }) }).done).rejects.toThrow('could not be checked')
    await expect(run({ answer: () => new Response(null, { status: 302, headers: { location: 'https://example.com/' } }) }).done).rejects.toThrow('could not be checked: it answered 302')
  })

  it('says in one line what is wrong with the private folder, before the gate', async () => {
    const message = async () => {
      const { done, steps } = run()
      const error: Error = await done.then(() => expect.fail('it went on'), (reason: Error) => reason)
      expect(steps()).toEqual([])
      expect(error.message).not.toContain('\n')
      return error.message
    }
    writeFileSync(join(checkout.privateDir, 'deploy.json'), JSON.stringify({ ...FAKE_DEPLOYMENT, account_id: 'not-an-id' }))
    expect(await message()).toBe('deploy.json in the private folder can not be used: look at account_id.')

    checkout.git('config', '--local', 'shadowpaths.private-dir', join(checkout.privateDir, 'gone'))
    expect(await message()).toMatch(/is not there/)
    mkdirSync(join(checkout.privateDir, 'gone'))
    expect(await message()).toMatch(/There is no deploy\.json/)
    mkdirSync(join(checkout.root, 'dist', 'private'), { recursive: true })
    checkout.git('config', '--local', 'shadowpaths.private-dir', join(checkout.root, 'dist', 'private'))
    expect(await message()).toMatch(/is inside a checkout/)
    checkout.git('config', '--local', '--unset', 'shadowpaths.private-dir')
    expect(await message()).toMatch(/is not set/)
  })
})
