import { describe, expect, it, vi } from 'vitest'
import { mayKeep, networkFirst, planFor, whyNotKept } from './strategy.ts'

const origin = 'https://app.test'
const files = new Set(['/', '/assets/app.js'])
const plan = (path: string, mode = 'cors', method = 'GET') => planFor({ method, mode, url: new URL(path, origin).href }, origin, files)

describe('what the service worker does with a request', () => {
  it('never touches the API, however it is asked for', () => {
    expect(plan('/api/v1/start/points')).toBe('leave')
    expect(plan('/api/v1/start/points', 'navigate')).toBe('leave')
    expect(plan('/api/v1/start/home', 'cors', 'PUT')).toBe('leave')
  })

  it('leaves other hosts and files it does not know alone', () => {
    expect(plan('https://tiles.test/1/2/3')).toBe('leave')
    expect(plan('/assets/other.js')).toBe('leave')
  })

  it('serves the app its own files, and treats any path as a page load', () => {
    expect(plan('/assets/app.js')).toBe('file')
    expect(plan('/walks/new', 'navigate')).toBe('page')
  })
})

describe('a page load', () => {
  const page = () => Promise.resolve(new Response('kept'))

  it('hands on whatever the network answers, a refusal too', async () => {
    const refused = new Response(null, { status: 403 })
    expect(await networkFirst(() => Promise.resolve(refused), page)).toBe(refused)
  })

  it('opens the kept page when the network does not answer', async () => {
    const answer = await networkFirst(() => Promise.reject(new TypeError('Failed to fetch')), page)
    expect(await answer.text()).toBe('kept')
  })

  it('opens the kept page when a weak signal takes too long', async () => {
    vi.useFakeTimers()
    const answer = networkFirst(() => new Promise<Response>(() => undefined), page, 6000)
    await vi.advanceTimersByTimeAsync(6000)
    expect(await (await answer).text()).toBe('kept')
    vi.useRealTimers()
  })
})

describe('what may be kept while a new version goes up', () => {
  const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  const script = () => new Response('run()', { headers: { 'content-type': 'text/javascript' } })
  const page = (file: string) => html(`<link rel="icon" href="/icons/icon.svg"><script type="module" src="${file}"></script>`)

  it('keeps a script, and the page that asks for it', async () => {
    const answer = page('/assets/app.js')
    expect(await whyNotKept('/', answer, files)).toBeUndefined()
    expect(answer.bodyUsed, 'the answer can still be kept').toBe(false)
    expect(await whyNotKept('/assets/app.js', script(), files)).toBeUndefined()
  })

  it('refuses the page in place of a script that is gone, and the reverse', async () => {
    expect(await whyNotKept('/assets/app.js', page('/assets/app.js'), files)).toBe('A file of the app is not there.')
    expect(await whyNotKept('/', script(), files)).toBe('The page is not a page.')
  })

  it('refuses the page of another build, and a page that is not the app', async () => {
    expect(await whyNotKept('/', page('/assets/newer.js'), files)).toBe('The page is from another build.')
    expect(await whyNotKept('/', html('<h1>Sign in</h1>'), files)).toBe('The page is from another build.')
  })
})

it('keeps no redirect and no refusal as one of the files', () => {
  expect(mayKeep({ ok: true, redirected: false, type: 'basic' })).toBe(true)
  expect(mayKeep({ ok: true, redirected: true, type: 'basic' })).toBe(false)
  expect(mayKeep({ ok: false, redirected: false, type: 'basic' })).toBe(false)
  expect(mayKeep({ ok: true, redirected: false, type: 'opaque' })).toBe(false)
})
