import { expect, shot, test } from '../../../../tests/browser/harness.ts'

test('the sources page credits each source and shows the last pulls', async ({ page }) => {
  await page.goto('/sources')
  await expect(page.getByRole('link', { name: /© OpenStreetMap contributors/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  await expect(page.getByText('National Register of Historic Places, National Park Service')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Last pulls' }).getByRole('listitem')).toHaveCount(2)
  await shot(page, 'features/sources', 'sources', { fullPage: true })
})

test('a state is turned on from a list, and off again', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Choose states' }).click()
  const sheet = page.getByRole('dialog', { name: 'Which states?' })
  await shot(page, 'features/sources', 'states-choose')
  await sheet.getByRole('textbox', { name: 'Find a state' }).fill('ohi')
  await sheet.getByRole('button', { name: 'Ohio' }).click()
  await expect(sheet.getByRole('button', { name: 'Ohio' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Remove Ohio' }).scrollIntoViewIfNeeded()
  await shot(page, 'features/sources', 'states-section')
  await page.getByRole('button', { name: 'Remove Ohio' }).click()
  await expect(page.getByText('No state is on yet.')).toBeVisible()
})
