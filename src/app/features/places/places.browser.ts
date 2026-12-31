import type { Page } from '@playwright/test'
import { expect, shot, test } from '../../../../tests/browser/harness.ts'

const WHERE = 'features/places'

test('the list narrows by state, kind, source, walked and name', async ({ page }) => {
  await page.goto('/places')
  const list = page.getByRole('list', { name: 'Places', exact: true })
  await expect(list.getByRole('link').first()).toBeVisible()
  await shot(page, WHERE, 'place-list')

  await page.getByRole('button', { name: /^Kinds/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Which kinds?' })
  await sheet.getByRole('button', { name: /^Ruins/ }).click()
  await shot(page, WHERE, 'place-kinds')
  await sheet.getByRole('button', { name: 'Show them' }).click()
  await expect(list.getByRole('link', { name: /Example Mill Ruins/ })).toBeVisible()
  await expect(list.getByRole('link', { name: /Testbury Quarry Pond/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove Ruins' }).click()

  await expect(list.getByText('Retired')).toHaveCount(0)
  await page.getByRole('button', { name: /^Retired/ }).click()
  await expect(list.getByText('Retired').first()).toBeVisible()
  await page.getByRole('button', { name: /^Retired/ }).click()

  await page.getByRole('textbox', { name: 'Search places by name' }).fill('mill ruins')
  await expect(list.getByRole('link')).toHaveCount(1)
  // The list is the same after a look at one place, and what was typed is not in the address.
  await list.getByRole('link').click()
  await expect(page.getByRole('heading', { name: 'Example Mill Ruins' })).toBeVisible()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.getByRole('textbox', { name: 'Search places by name' })).toHaveValue('mill ruins')
  expect(new URL(page.url()).search).toBe('')
})

const open = async (page: Page, name: string, state?: RegExp) => {
  await page.goto('/places')
  if (state) await page.getByRole('button', { name: state }).click()
  await page.getByRole('textbox', { name: 'Search places by name' }).fill(name)
  await page.getByRole('list', { name: 'Places', exact: true }).getByRole('link', { name: new RegExp(name) }).first().click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

test('one place shows its parking, its facts and who says so', async ({ page }) => {
  await open(page, 'Example Mill Ruins')
  await expect(page.getByText('The one a pick shows').first()).toBeVisible()
  await expect(page.getByText('Does not count: nobody knows if you can walk from it')).toBeVisible()
  await expect(page.getByRole('region', { name: 'What is known' }).getByText(/checked Dec 1/).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Log a walk here' })).toHaveAttribute('href', /^\/walks\/new\?place=[0-9a-f-]+&spot=[0-9a-f-]+$/)
  await shot(page, WHERE, 'place-top')
  await shot(page, WHERE, 'place', { fullPage: true })
})

test('a place that can not be picked says why', async ({ page }) => {
  await open(page, 'Testbury Quarry', /^Retired/)
  await expect(page.getByRole('link', { name: 'Go to Testbury Quarry Pond' })).toBeVisible()
  await shot(page, WHERE, 'place-retired')
  await open(page, 'Mock Schoolhouse')
  await expect(page.getByText('Where it is')).toBeVisible()
  await shot(page, WHERE, 'place-lacks', { fullPage: true })
})

test('a place seen only from the road says to look from the road', async ({ page }) => {
  await open(page, 'Demo Smokestack')
  await expect(page.getByText(/^Look from the road\. You may not walk here/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'What is known' })).toContainText('Look from the road')
})

test('a parking spot the owner called bad is marked as not counting', async ({ page }) => {
  await open(page, 'Test Overlook Ruins')
  const spots = page.getByRole('region', { name: 'Parking', exact: true }).getByRole('listitem')
  await expect(spots).toHaveCount(1)
  await expect(spots).toContainText('Pull-off')
  await expect(spots).toContainText('Does not count: you said the parking was bad')
  await expect(page.getByText('The one a pick shows')).toHaveCount(0)
})

for (const [name, why] of [
  ['Demo Drive-In', 'Retired: it is not there any more.'],
  ['Sample Silo Farm', 'Retired: it is private, posted or fenced. It stays out for good.'],
] as const) {
  test(`a retired place says why: ${name}`, async ({ page }) => {
    await open(page, name, /^Retired/)
    await expect(page.getByText(why)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Log a walk here' })).toHaveCount(0)
  })
}
