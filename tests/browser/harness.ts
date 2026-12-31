// What a browser test needs. A feature's tests sit beside it as `src/app/features/<name>/*.browser.ts`:
//
//   import { expect, shot, test } from '../../../../tests/browser/harness.ts'
//   test('the walk list', async ({ page }) => {
//     await page.goto('/walks')
//     await expect(page.getByRole('heading', { name: 'Log' })).toBeVisible()
//     await shot(page, 'features/walks', 'walk-list')
//   })
//
// Every test runs twice, at phone width (375) and at desktop width, against the dev server with a
// database of its own. It fails if the page logs an error, throws, or calls any other host.
// `pnpm shots` writes each `shot` to `src/app/<where>/__screenshots__/<name>-375.png` and
// `<name>-desktop.png`; `pnpm test:browser` puts them in test-results/ and leaves the repo alone.
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { type Page, test as base, expect } from '@playwright/test'

const ROOT = resolve(import.meta.dirname, '..', '..')

export { expect }

export const devUrl = () => process.env.SP_TEST_DEV_URL ?? ''
export const builtUrl = () => process.env.SP_TEST_BUILT_URL ?? ''

const isLocal = (url: string) => !/^(https?|wss?):/.test(url) || new URL(url).hostname === '127.0.0.1'

export const test = base.extend<{ problems: string[] }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads what a fixture needs from this pattern
  baseURL: async ({}, use) => use(devUrl()),
  /** What went wrong on the page so far. A test that expects a problem empties it. */
  problems: [
    async ({ page }, use) => {
      const problems: string[] = []
      page.on('pageerror', (error) => problems.push(`threw: ${error.message}`))
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`logged: ${message.text()}`)
      })
      page.on('request', (request) => {
        if (!isLocal(request.url())) problems.push(`called another host: ${new URL(request.url()).hostname}`)
      })
      await use(problems)
      expect(problems, 'the page had problems').toEqual([])
    },
    { auto: true },
  ],
})

/** Answers one API route with a body of the test's own: `answer(page, 'GET', '/walks', {...})`. */
export async function answer(page: Page, method: string, path: string, body: unknown, status = 200): Promise<void> {
  await page.route(
    (url) => url.pathname === `/api/v1${path}`,
    (route) => (route.request().method() === method ? route.fulfill({ status, json: body }) : route.fallback()),
  )
}

/** Takes a picture once the page stands still. `where` is a folder under `src/app/`. */
export async function shot(page: Page, where: string, name: string, options: { fullPage?: boolean } = {}): Promise<void> {
  const info = test.info()
  const file = `${name}-${info.project.name === 'phone' ? '375' : 'desktop'}.png`
  const keep = info.config.updateSnapshots === 'all'
  const path = keep ? join(ROOT, 'src', 'app', where, '__screenshots__', file) : join(ROOT, 'test-results', 'shots', where, file)
  mkdirSync(dirname(path), { recursive: true })
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(document.getAnimations().map((animation) => (animation.effect?.getTiming().iterations === Infinity ? undefined : animation.finished.catch(() => undefined))))
  })
  const size = page.viewportSize()
  if (!options.fullPage || !size) {
    await page.screenshot({ path })
    return
  }
  // The ground and the tabs are fixed to the window, so the window is made as tall as the page. A
  // very tall page at twice the size is more than the browser can draw.
  await page.setViewportSize({ width: size.width, height: await page.evaluate(() => document.documentElement.scrollHeight) })
  await page.screenshot({ path, scale: 'css' })
  await page.setViewportSize(size)
}
