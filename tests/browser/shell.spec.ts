// The shell as the owner meets it: the five tabs, and every part on one page.
import { expect, shot, test } from './harness.ts'

test('the five tabs are a bar under the thumb on a phone and a rail at the side on a desktop', async ({ page }, info) => {
  await page.goto('/taste')
  const nav = page.getByRole('navigation')
  await expect(nav.getByRole('link')).toHaveText(['Ask', 'Log', 'Places', 'Taste', 'Settings'])
  const box = (await nav.boundingBox())!
  const view = page.viewportSize()!
  if (info.project.name === 'phone') {
    expect(box.width).toBeGreaterThan(view.width * 0.9)
    expect(box.y).toBeGreaterThan(view.height * 0.8)
  } else {
    expect(box.x + box.width).toBeLessThan(view.width * 0.25)
    expect(box.height).toBeGreaterThan(view.height * 0.8)
  }
  for (const link of await nav.getByRole('link').all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await nav.getByRole('link', { name: 'Places' }).click()
  await expect(page).toHaveURL(/\/places$/)
  await expect(nav.getByRole('link', { name: 'Places' })).toHaveAttribute('aria-current', 'page')
  await shot(page, 'shell', 'shell')
})

test('it is dark on a device set to light too', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/taste')
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark')
})

test('the gallery shows every part, and nothing runs off the side', async ({ page }) => {
  await page.goto('/gallery')
  await expect(page.getByRole('heading', { name: 'Every part' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await shot(page, 'ui', 'gallery', { fullPage: true })
  await shot(page, 'ui', 'gallery-top')
})

test('the dial is set by its buttons, its keys, its chips and a drag', async ({ page }) => {
  await page.goto('/gallery')
  const dial = page.getByRole('slider', { name: 'How far to drive' })
  await expect(dial).toHaveAttribute('aria-valuenow', '40')
  await page.getByRole('button', { name: 'More how far to drive' }).click()
  await expect(dial).toHaveAttribute('aria-valuenow', '45')
  await dial.press('ArrowLeft')
  await expect(dial).toHaveAttribute('aria-valuenow', '40')
  await page.getByRole('button', { name: '90', exact: true }).click()
  await expect(dial).toHaveAttribute('aria-valuenow', '90')
  await page.waitForTimeout(700)
  const box = (await dial.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + 20)
  await page.mouse.down()
  // Six marks to the right is thirty minutes less.
  await page.mouse.move(box.x + box.width / 2 + 108, box.y + 20, { steps: 8 })
  await page.mouse.up()
  await expect(dial).toHaveAttribute('aria-valuenow', '60')
})
