// Logging a walk as the owner does it, standing at the car. Each test takes back what it logged, so
// the next one finds the invented places as they were.
import type { Page } from '@playwright/test'
import { fixtureId, placeId } from '../../../../fixtures/sample-county/index.ts'
import { WalkView } from '../../../shared/contracts/walks.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

const MILL = placeId('Example Mill Ruins')

/** Keeps the mill as the chosen pick on the device, with the two ids the form reads of what the ask keeps. */
async function choose(page: Page): Promise<void> {
  await page.goto('/walks/new')
  await page.evaluate(
    async (chosen) => {
      const { keepOnDevice } = await import('/src/app/lib/offline.ts' as string)
      await keepOnDevice('chosen-pick', { parse: (value: unknown) => value }, chosen)
    },
    { place: { place_id: MILL, spot: { id: fixtureId('spot', 1, 1) } } },
  )
  await page.reload()
}

/** Everything the device store holds. */
const keptOnDevice = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done, failed) => {
        const open = indexedDB.open('shadowpaths')
        open.onerror = () => failed(open.error)
        open.onsuccess = () => {
          const store = open.result.transaction('kept').objectStore('kept')
          const [keys, values] = [store.getAllKeys(), store.getAll()]
          values.onsuccess = () => {
            open.result.close()
            done({ keys: keys.result, values: values.result })
          }
        }
      }),
  )

const loggedId = (page: Page) => /\/walks\/([0-9a-f-]{36})/.exec(page.url())![1]!
const readBack = async (page: Page, id: string) => WalkView.parse(await (await page.request.get(`/api/v1/walks/${id}`)).json())

async function undo(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Taken back. Nothing was logged.')).toBeVisible()
}

test('a walk at the chosen pick is saved with one tap, and Undo takes it back', async ({ page }) => {
  await choose(page)
  await expect(page.getByRole('heading', { name: 'Example Mill Ruins' })).toBeVisible()
  await expect(page.getByText('Pull-off, 460 ft walk in')).toBeVisible()
  const loved = page.getByRole('button', { name: 'Loved it' })
  await expect(loved).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Never again' })).toBeInViewport({ ratio: 1 })
  await shot(page, 'features/walks', 'log-a-walk')

  let taps = 0
  const tap = async (role: 'button' | 'radio', name: string, group?: string) => {
    taps++
    await (group ? page.getByRole('radiogroup', { name: group }) : page).getByRole(role, { name, exact: group !== undefined }).click()
  }
  await tap('button', 'Loved it')
  await expect(page.getByText('Walk saved')).toBeVisible()
  const id = loggedId(page)
  expect(await readBack(page, id)).toMatchObject({ place: { id: MILL }, parking_spot: { kind: 'pull-off' }, card: { rating: 'loved', people: null } })

  // All five answers: still within seven taps.
  await tap('radio', 'Nobody', 'Who else was there?')
  await tap('radio', 'As described', 'How was the parking?')
  await tap('radio', 'No', 'Any trouble getting in?')
  await tap('radio', 'Yes', 'Would you come back?')
  expect(taps).toBeLessThanOrEqual(7)
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect.poll(async () => (await readBack(page, id)).card).toEqual({ rating: 'loved', parking: 'as-described', people: 'empty', access_problem: false, would_come_back: true, note: null })
  await undo(page)
  await expect(page).toHaveURL(new RegExp(`/walks/new\\?place=${MILL}`))
  expect((await page.request.get(`/api/v1/walks/${id}`)).status()).toBe(404)
})

test('the rest of the card is saved as it is tapped, and is there after a reload', async ({ page }) => {
  await page.goto(`/walks/new?place=${placeId('Fixture Brickworks')}`)
  await page.getByRole('button', { name: 'It was fine' }).click()
  await expect(page.getByRole('heading', { name: 'Fixture Brickworks' })).toBeVisible()
  await page.getByRole('radio', { name: 'A few' }).click()
  await page.getByRole('button', { name: 'Lot, 0.3 mi away' }).click()
  await page.getByRole('textbox', { name: 'Note' }).fill('Two kilns, and a fox asleep in one.')
  await page.getByRole('textbox', { name: 'Note' }).blur()
  await expect.poll(async () => (await readBack(page, loggedId(page))).card?.note).toBe('Two kilns, and a fox asleep in one.')
  await page.reload()
  await expect(page.getByRole('radio', { name: 'A few' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Lot, 0.3 mi away' })).toHaveAttribute('aria-pressed', 'true')
  await shot(page, 'features/walks', 'walk-card', { fullPage: true })
  expect((await page.request.delete(`/api/v1/walks/${loggedId(page)}`)).ok()).toBe(true)
})

test('Undo just after typing a note leaves nothing logged', async ({ page }) => {
  for (const leaveFocus of [false, true]) {
    await page.goto(`/walks/new?place=${MILL}`)
    await page.getByRole('button', { name: 'Loved it' }).click()
    const note = page.getByRole('textbox', { name: 'Note' })
    await note.fill('Owls in the wheel pit.')
    const id = loggedId(page)
    // Whichever is sent first is answered last, unless one waits for the other.
    await page.route(`**/api/v1/walks/${id}*`, async (route) => {
      await new Promise((done) => setTimeout(done, route.request().method() === 'PUT' ? 1200 : 1000))
      await route.continue()
    })
    // A tap on a phone may leave the note focused, so its save comes on the pause instead.
    if (leaveFocus) await page.getByRole('button', { name: 'Undo' }).evaluate((button: HTMLElement) => button.click())
    else await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByText('Taken back. Nothing was logged.')).toBeVisible()
    await page.waitForTimeout(1500)
    expect((await page.request.get(`/api/v1/walks/${id}`)).status()).toBe(404)
  }
})

test('with the network off the answer stays on the screen, and nothing is kept on the device', async ({ page, context, problems }) => {
  await choose(page)
  await expect(page.getByRole('heading', { name: 'Example Mill Ruins' })).toBeVisible()
  const before = await keptOnDevice(page)
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Loved it' }).click()
  await expect(page.getByText('No signal. Your answers are still here')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Loved it' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 })
  await shot(page, 'features/walks', 'log-no-signal')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('No signal. Your answers are still here')).toBeVisible()
  expect(await keptOnDevice(page)).toEqual(before)

  // It saves by itself as the signal comes back.
  await context.setOffline(false)
  await expect(page.getByText('Walk saved')).toBeVisible()
  await undo(page)
  // The browser itself logs each request that failed.
  problems.splice(0, problems.length, ...problems.filter((line) => !line.includes('ERR_INTERNET_DISCONNECTED')))
})

test('somewhere new is a name, and a pin when the owner wants one', async ({ page }) => {
  const addresses: string[] = []
  page.on('request', (request) => void (request.url().includes('/api/') && addresses.push(decodeURIComponent(request.url()))))
  await page.goto('/walks/new')
  await expect(page.getByRole('heading', { name: 'Where did you walk?' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Name of the place' }).fill('sample li')
  await expect(page.getByRole('list', { name: 'Places by that name' }).getByRole('listitem')).toHaveCount(3)
  await shot(page, 'features/walks', 'log-where')
  await page.getByRole('textbox', { name: 'Name of the place' }).fill('Sample Weir')
  await page.getByRole('button', { name: 'Somewhere new: Sample Weir' }).click()

  await page.getByRole('button', { name: 'Drop a pin where it is' }).click()
  const map = page.locator('.map canvas')
  // Each tap from far out brings the map nearer, until one means a single spot.
  for (let taps = 0; taps < 6 && !(await page.getByText('Pinned. Tap again to move it.').isVisible()); taps++) {
    const box = (await map.boundingBox())!
    await map.click({ position: { x: box.width * 0.4, y: box.height * 0.6 } })
    await page.waitForTimeout(700)
  }
  await expect(page.getByText('Pinned. Tap again to move it.')).toBeVisible()
  await shot(page, 'features/walks', 'log-new-place')
  await page.getByRole('button', { name: 'Loved it' }).click()
  await expect(page.getByText('Walk saved')).toBeVisible()
  const { place } = await readBack(page, loggedId(page))
  expect(place).toMatchObject({ name: 'Sample Weir', state: 'candidate' })
  await undo(page)
  // Neither the name nor the point was in an address, on the way there or back.
  expect(addresses.length).toBeGreaterThan(3)
  expect([...addresses, decodeURIComponent(page.url())].join('\n')).not.toMatch(/weir|sample|30\.\d|39\.\d/i)
  // The place came with the walk, so it went with it.
  expect((await page.request.get(`/api/v1/walks/places/${place!.id}`)).status()).toBe(404)
})

test('a place picked from what the map has comes with its name and its point', async ({ page }) => {
  await page.goto('/walks/new')
  const box = page.getByRole('textbox', { name: 'Name of the place' })
  const onMap = page.getByRole('list', { name: 'On the map' })
  // Typed the way a person does: some of the name, and the town.
  await box.fill('the placeholder landing mock')
  await expect(onMap.getByRole('listitem')).toHaveCount(1)
  await expect(onMap.getByRole('button', { name: 'The Placeholder Landing Mockford, ZZ' })).toBeVisible()
  await shot(page, 'features/walks', 'log-on-the-map')
  await onMap.getByRole('button', { name: /The Placeholder Landing/ }).click()

  await expect(page.getByRole('heading', { name: 'The Placeholder Landing' })).toBeVisible()
  await expect(page.getByText('New to your places · Mockford, ZZ')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Loved it' })).toBeInViewport({ ratio: 1 })
  await shot(page, 'features/walks', 'log-found-place')
  await page.getByRole('button', { name: 'Move its pin' }).click()
  await expect(page.getByText('Pinned. Tap again to move it.')).toBeVisible()
  await expect(page.locator('[data-pin=place]')).toBeVisible()
  await page.getByRole('button', { name: 'Loved it' }).click()
  await expect(page.getByText('Walk saved')).toBeVisible()
  const { place } = await readBack(page, loggedId(page))
  expect(place).toMatchObject({ name: 'The Placeholder Landing', state: 'candidate', lat: 30.633, lon: -39.327 })
  await undo(page)
  expect((await page.request.get(`/api/v1/walks/places/${place!.id}`)).status()).toBe(404)
})

test('a thing on the map that is in the list already is that place, and is shown once', async ({ page }) => {
  await page.goto('/walks/new')
  const box = page.getByRole('textbox', { name: 'Name of the place' })
  const onMap = page.getByRole('list', { name: 'On the map' })
  // By its name alone the list has it, so the map's row for it is left out.
  await box.fill('example mill')
  await expect(page.getByRole('list', { name: 'Places by that name' }).getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Somewhere new/ })).toBeVisible()
  await expect(onMap).toHaveCount(0)
  // With the town typed too no name in the list holds every word, and the map knows which place it is.
  await box.fill('example mill sampletown')
  await expect(onMap.getByRole('button', { name: 'Example Mill Ruins In your places · Sampletown, ZZ' })).toBeVisible()
  await onMap.getByRole('button', { name: /Example Mill Ruins/ }).click()
  await expect(page.getByRole('heading', { name: 'Example Mill Ruins' })).toBeVisible()
  await expect(page.getByText('Pull-off, 460 ft walk in')).toBeVisible()
})

test('this device asks the search of the map itself, and the list still says what is in the places', async ({ page, baseURL }) => {
  // As on the live app: the Worker says where the search is, and the page asks it (docs/adr/0011).
  await answer(page, 'GET', '/start/map-search', { url: `${baseURL}/a-search-of-the-map`, near: { lat: 30.6, lon: -39.4 } })
  const thing = (osm_type: string, osm_id: number, name: string, city: string, lat: number, lon: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { osm_type, osm_id, type: 'other', name, city, state: 'ZZ' } })
  const asked: { url: URL; referer: string | undefined }[] = []
  await page.route(
    (url) => url.pathname === '/a-search-of-the-map',
    (route) => {
      asked.push({ url: new URL(route.request().url()), referer: route.request().headers().referer })
      return route.fulfill({ json: { type: 'FeatureCollection', features: [thing('W', 9002, 'The Fixture Brickworks', 'Testbury', 30.2301, -39.3901), thing('N', 9011, 'Sample Overlook', 'Mockford', 30.61, -39.33)] } })
    },
  )
  await page.goto('/walks/new')
  const sent = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/v1/start/suggest')
  await page.getByRole('textbox', { name: 'Name of the place' }).fill('the fixture brickworks testbury')
  const onMap = page.getByRole('list', { name: 'On the map' })
  await expect(onMap.getByRole('listitem')).toHaveCount(2)
  // The Worker was handed the two rows, and knew one of them as a place of the list.
  await expect(onMap.getByRole('button', { name: 'The Fixture Brickworks In your places · Testbury, ZZ' })).toBeVisible()
  await expect(onMap.getByRole('button', { name: 'Sample Overlook Mockford, ZZ' })).toBeVisible()
  expect(asked).toHaveLength(1)
  expect(Object.fromEntries(asked[0]!.url.searchParams)).toEqual({ q: 'the fixture brickworks testbury', limit: '6', lang: 'en', lat: '30.6', lon: '-39.4', zoom: '9' })
  expect(asked[0]!.referer, 'the search is not told which page asked').toBeUndefined()
  expect((await sent).postDataJSON()).toMatchObject({ text: 'the fixture brickworks testbury', on_map: [{ id: 'way/9002', map_ref: 'way/9002' }, { id: 'node/9011', name: 'Sample Overlook', lat: 30.61, lon: -39.33 }] })
})

test('with the map search down the name can still be typed and added', async ({ page, problems }) => {
  await answer(page, 'POST', '/start/suggest', { code: 'unavailable', message: 'The map search is not answering. Type the name, or drop a pin.' }, 503)
  await page.goto('/walks/new')
  await page.getByRole('textbox', { name: 'Name of the place' }).fill('Sample Weir')
  await expect(page.getByText('The map search is not answering.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Somewhere new: Sample Weir' })).toBeVisible()
  // The browser itself logs the refusal.
  problems.length = 0
})

test('a card says what it did to the place, and never again can be taken back', async ({ page }) => {
  await page.goto(`/walks/new?place=${MILL}`)
  await page.getByRole('button', { name: 'Never again' }).click()
  await expect(page.getByText('This place will not show again.')).toBeVisible()
  await page.getByRole('radio', { name: 'Bad' }).click()
  await expect(page.getByText('Marked bad. No pick here until there is other parking.')).toBeVisible()
  await page.getByRole('radiogroup', { name: 'Any trouble getting in?' }).getByRole('radio', { name: 'Yes' }).click()
  await expect(page.getByText('No pick here until you say on its page that you may be there.')).toBeVisible()
  await page.getByRole('radio', { name: 'Crowded' }).click()
  await expect(page.getByText('It no longer counts as isolated.')).toBeVisible()
  await shot(page, 'features/walks', 'walk-card-never-again', { fullPage: true })

  await page.getByRole('button', { name: 'Bring it back' }).click()
  await expect(page.getByText('It is back in your places.')).toBeVisible()
  await expect(page.getByText('This place will not show again.')).toBeHidden()
  // Taking the walk away puts the parking, the access and the people back.
  const id = loggedId(page)
  expect((await page.request.delete(`/api/v1/walks/${id}`)).ok()).toBe(true)
  const place = await (await page.request.get(`/api/v1/walks/places/${MILL}`)).json()
  expect(place).toMatchObject({ state: 'checked', walks: 0, spots: [{ kind: 'pull-off' }] })
})

test('Undo of a never again brings the place back with it', async ({ page }) => {
  await page.goto(`/walks/new?place=${MILL}`)
  await page.getByRole('button', { name: 'Never again' }).click()
  await expect(page.getByText('This place will not show again.')).toBeVisible()
  await undo(page)
  expect(await (await page.request.get(`/api/v1/walks/places/${MILL}`)).json()).toMatchObject({ state: 'checked', walks: 0 })
})

test('every walk is in the list, and the places on the map', async ({ page }, { project }) => {
  await page.goto('/walks')
  await expect(page.getByRole('heading', { name: 'Log', exact: true })).toBeVisible()
  const { counts } = await (await page.request.get('/api/v1/walks')).json()
  await expect(page.getByText(`${counts.walks} walks at ${counts.places} places`)).toBeVisible()
  const old = page.getByRole('list', { name: 'Before the app' })
  await expect(old.getByText('Place not identified')).toBeVisible()
  await expect(old.getByRole('listitem').filter({ hasText: 'Sample Timber Bridge' })).toContainText('Not on the map yet')
  if (project.name === 'phone') {
    await shot(page, 'features/walks', 'walk-list', { fullPage: true })
    await page.getByRole('tab', { name: 'Map' }).click()
  }
  const map = page.getByRole('group', { name: 'Map of the places you have walked' })
  await expect(map).toHaveAttribute('aria-busy', 'false')
  const { places } = await (await page.request.get('/api/v1/walks/map')).json()
  await expect(page.locator('.map .maplibregl-marker')).toHaveCount(places.length)
  await page.getByRole('button', { name: /Sample County Rail Bed/ }).click()
  await expect(page.getByText('Loved, 2 walks')).toBeVisible()
  await shot(page, 'features/walks', project.name === 'phone' ? 'walk-map' : 'walk-list')
})

test('one walk shows its card, is edited through it, and asks before it is deleted', async ({ page }) => {
  await page.goto(`/walks/new?place=${MILL}`)
  await page.getByRole('button', { name: 'Loved it' }).click()
  await page.getByRole('radio', { name: 'A few' }).click()
  await page.getByRole('textbox', { name: 'Note' }).fill('Owls in the wheel pit.')
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page.getByText('Owls in the wheel pit.')).toBeVisible()
  await expect(page.getByText('Not answered')).toHaveCount(3)
  await expect(page.getByRole('link', { name: /About this place/ })).toHaveAttribute('href', `/places/${MILL}`)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await shot(page, 'features/walks', 'one-walk', { fullPage: true })

  await page.getByRole('link', { name: 'Edit the card' }).click()
  await page.getByRole('radio', { name: 'Bad' }).click()
  await expect(page.getByText('Marked bad. No pick here until there is other parking.')).toBeVisible()
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page.getByText('Bad', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Delete the walk' }).click()
  await expect(page.getByRole('dialog', { name: 'Delete this walk?' })).toBeVisible()
  await shot(page, 'features/walks', 'delete-walk')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('button', { name: 'Delete the walk' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete the walk' }).click()
  await expect(page.getByText('Walk deleted')).toBeVisible()
  await expect(page).toHaveURL(/\/walks$/)
  await expect(page.getByRole('link', { name: /Example Mill Ruins/ })).toHaveCount(0)
})

test('with no walks yet, the log offers to log one', async ({ page }) => {
  await answer(page, 'GET', '/walks', { walks: [], counts: { walks: 0, places: 0 }, next: null })
  await page.goto('/walks')
  await expect(page.getByRole('heading', { name: 'No walks yet' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log a walk' })).toBeInViewport({ ratio: 1 })
  await shot(page, 'features/walks', 'no-walks')
})

test('the map of the walks opens fitted to its pins', async ({ page }, { project }) => {
  const { places } = (await (await page.request.get('/api/v1/walks/map')).json()) as { places: { lat: number; lon: number }[] }
  expect(places.length).toBeGreaterThan(2)
  /** Where each pin's foot stands on the map, from 0 to 1 across and down. */
  const pinsOnTheMap = async (count: number) => {
    await page.goto('/walks')
    if (project.name === 'phone') await page.getByRole('tab', { name: 'Map' }).click()
    const map = page.getByRole('group', { name: 'Map of the places you have walked' })
    await expect(map).toHaveAttribute('aria-busy', 'false')
    const pins = map.locator('.maplibregl-marker')
    await expect(pins).toHaveCount(count)
    const on = (await map.boundingBox())!
    return Promise.all(
      (await pins.all()).map(async (pin) => {
        const { x, y, width, height } = (await pin.boundingBox())!
        return { across: (x + width / 2 - on.x) / on.width, down: (y + height - on.y) / on.height }
      }),
    )
  }
  const inView = (at: { across: number; down: number }) => at.across > 0 && at.across < 1 && at.down > 0 && at.down < 1
  expect((await pinsOnTheMap(places.length)).every(inView)).toBe(true)

  // Two places a kilometre apart: on a map of the whole region they would stand on one another.
  const near = [{ ...places[0]!, lat: 30.5, lon: -39.5 }, { ...places[1]!, lat: 30.51, lon: -39.49 }]
  await answer(page, 'GET', '/walks/map', { places: near })
  const [a, b] = await pinsOnTheMap(2)
  expect([a!, b!].every(inView)).toBe(true)
  expect(Math.max(Math.abs(a!.across - b!.across), Math.abs(a!.down - b!.down))).toBeGreaterThan(0.4)
})
