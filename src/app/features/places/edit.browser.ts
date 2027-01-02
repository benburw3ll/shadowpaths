import type { Page, Route } from '@playwright/test'
import type { CheckResult } from '../../../shared/contracts/core.ts'
import { PlaceSearchAnswer, PlaceView } from '../../../shared/contracts/places.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

const WHERE = 'features/places'

/** A place of the sample as the API has it. What these tests change is answered by the test, so the sample stays as it was. */
async function placeCalled(page: Page, text: string): Promise<PlaceView> {
  const found = await page.request.post('/api/v1/places/search', { data: { text } })
  const [row] = PlaceSearchAnswer.parse(await found.json()).places
  return PlaceView.parse(await (await page.request.get(`/api/v1/places/${row!.id}`)).json())
}

/** Drops a pin. Each tap brings the map nearer, until one means a single spot. */
async function drop(page: Page, label: string, position: { x: number; y: number }) {
  const map = page.getByRole('group', { name: label })
  await expect(map).toHaveAttribute('aria-busy', 'false')
  for (let taps = 0; taps < 6 && (await page.getByText('Got it.').count()) === 0; taps++) {
    await map.click({ position })
    await expect(map).toHaveAttribute('aria-busy', 'false')
  }
  await expect(page.getByText('Got it. Tap again to move the pin.')).toBeVisible()
}

test('the owner adds a place with a name and a pin', async ({ page }) => {
  const like = await placeCalled(page, 'Demo Island Foundry')
  const added: PlaceView = { ...like, name: 'Demo Signal Box', summary: null, source: 'owner', access: 'unknown', dogs: 'unknown', walk_m: null, tags: [], spots: [], sources: [], walks: [], near: [], lacks: ['parking', 'access', 'dogs', 'walk-m'], evidence: { ...like.evidence, access: null, dogs: null, 'walk-m': null, isolated: null } }
  let sent: unknown
  await page.route('**/api/v1/places', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ json: added })
  })
  await answer(page, 'GET', `/places/${like.id}`, added)

  await page.goto('/places')
  await page.getByRole('link', { name: 'Add', exact: true }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Demo Signal Box')
  await drop(page, 'Map to put the place on', { x: 170, y: 190 })
  await shot(page, WHERE, 'place-add')
  await page.getByRole('button', { name: 'Add it', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Demo Signal Box' })).toBeVisible()
  expect(sent).toMatchObject({ name: 'Demo Signal Box', point: { lat: expect.any(Number) as unknown, lon: expect.any(Number) as unknown } })
  await expect(page.getByRole('button', { name: /If you may be there/ })).toBeVisible()
  await shot(page, WHERE, 'place-added', { fullPage: true })
})

test('a place picked from what the map has brings its name and its pin, and one in the list already opens', async ({ page, problems }) => {
  let sent: unknown
  await page.route('**/api/v1/places', async (route) => {
    sent = route.request().postDataJSON()
    await route.fulfill({ status: 409, json: { code: 'conflict', message: 'Not kept: this is a test.' } })
  })
  await page.goto('/places/new')
  const name = page.getByRole('textbox', { name: 'Name', exact: true })
  const onMap = page.getByRole('list', { name: 'On the map' })
  await name.fill('specimen lo')
  await expect(onMap.getByRole('listitem')).toHaveCount(1)
  await shot(page, WHERE, 'place-add-on-the-map')
  await onMap.getByRole('button', { name: 'Specimen Lock and Dam Exampleton, ZZ' }).click()
  await expect(name).toHaveValue('Specimen Lock and Dam')
  await expect(page.getByText('Got it. Tap again to move the pin.')).toBeVisible()
  await expect(page.locator('[data-pin=place]')).toBeVisible()
  // The list folds away once one is taken.
  await expect(onMap).toHaveCount(0)
  await shot(page, WHERE, 'place-add-found')
  await page.getByRole('button', { name: 'Add it', exact: true }).click()
  await expect(page.getByText('Not kept: this is a test.')).toBeVisible()
  expect(sent).toEqual({ name: 'Specimen Lock and Dam', point: { lat: 30.772, lon: -39.668 } })
  // The browser itself logs the refusal.
  problems.length = 0

  const mill = await placeCalled(page, 'Example Mill Ruins')
  await name.fill('example mill')
  await onMap.getByRole('button', { name: 'Example Mill Ruins In your places · Sampletown, ZZ' }).click()
  await expect(page).toHaveURL(new RegExp(`/places/${mill.id}$`))
  await expect(page.getByText('Example Mill Ruins is in your places already')).toBeVisible()
})

test('the owner settles a fact and a parking spot in place', async ({ page }) => {
  const place = await placeCalled(page, 'Example Mill Ruins')
  const sent: unknown[] = []
  const take = async (route: Route) => {
    if (route.request().method() === 'GET') return route.fallback()
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: place })
  }
  await page.route(`**/api/v1/places/${place.id}`, take)
  await page.route(`**/api/v1/places/${place.id}/**`, take)
  await page.goto(`/places/${place.id}`)

  await page.getByRole('button', { name: 'Change access' }).click()
  const access = page.getByRole('dialog', { name: 'May you be there?' })
  await access.getByRole('button', { name: 'Private' }).click()
  await expect(access.getByRole('button', { name: 'Take it off for good' })).toBeDisabled()
  await access.getByRole('button', { name: 'It is posted.' }).click()
  await expect(access.getByText('comes off the list for good')).toBeVisible()
  await shot(page, WHERE, 'place-edit-private')
  await access.getByRole('button', { name: 'Walkable' }).click()
  await access.getByRole('button', { name: 'A sign says so.' }).click()
  await shot(page, WHERE, 'place-edit-access')
  await access.getByRole('button', { name: 'Save' }).click()
  await expect(access).toBeHidden()

  await page.getByRole('button', { name: 'Add a parking spot' }).click()
  const spot = page.getByRole('dialog', { name: 'Where do you park?' })
  await drop(page, 'Map to put the parking spot on', { x: 90, y: 230 })
  await spot.getByRole('radio', { name: 'Street' }).click()
  await shot(page, WHERE, 'place-edit-parking')
  await spot.getByRole('button', { name: 'Add it' }).click()
  await expect(spot).toBeHidden()

  await page.getByRole('button', { name: 'I parked here, it works' }).click()
  await expect.poll(() => sent.length).toBe(3)
  expect(sent).toMatchObject([{ access: { value: 'walkable', note: 'A sign says so.' } }, { kind: 'street' }, { state: 'works' }])

  // Only what was changed is sent, so words no one touched can't stand in the way of a new kind.
  await page.getByRole('button', { name: 'Change the name and kinds' }).click()
  const words = page.getByRole('dialog', { name: 'What is it?' })
  await expect(words.getByRole('button', { name: 'Ruins' })).toHaveAttribute('aria-pressed', 'true')
  await expect(words.getByRole('button', { name: 'Save' })).toBeDisabled()
  await words.getByRole('button', { name: 'Quirky' }).click()
  await shot(page, WHERE, 'place-edit-words')
  await words.getByRole('button', { name: 'Save' }).click()
  await expect(words).toBeHidden()
  expect(sent[3]).toEqual({ tags: [...place.tags.map((tag) => tag.slug), 'quirky'] })
})

test('"Check it now" shows the state and what is lacking, from the answer', async ({ page }) => {
  const place = await placeCalled(page, 'Demo Island Foundry')
  const result = (changes: Partial<CheckResult>): CheckResult => ({ place_id: place.id, state: 'candidate', retired_reason: null, lacks: [], checked: true, ...changes })
  await page.goto(`/places/${place.id}`)
  const check = page.getByRole('button', { name: 'Check it now' })

  await answer(page, 'POST', `/check/places/${place.id}`, result({ lacks: ['parking', 'walk-m'] }))
  await check.click()
  const lacking = page.getByRole('dialog', { name: 'Still lacking' })
  await expect(lacking.getByRole('listitem')).toHaveText(['Parking that counts', 'How much path it has'])
  await shot(page, WHERE, 'place-check')
  await lacking.getByRole('button', { name: 'OK' }).click()

  await answer(page, 'POST', `/check/places/${place.id}`, result({ state: 'checked' }))
  await check.click()
  await expect(page.getByRole('dialog', { name: 'It is checked' }).getByText('Nothing is lacking.')).toBeVisible()
  await page.getByRole('button', { name: 'OK' }).click()

  await answer(page, 'POST', `/check/places/${place.id}`, result({ checked: false, lacks: ['parking'] }))
  await check.click()
  await expect(page.getByRole('dialog', { name: 'It could not be checked' })).toContainText('Nothing was changed.')
})

test('two places close by are offered as one, and a merge asks first', async ({ page }) => {
  await page.goto('/places')
  await page.getByRole('button', { name: /^Possible duplicates/ }).click()
  const list = page.getByRole('list', { name: 'Places', exact: true })
  await expect(list.getByRole('link')).toHaveCount(2)
  await list.getByRole('link', { name: /Sample Lime Bank/ }).click()
  await page.getByRole('button', { name: 'Same place' }).click()
  const merge = page.getByRole('dialog', { name: 'The same as Demo Kiln Row?' })
  await expect(merge.getByText(/can't be taken apart again/)).toBeVisible()
  await shot(page, WHERE, 'place-merge')
  await merge.getByRole('button', { name: 'Choose another' }).click()
  await page.getByRole('textbox', { name: 'Find a place' }).fill('quarry')
  await page.getByRole('button', { name: /Testbury Quarry Pond/ }).click()
  await expect(page.getByRole('dialog', { name: 'The same as Testbury Quarry Pond?' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: /^Take it off the list/ }).click()
  await page.getByRole('radio', { name: /It is private/ }).click()
  await expect(page.getByText('No pull and no walk card brings it back.')).toBeVisible()
  await shot(page, WHERE, 'place-retire')
})
