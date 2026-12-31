// The built app as it ships: what makes it install, open with no signal, and keep to itself.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { transformWithOxc } from 'vite'
import { builtUrl, expect, test } from './harness.ts'

const ROOT = resolve(import.meta.dirname, '..', '..')
const BUILT = join(ROOT, 'dist', 'client')

/** Opens the built app and waits until its files are kept. */
async function openAndKeep(page: Page): Promise<void> {
  await page.goto(builtUrl())
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
}

test('the manifest is what a phone needs, and is asked for with the sign-in', async ({ page }) => {
  await page.goto(builtUrl())
  const link = page.locator('link[rel=manifest]')
  await expect(link).toHaveAttribute('crossorigin', 'use-credentials')
  const manifest = JSON.parse(readFileSync(join(BUILT, (await link.getAttribute('href'))!), 'utf8'))
  expect(manifest).toMatchObject({ name: 'Shadowpaths', display: 'standalone', start_url: '/' })
  const icons: { src: string; sizes: string; purpose: string }[] = manifest.icons
  expect(icons.map((icon) => `${icon.sizes} ${icon.purpose}`).sort()).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
  for (const icon of icons) {
    const png = readFileSync(join(BUILT, icon.src))
    // A PNG's own width and height, from its header.
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes)
  }
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1)
})

test('with the network off the app opens from its kept files, at any address', async ({ page, context, problems }) => {
  await openAndKeep(page)
  await context.setOffline(true)
  await page.goto(`${builtUrl()}/settings`)
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect(page.getByText('No signal', { exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.fonts.check('16px "Archivo Variable"'))).toBe(true)
  // The one thing that may fail with no network is a call to the API.
  problems.splice(0, problems.length, ...problems.filter((line) => !line.includes('ERR_INTERNET_DISCONNECTED')))
})

test('no answer from the API is ever kept', async ({ page }) => {
  await openAndKeep(page)
  await page.reload()
  await page.evaluate(() => fetch('/api/v1/health').then((response) => response.json()))
  const kept = await page.evaluate(async () => {
    const paths: string[] = []
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname)
    return paths
  })
  expect(kept).toContain('/')
  expect(kept.filter((path) => path.startsWith('/api'))).toEqual([])
})

test('what the device store kept reads back after a reload with the network off', async ({ page, context, problems }) => {
  const source = readFileSync(join(ROOT, 'src', 'app', 'lib', 'offline.ts'), 'utf8')
  const { code } = await transformWithOxc(source, 'offline.ts')
  const store = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
  await openAndKeep(page)
  await page.evaluate(async (url) => {
    const { keepOnDevice } = await import(url)
    await keepOnDevice('chosen-pick', { parse: (value: unknown) => value }, { name: 'Example Mill Ruins' })
  }, store)
  await context.setOffline(true)
  await page.reload()
  const kept = await page.evaluate(async (url) => {
    const { readFromDevice } = await import(url)
    return readFromDevice('chosen-pick', { safeParse: (data: unknown) => ({ success: true, data }) })
  }, store)
  expect(kept.value).toEqual({ name: 'Example Mill Ruins' })
  problems.length = 0
})

test('no built page, style or script names another host for a script, a font or a style', () => {
  const files = readdirSync(BUILT, { recursive: true, encoding: 'utf8' }).filter((file) => /\.(html|css|js)$/.test(file))
  expect(files.length).toBeGreaterThan(2)
  const outside: string[] = []
  for (const file of files) {
    const text = readFileSync(join(BUILT, file), 'utf8')
    const pattern = file.endsWith('.js') ? /(?:import\s*\(?|from|importScripts\()\s*["'`]((?:https?:)?\/\/[^"'`]+)/g : /(?:src|href)=["']((?:https?:)?\/\/[^"']+)|url\(["']?((?:https?:)?\/\/[^)"']+)|@import\s+["']((?:https?:)?\/\/[^"']+)/g
    for (const match of text.matchAll(pattern)) outside.push(`${file}: ${match[1] ?? match[2] ?? match[3]}`)
  }
  expect(outside).toEqual([])
})
