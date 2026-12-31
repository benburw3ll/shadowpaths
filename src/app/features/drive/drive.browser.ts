// Drive times on the Settings screen, worked out against the invented places.
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

test('Settings counts the drives from Home and works out the rest', async ({ page }) => {
  // The database is shared with the other tests, so what is known at the start is set here.
  await answer(page, 'GET', '/drive/status', { routed: 0, estimated: 6, todo: 20, service: true })
  await page.goto('/settings')
  const section = page.getByRole('region', { name: 'Drive times' })
  await expect(section.getByText('Still to do')).toBeVisible()
  await expect(section.getByText('© openrouteservice by HeiGIT')).toBeVisible()
  await section.scrollIntoViewIfNeeded()
  await shot(page, 'features/drive', 'drive-times', { fullPage: true })

  await page.unrouteAll()
  await section.getByRole('button', { name: 'Work them out' }).click()
  await expect(section.getByText('Every drive is worked out.')).toBeVisible()
  const counts = section.locator('dd')
  await expect(counts.nth(1)).toHaveText('0')
  await expect(counts.nth(2)).toHaveText('0')
  expect(Number(await counts.nth(0).textContent())).toBeGreaterThan(10)
})

test('a service that is down is said once, and the rest become estimates', async ({ page }) => {
  await answer(page, 'GET', '/drive/status', { routed: 0, estimated: 0, todo: 900, service: true })
  const sent: unknown[] = []
  await page.route('**/api/v1/drive/batch', (route) => {
    sent.push(route.request().postDataJSON().estimate_only)
    return route.fulfill({ json: { done: 300, left: 900 - 300 * sent.length, service: 'down' } })
  })
  await page.goto('/settings')
  const section = page.getByRole('region', { name: 'Drive times' })
  await section.getByRole('button', { name: 'Work them out' }).click()
  await expect(section.getByText('The drive-time service is not answering.')).toBeVisible()
  expect(sent, 'only the first batch may call the service').toEqual([false, true, true])
})
