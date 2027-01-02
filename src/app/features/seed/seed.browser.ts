import type { Locator, Page } from '@playwright/test'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'
import type { SeedMatchesAnswer, SeedPlace, SeedPlacesAnswer, WalksWithoutPlaceAnswer } from '../../../shared/contracts/seed.ts'

const WHERE = 'features/seed'
const id = (n: number) => `01930000-0009-7000-8000-${String(n).padStart(12, '0')}`
const seed = (n: number, name: string, more: Partial<SeedPlace> = {}, place: Partial<SeedPlace['place']> = {}): SeedPlace => ({
  ref: String(n),
  name,
  place: { id: id(n), name, state: 'unlocated', retired_reason: null, located: false, ...place },
  tick: null,
  logged: 0,
  logged_rating: null,
  matches: 0,
  ...more,
})

const PLACES: SeedPlacesAnswer = {
  places: [
    seed(1, 'Demo Brickworks', { matches: 1 }),
    seed(2, 'Example Hidden Falls', { tick: { walked_on: null, rating: 'loved' }, matches: 1 }),
    seed(3, 'Fixture Fire Lookout'),
    seed(4, 'Mock Schoolhouse'),
    seed(5, 'Sample Pump House', { tick: { walked_on: null, rating: 'fine' } }, { state: 'candidate', located: true }),
    seed(6, 'Sample Timber Bridge', { tick: { walked_on: null, rating: 'loved' } }),
    seed(7, 'Testbury Quarry', { logged: 2, logged_rating: 'loved' }, { name: 'Testbury Quarry Pond', state: 'checked', located: true }),
    seed(8, 'Trial Gravel Pit', { tick: { walked_on: null, rating: 'never-again' } }, { state: 'retired', retired_reason: 'never-again' }),
  ],
}
const MATCHES: SeedMatchesAnswer = {
  matches: [{ id: id(20), name: 'Demo Brickworks', summary: 'Two kilns and a tall chimney at the edge of a field.', lat: 30.42, lon: -39.63, access: 'walkable', dogs: 'unknown', tags: ['industrial', 'abandoned'], walked: false }],
}
const WALKS: WalksWithoutPlaceAnswer = {
  walks: [
    { id: id(30), memo: 'the walk along the old timber bridge', walked_on: null, rating: 'loved' },
    { id: id(31), memo: 'gravel road past the tall water tower, then back by the canal', walked_on: '2024-10-05', rating: null },
  ],
}

/** How far a pin's foot stands from a point of its map, in pixels. A pin that is not drawn is far. */
async function pinFrom(map: Locator, name: string, point: { x: number; y: number }): Promise<number> {
  const face = map.getByRole('button', { name, exact: true })
  if ((await face.count()) !== 1) return Infinity
  const [pin, frame] = await Promise.all([face.boundingBox(), map.boundingBox()])
  if (!pin || !frame) return Infinity
  return Math.hypot(pin.x + pin.width / 2 - frame.x - point.x, pin.y + pin.height - frame.y - point.y)
}

async function review(page: Page, walks = WALKS): Promise<void> {
  await answer(page, 'GET', '/seed/places', PLACES)
  await answer(page, 'GET', '/seed/walks-without-place', walks)
  await answer(page, 'GET', `/seed/places/${id(1)}/matches`, MATCHES)
  await page.goto('/places/seed')
  await expect(page.getByRole('heading', { name: 'Places you already knew' })).toBeVisible()
}

test('a tick, a rating and an untick land, and the row stays put until the view changes', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('link', { name: /Places you already knew/ }).click()
  const row = page.getByRole('listitem').filter({ hasText: 'Mock Schoolhouse' })
  const tick = row.getByRole('checkbox', { name: 'Walked: Mock Schoolhouse' })
  await expect(tick).not.toBeChecked()
  await tick.click()
  await expect(tick).toBeChecked()
  await row.getByRole('button', { name: 'Fine' }).click()
  await expect(row.getByRole('button', { name: 'Fine' })).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await page.getByRole('radio', { name: 'All' }).click()
  await expect(row.getByRole('button', { name: 'Fine' })).toHaveAttribute('aria-pressed', 'true')
  await row.getByRole('button', { name: 'Never again' }).click()
  await expect(page.getByRole('dialog', { name: 'Never go back to Mock Schoolhouse?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()

  await tick.click()
  await expect(tick).not.toBeChecked()
  await expect(page.getByText('No longer marked as walked')).toBeVisible()
  await page.reload()
  await expect(row.getByRole('checkbox')).not.toBeChecked()
})

test('the review, its match and its pin', async ({ page }) => {
  await review(page)
  await shot(page, WHERE, 'seed-to-settle')
  await page.getByRole('radio', { name: 'All' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'On the map as Testbury Quarry Pond' })).toBeVisible()
  await shot(page, WHERE, 'seed-all', { fullPage: true })

  await page.getByRole('button', { name: 'Match found' }).first().click()
  const match = page.getByRole('dialog', { name: 'Is it this Demo Brickworks?' })
  await expect(match.getByRole('button', { name: 'Not the same' })).toBeVisible()
  await shot(page, WHERE, 'seed-match')
  await match.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Pin it' }).first().click()
  const pin = page.getByRole('dialog', { name: 'Where is Fixture Fire Lookout?' })
  await expect(pin.getByRole('button', { name: 'It is here' })).toBeDisabled()
  // The map is searched for the place's own name as the sheet opens, and one tap takes what it has.
  await expect(pin.getByRole('textbox', { name: 'Find it by name or address' })).toHaveValue('Fixture Fire Lookout')
  const found = pin.getByRole('list', { name: 'On the map' }).getByRole('button', { name: 'Fixture Fire Lookout Exampleton, ZZ' })
  await expect(found).toBeVisible()
  await shot(page, WHERE, 'seed-pin-found')
  await found.click()
  await expect(pin.getByText('Got it. Tap again to move the pin.')).toBeVisible()
  await expect(pin.getByRole('button', { name: 'It is here' })).toBeEnabled()
  // The map has gone to it, close in: the pin stands in the middle.
  const map = pin.getByRole('group', { name: 'Map for dropping a pin' })
  const frame = (await map.boundingBox()) ?? { width: 0, height: 0 }
  await expect.poll(() => pinFrom(map, 'Fixture Fire Lookout', { x: frame.width / 2, y: frame.height / 2 })).toBeLessThan(12)
  // A tap on the map still moves it, and so near a single tap counts.
  const tap = { x: 60, y: 300 }
  await map.click({ position: tap })
  await expect.poll(() => pinFrom(map, 'Fixture Fire Lookout', tap)).toBeLessThan(12)
  await expect(pin.getByRole('button', { name: 'It is here' })).toBeEnabled()
  await shot(page, WHERE, 'seed-pin')
})

test('a walk with no place is attached to one found by its name', async ({ page }) => {
  await review(page)
  await page.getByRole('radio', { name: /No place/ }).click()
  await expect(page.getByText('the walk along the old timber bridge')).toBeVisible()
  await shot(page, WHERE, 'seed-walks')
  await page.getByRole('button', { name: 'Attach to a place' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Which place was it?' })
  await sheet.getByRole('textbox', { name: 'Find a place' }).fill('bridge')
  await expect(sheet.getByRole('button', { name: /Sample Timber Bridge/ })).toBeVisible()
  await shot(page, WHERE, 'seed-attach')
})

test('a walk rated never again asks before it takes its place off the list, and Undo takes it back', async ({ page }) => {
  await review(page, { walks: [{ ...WALKS.walks[0]!, rating: 'never-again' }] })
  const sent: unknown[] = []
  await page.route(`**/api/v1/seed/walks/${id(30)}/place`, async (route) => {
    sent.push(route.request().postDataJSON())
    await route.fulfill({ json: WALKS })
  })
  await page.getByRole('radio', { name: /No place/ }).click()
  await page.getByRole('button', { name: 'Attach to a place' }).click()
  await page.getByRole('textbox', { name: 'Find a place' }).fill('bridge')
  await page.getByRole('button', { name: /Sample Timber Bridge/ }).click()
  const ask = page.getByRole('dialog', { name: 'Never go back to Sample Timber Bridge?' })
  await expect(ask).toBeVisible()
  await shot(page, WHERE, 'seed-attach-never')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  expect(sent).toEqual([])

  await page.getByRole('button', { name: /Sample Timber Bridge/ }).click()
  await ask.getByRole('button', { name: 'Attach and retire' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => sent).toEqual([{ place_id: expect.any(String) as unknown }, { place_id: null }])
})

test('never again, once it is confirmed, takes the place off the list', async ({ page }) => {
  const placeOf = async () => {
    const { places } = (await (await page.request.get('/api/v1/seed/places')).json()) as SeedPlacesAnswer
    return places.find((one) => one.name === 'Mock Schoolhouse')!.place
  }
  const { id: school } = await placeOf()
  await page.goto('/places/seed')
  const row = page.getByRole('listitem').filter({ hasText: 'Mock Schoolhouse' })
  await row.getByRole('button', { name: 'Never again' }).click()
  await page.getByRole('dialog', { name: 'Never go back to Mock Schoolhouse?' }).getByRole('button', { name: 'Never again' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row.getByRole('button', { name: 'Never again' })).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('Out for good')
  expect(await placeOf()).toMatchObject({ id: school, state: 'retired', retired_reason: 'never-again' })

  // Its own page says so too. Then it goes back as the next test expects it.
  await page.goto(`/places/${school}`)
  await expect(page.getByText('Retired: you said never again.')).toBeVisible()
  expect((await page.request.put(`/api/v1/seed/places/${school}/walked`, { data: { walked: false } })).ok()).toBe(true)
  expect(await placeOf()).toMatchObject({ state: 'unlocated', retired_reason: null })
})
