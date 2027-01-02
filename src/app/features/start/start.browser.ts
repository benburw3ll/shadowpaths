// The first thing the owner ever sees, from an empty database to a Home that has moved.
import type { Page } from '@playwright/test'
import { NewStartPoint, StartPointsAnswer } from '../../../shared/contracts/start.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

/** Counts how often the page asks for one path of the API. */
function counting(page: Page, path: string): { count: number } {
  const seen = { count: 0 }
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === `/api/v1${path}`) seen.count++
  })
  return seen
}
const lookups = (page: Page) => counting(page, '/start/lookup')

/** A map that opens close in on open water, so one tap means one spot. */
const closeIn = (page: Page, opens_on = [-39.501, 30.499, -39.499, 30.501]) => answer(page, 'GET', '/start/map-style', { style_url: null, credit: [], opens_on })

/** Taps the map at a part of its width and height. */
async function tap(page: Page, across: number, down: number): Promise<void> {
  const map = page.locator('.map canvas')
  await expect(page.locator('.map[aria-busy=true]')).toHaveCount(0)
  const box = (await map.boundingBox())!
  await map.click({ position: { x: box.width * across, y: box.height * down } })
}

/** Presses save, keeps nothing, and hands back the Home that was sent. */
async function sentHome(page: Page, problems: string[]): Promise<NewStartPoint> {
  await answer(page, 'PUT', '/start/home', { code: 'internal', message: 'Not kept: this is a test.' }, 500)
  const sent = page.waitForRequest((request) => request.method() === 'PUT')
  await page.getByRole('button', { name: 'Move Home here' }).click()
  const home = NewStartPoint.parse((await sent).postDataJSON())
  await expect(page.getByText('Not kept: this is a test.')).toBeVisible()
  // The browser itself logs the refusal.
  problems.length = 0
  return home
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

  test('a typed address is looked up exactly once for each press, and the answer chosen becomes Home with no map', async ({ page, freshUrl }) => {
    const asked = lookups(page)
    const mapped = counting(page, '/start/map-style')
    await page.goto(freshUrl)
    const address = page.getByRole('textbox', { name: 'Address' })
    await address.pressSequentially('400 Nowhere')
    expect(asked.count, 'the exact lookup waits for the button').toBe(0)
    await page.getByRole('button', { name: 'Look up' }).click()
    await expect(page.getByText('No address like that was found.')).toBeVisible()
    expect(asked.count).toBe(1)

    await address.fill('1 Example Street')
    await page.getByRole('button', { name: 'Look up' }).click()
    await expect(page.getByRole('heading', { name: 'Which one?' })).toBeVisible()
    expect(asked.count).toBe(2)
    await shot(page, 'features/start', 'set-home-choose')
    await page.getByRole('button', { name: /Sampletown/ }).click()

    await expect(page.getByRole('region', { name: 'Is this it?' })).toContainText('1 Example Street')
    const save = page.getByRole('button', { name: 'Set Home here' })
    await expect(save).toBeInViewport({ ratio: 1 })
    await shot(page, 'features/start', 'set-home-confirm')
    // A map of it would show the tile host where Home is.
    await expect(page.locator('.map')).toHaveCount(0)
    expect(mapped.count).toBe(0)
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

test.describe('the picker', () => {
  const match = { address: '1 Example Street, Sampletown', lat: 30.5, lon: -39.5 }

  test('an exact address is listed once a whole one is typed, and the one picked needs no lookup', async ({ page, problems }) => {
    const asked = lookups(page)
    const searched = counting(page, '/start/suggest')
    const whereTheSearchIs = counting(page, '/start/map-search')
    await page.goto('/settings/home')
    const address = page.getByRole('textbox', { name: 'Address' })
    const onMap = page.getByRole('list', { name: 'On the map' })
    await address.pressSequentially('22 Placeholder Road', { delay: 30 })
    await page.waitForTimeout(500)
    expect(searched.count, 'a street with no town is not an address yet').toBe(0)
    const sentWords = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/v1/start/suggest')
    await address.pressSequentially(' Testbury', { delay: 30 })
    await expect(onMap.getByRole('listitem')).toHaveCount(1)
    // The typing paused once, so the lookup was asked once and not for every letter.
    expect(searched.count).toBe(1)
    // A start point's address goes to the address lookup alone: this device asks no search of the map for it.
    expect((await sentWords).postDataJSON()).toEqual({ text: '22 Placeholder Road Testbury', addresses_only: true })
    expect(whereTheSearchIs.count).toBe(0)
    await shot(page, 'features/start', 'move-home-suggest')
    await onMap.getByRole('button', { name: '22 Placeholder Road Testbury' }).click()

    await expect(page.getByRole('region', { name: 'Is this it?' })).toContainText('22 Placeholder Road')
    await expect(page.locator('.map')).toHaveCount(0)
    const sent = await sentHome(page, problems)
    expect(sent).toMatchObject({ address_text: '22 Placeholder Road, Testbury', lat: 30.34, lon: -39.72 })
    expect(asked.count).toBe(0)
  })

  test('the map opens on a found address only when asked, and a pin moved far from it leaves it behind', async ({ page, problems }) => {
    await answer(page, 'POST', '/start/lookup', { matches: [match] })
    await page.goto('/settings/home')
    await page.getByRole('textbox', { name: 'Address' }).fill('1 Example Street')
    await page.getByRole('button', { name: 'Look up' }).click()
    await page.getByRole('button', { name: /Move the pin on a map/ }).click()
    const save = page.getByRole('button', { name: 'Move Home here' })
    await expect(page.locator('[data-pin=start]')).toBeVisible()
    await expect(save).toBeInViewport({ ratio: 1 })
    await shot(page, 'features/start', 'move-home-map')

    // A few doors along it is the same address.
    await tap(page, 0.6, 0.6)
    await expect(page.getByText(match.address)).toBeVisible()
    // Further out, the edge of the map is another part of town.
    await page.locator('.map canvas').press('-')
    await page.waitForTimeout(500)
    await tap(page, 0.08, 0.92)
    await expect(page.getByText('Got it. Tap again to move the pin.')).toBeVisible()
    await expect(page.getByText(match.address)).toHaveCount(0)
    const sent = await sentHome(page, problems)
    expect(sent.address_text).toBeNull()
    expect(sent.lon).toBeLessThan(match.lon)
  })

  test('a tap on the same spot, or on the pin that is there, still reaches the map', async ({ page, problems }) => {
    await page.goto('/settings/home')
    await page.getByRole('button', { name: 'Drop a pin instead' }).click()
    const map = page.locator('.map')
    const pin = page.locator('[data-pin=start] button')
    // The map comes to the spot that was tapped, so that spot is in the middle from then on.
    for (const said of ['Nearer. Tap the spot again.', 'Nearer. Tap the spot again.', 'Got it. Tap again to move the pin.']) {
      await page.waitForTimeout(700)
      const box = (await map.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await expect(page.getByText(said)).toBeVisible()
      await expect(pin).toHaveCount(said.startsWith('Got it') ? 1 : 0)
    }

    await page.waitForTimeout(700)
    const before = (await pin.boundingBox())!
    await page.mouse.click(before.x + before.width / 2, before.y + 20)
    await expect.poll(async () => (await pin.boundingBox())!.y).toBeLessThan(before.y - 10)
    await sentHome(page, problems)
  })

  test('with keys alone a pin is dropped, and pressing it moves nothing', async ({ page }) => {
    await closeIn(page)
    await page.goto('/settings/home')
    await page.getByRole('button', { name: 'Drop a pin instead' }).press('Enter')
    await expect(page.locator('.map[aria-busy=true]')).toHaveCount(0)
    await page.locator('.map canvas').press('Enter')
    const pin = page.locator('[data-pin=start] button')
    const there = await pin.boundingBox()
    await pin.press('Enter')
    await expect(pin).toHaveAttribute('aria-expanded', 'false')
    await page.waitForTimeout(300)
    expect(await pin.boundingBox()).toEqual(there)
  })

  test('an answer that comes late does not take the place of a dropped pin', async ({ page, problems }) => {
    await closeIn(page)
    let reply = () => {}
    const held = new Promise<void>((resolve) => (reply = resolve))
    await page.route('**/api/v1/start/lookup', async (route) => {
      await held
      await route.fulfill({ json: { matches: [match] } })
    })
    await page.goto('/settings/home')
    await page.getByRole('textbox', { name: 'Address' }).fill('1 Example Street')
    await page.getByRole('button', { name: 'Look up' }).click()
    await page.getByRole('button', { name: 'Drop a pin instead' }).click()
    await tap(page, 0.5, 0.5)
    await expect(page.getByText('Got it. Tap again to move the pin.')).toBeVisible()

    const answered = page.waitForResponse('**/api/v1/start/lookup')
    reply()
    await (await answered).finished()
    await page.waitForTimeout(100)
    await expect(page.getByText('Got it. Tap again to move the pin.')).toBeVisible()
    expect((await sentHome(page, problems)).address_text).toBeNull()
  })

  test('with no signal a lookup says so at once, and is not sent later', async ({ page, context, problems }) => {
    const asked = lookups(page)
    await page.goto('/settings/home')
    await page.getByRole('textbox', { name: 'Address' }).fill('1 Example Street')
    await context.setOffline(true)
    await page.getByRole('button', { name: 'Look up' }).click()
    await expect(page.getByText('No signal. This needs a connection.')).toBeVisible()
    await context.setOffline(false)
    await page.waitForTimeout(300)
    expect(asked.count).toBe(1)
    problems.length = 0
  })

  test('a pin past the date line has a longitude that is one', async ({ page, problems }) => {
    await closeIn(page, [179.999, 30.499, 180, 30.501]) // box:allow
    await page.goto('/settings/home')
    await page.getByRole('button', { name: 'Drop a pin instead' }).click()
    await tap(page, 0.95, 0.5)
    const { lon } = await sentHome(page, problems)
    expect(lon).toBeLessThan(-179) // box:allow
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
