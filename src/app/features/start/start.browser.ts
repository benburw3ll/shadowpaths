// The first thing the owner ever sees, from an empty database to a Home that has moved.
import type { Page } from '@playwright/test'
import { StartPointsAnswer } from '../../../shared/contracts/start.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

/** Counts the lookups the page asks for. */
function lookups(page: Page): { count: number } {
  const seen = { count: 0 }
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/start/lookup') seen.count++
  })
  return seen
}

const points = async (page: Page, url: string) => StartPointsAnswer.parse(await (await page.request.get(`${url}/api/v1/start/points`)).json())

test.describe('on an empty database', () => {
  // One story in three parts: each finds what the one before it left.
  test.describe.configure({ mode: 'serial' })

  test('every screen opens to Set Home, with no errors', async ({ page, freshUrl }) => {
    for (const path of ['/walks', '/settings', '/']) {
      await page.goto(freshUrl + path)
      await expect(page.getByRole('heading', { name: 'Where is Home?' })).toBeVisible()
      await expect(page.getByRole('navigation')).toHaveCount(0)
    }
    await shot(page, 'features/start', 'set-home')
  })

  test('a typed address is looked up once for each press, and the answer chosen becomes Home', async ({ page, freshUrl }) => {
    const asked = lookups(page)
    await page.goto(freshUrl)
    const address = page.getByRole('textbox', { name: 'Address' })
    await address.pressSequentially('400 Nowhere')
    expect(asked.count, 'nothing is looked up while typing').toBe(0)
    await page.getByRole('button', { name: 'Look up' }).click()
    await expect(page.getByText('No address like that was found.')).toBeVisible()
    expect(asked.count).toBe(1)

    await address.fill('1 Example Street')
    await page.getByRole('button', { name: 'Look up' }).click()
    await expect(page.getByRole('heading', { name: 'Which one?' })).toBeVisible()
    expect(asked.count).toBe(2)
    await shot(page, 'features/start', 'set-home-choose')
    await page.getByRole('button', { name: /Sampletown/ }).click()

    await expect(page.locator('[data-pin=start]')).toBeVisible()
    await expect(page.locator('.map canvas')).toBeVisible()
    const save = page.getByRole('button', { name: 'Set Home here' })
    await expect(save).toBeInViewport({ ratio: 1 })
    await shot(page, 'features/start', 'set-home-map')
    await save.click()

    await expect(page.getByText('Home is set')).toBeVisible()
    await expect(page.getByRole('navigation')).toBeVisible()
    expect(asked.count).toBe(2)
    expect((await points(page, freshUrl)).home).toMatchObject({ label: 'Home', address_text: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 })
  })

  test('Settings shows Home, and a dropped pin moves it with no lookup', async ({ page, freshUrl }) => {
    const asked = lookups(page)
    const before = (await points(page, freshUrl)).home!
    await page.goto(`${freshUrl}/settings`)
    await expect(page.getByRole('region', { name: 'Home' })).toContainText('1 Example Street, Sampletown')
    await shot(page, 'features/start', 'home-section')

    await page.getByRole('link', { name: 'Move Home' }).click()
    await page.getByRole('button', { name: 'Drop a pin instead' }).click()
    const map = page.locator('.map canvas')
    const save = page.getByRole('button', { name: 'Move Home here' })
    await expect(save).toBeDisabled()
    // Each tap from far out brings the map nearer, until one means a single spot.
    for (const said of ['Nearer. Tap the spot again.', 'Nearer. Tap the spot again.', 'Got it. Tap again to move the pin.']) {
      await page.waitForTimeout(700)
      const box = (await map.boundingBox())!
      await map.click({ position: { x: box.width * 0.4, y: box.height * 0.6 } })
      await expect(page.getByText(said)).toBeVisible()
      if (said.startsWith('Got it')) break
    }
    await expect(save).toBeEnabled()
    await shot(page, 'features/start', 'move-home-pin')
    await save.click()

    await expect(page).toHaveURL(/\/settings$/)
    await expect(page.getByRole('region', { name: 'Home' })).toContainText('A pin on the map')
    expect(asked.count).toBe(0)
    const after = (await points(page, freshUrl)).home!
    expect(after.id).not.toBe(before.id)
    expect(after.address_text).toBeNull()
  })
})

test.describe('the map', () => {
  // A stand-in for the real style, answered here: nothing leaves the machine.
  const real = (style_url: string) => ({
    style_url,
    credit: [
      { text: 'OpenFreeMap', url: 'https://openfreemap.org' },
      { text: '© OpenMapTiles', url: 'https://www.openmaptiles.org/' },
      { text: 'Data from OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
    ],
    opens_on: [-40, 30, -39, 31],
  })

  test('draws its pins on the grid, and says what a pressed one is', async ({ page }) => {
    await page.goto('/gallery')
    const map = page.getByRole('group', { name: 'Example Mill Ruins and its parking' })
    await map.scrollIntoViewIfNeeded()
    for (const kind of ['place', 'parking', 'way-in']) await expect(map.locator(`[data-pin=${kind}] button`)).toBeInViewport({ ratio: 1 })
    await shot(page, 'ui', 'map')
    await expect(map.getByText('690 ft walk in')).toBeVisible()
    await map.getByRole('button', { name: 'Example Mill Ruins, Loved' }).click()
    await expect(map.getByRole('link', { name: /Example Mill Ruins/ })).toBeVisible()
    await expect(map.getByText('690 ft walk in')).toHaveCount(0)
    await expect(map.getByText('OpenFreeMap')).toHaveCount(0)
  })

  test('credits the real map in its corner, with the way to the sources', async ({ page, baseURL }) => {
    await answer(page, 'GET', '/start/map-style', real(`${baseURL}/a-style.json`))
    await page.route('**/a-style.json', (route) => route.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'paper', type: 'background', paint: { 'background-color': '#f8f4f0' } }] } }))
    await page.goto('/gallery')
    const map = page.getByRole('group', { name: 'Example Mill Ruins and its parking' })
    for (const { text, url } of real('').credit) await expect(map.getByRole('link', { name: text })).toHaveAttribute('href', url)
    await expect(map.getByRole('link', { name: 'Sources' })).toHaveAttribute('href', '/sources')
    await expect(map.locator('[data-pin=parking]')).toBeVisible()
  })

  test('still shows its pins when the real map can not be reached', async ({ page, baseURL, problems }) => {
    await answer(page, 'GET', '/start/map-style', real(`${baseURL}/a-style.json`))
    await page.route('**/a-style.json', (route) => route.abort())
    await page.goto('/gallery')
    const map = page.getByRole('group', { name: 'Example Mill Ruins and its parking' })
    await expect(map.getByText('The map can not be reached.')).toBeVisible()
    await expect(map.locator('[data-pin=parking]')).toBeVisible()
    // The browser itself logs the request that failed.
    problems.length = 0
  })
})
