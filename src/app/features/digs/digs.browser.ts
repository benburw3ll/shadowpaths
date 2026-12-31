// The button, the wait and the result, at phone and desktop width. The answers are the test's own,
// so no place is written to the database the other screens' tests share.
import type { Page } from '@playwright/test'
import type { Dig, DigBudget } from '../../../shared/contracts/digs.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

const ID = '01930000-0009-7000-8000-000000000001'
const ASK_ID = '01930000-0009-7000-8000-000000000002'
const placeId = (n: number) => `01930000-0009-7000-8000-00000000010${n}`

const BUDGET: DigBudget = {
  month: '2026-12',
  cap_micro_usd: 20_000_000,
  spent_micro_usd: 5_800_000,
  left_micro_usd: 14_200_000,
  reserve_micro_usd: 5_000_000,
  average_micro_usd: 930_000,
  about_digs: 15,
  mode: 'direct',
  refusal: null,
  running_id: null,
  last_id: null,
}

const WAITING: Dig = { id: ID, ask_id: ASK_ID, status: 'running', failure: null, created_at: '2026-12-31T12:00:00.000Z', finished_at: null, cost_micro_usd: 5_000_000, checked: [], candidates: [], known: 0, dropped: [], fits: false }

const DONE: Dig = {
  ...WAITING,
  status: 'done',
  finished_at: '2026-12-31T12:04:00.000Z',
  cost_micro_usd: 920_000,
  checked: [
    { place_id: placeId(1), name: 'Placeholder Pump House', what_is_there: 'A brick pump house with its wheel still in place, on a dirt track by a dry canal.', tag: 'ruins', parking: 'pull-off', access: 'walkable', dogs: 'allowed', lacks: [] },
    { place_id: placeId(2), name: 'Sample Brine Tanks', what_is_there: 'Six open tanks in a row, the last one full of reeds.', tag: 'industrial', parking: 'lot', access: 'walkable', dogs: 'unknown', lacks: [] },
  ],
  candidates: [{ place_id: placeId(3), name: 'Imaginary Glass Works', what_is_there: 'Two furnace bases and a slope of green glass slag.', tag: 'industrial', parking: null, access: 'unknown', dogs: 'unknown', lacks: ['parking', 'access'] }],
  known: 1,
  dropped: [
    { reason: 'no-evidence', count: 2 },
    { reason: 'out-of-range', count: 1 },
  ],
  fits: true,
}

const shows = (page: Page, dig: Dig | null, path = ID) => answer(page, 'GET', `/digs/${path}`, { dig })

test('the button asks once, and the dig is waited for and then shown', async ({ page }) => {
  await answer(page, 'GET', '/digs/budget', BUDGET)
  await answer(page, 'POST', '/digs', { id: ID, refusal: null }, 201)
  await shows(page, WAITING)
  await page.goto('/gallery/dig')
  await expect(page.getByText('$14.20 left this month, about 15 digs')).toBeVisible()
  await expect(page.getByRole('link', { name: 'The last dig' }), 'no dig has ended yet').toHaveCount(0)

  let presses = 0
  page.on('request', (request) => (presses += Number(request.method() === 'POST')))
  await page.getByRole('button', { name: 'Dig for something new' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('Never Home, and never your places.')).toBeVisible()
  await expect(sheet.getByText('About $0.93, of the $14.20 left this month.')).toBeVisible()
  await shot(page, 'features/digs', 'dig-sheet')
  expect(presses, 'nothing starts before the press').toBe(0)

  await sheet.getByRole('button', { name: 'Start the dig' }).click()
  await expect(page.getByRole('heading', { name: 'Digging' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/digs/${ID}$`))
  await expect(page.getByRole('listitem').filter({ hasText: 'Looking through the web' })).toHaveAttribute('aria-current', 'step')
  await shot(page, 'features/digs', 'dig-wait')
  expect(presses).toBe(1)

  // The screen asks again by itself, and shows the end when there is one.
  await shows(page, DONE)
  await expect(page.getByRole('heading', { name: '2 new places' })).toBeVisible({ timeout: 8000 })
  await expect(page.getByRole('article', { name: 'Placeholder Pump House' }).getByRole('link', { name: 'See the place' })).toHaveAttribute('href', `/places/${placeId(1)}`)
  await expect(page.getByRole('link', { name: /Imaginary Glass Works/ })).toContainText('No parking found')
  await expect(page.getByRole('link', { name: 'Ask again' })).toHaveAttribute('href', `/?ask=${ASK_ID}`)
  await shot(page, 'features/digs', 'dig-result', { fullPage: true })
})

test('the button is off, and says why', async ({ page }) => {
  await answer(page, 'GET', '/digs/budget', { ...BUDGET, refusal: 'cap', left_micro_usd: 0, about_digs: 0 })
  await page.goto('/gallery/dig')
  await expect(page.getByRole('button', { name: 'Dig for something new' })).toBeDisabled()
  await expect(page.getByText("This month's dig money is used up.")).toBeVisible()

  await answer(page, 'GET', '/digs/budget', { ...BUDGET, refusal: 'busy', running_id: ID, last_id: ASK_ID })
  await page.reload()
  await expect(page.getByRole('link', { name: 'See how it is going' })).toHaveAttribute('href', `/digs/${ID}`)
  await expect(page.getByRole('link', { name: 'The last dig' })).toHaveCount(0)
  await shot(page, 'features/digs', 'dig-button-off')
})

test('the last dig is one press from the button once it has ended', async ({ page }) => {
  await answer(page, 'GET', '/digs/budget', { ...BUDGET, last_id: ID })
  await shows(page, DONE, 'latest')
  await page.goto('/gallery/dig')
  const last = page.getByRole('link', { name: 'The last dig' })
  await expect(last).toBeVisible()
  await shot(page, 'features/digs', 'dig-button')
  await last.click()
  await expect(page.getByRole('heading', { name: '2 new places' })).toBeVisible()
})

test('a dig that failed says why, and what it cost', async ({ page }) => {
  await shows(page, { ...WAITING, status: 'failed', failure: 'timeout' })
  await page.goto(`/digs/${ID}`)
  await expect(page.getByText('It ran out of time. $5.00 is counted against this month.')).toBeVisible()
  await shot(page, 'features/digs', 'dig-failed')
})

test('Settings shows the budget to read only, and the way to the last dig', async ({ page }) => {
  await answer(page, 'GET', '/digs/budget', BUDGET)
  await page.goto('/settings')
  const section = page.getByRole('region', { name: 'Dig budget' })
  await expect(section.getByText('$14.20')).toBeVisible()
  await expect(section.getByRole('button')).toHaveCount(0)
  await section.scrollIntoViewIfNeeded()
  await shot(page, 'features/digs', 'dig-budget')
  // This one is the real answer: no dig has run on the sample database.
  await page.getByRole('link', { name: /The last dig/ }).click()
  await expect(page.getByRole('heading', { name: 'No dig yet' })).toBeVisible()
})

test('the wait can be left and opened again while the dig goes on', async ({ page }) => {
  await answer(page, 'GET', '/digs/budget', { ...BUDGET, refusal: 'busy', running_id: ID })
  await shows(page, WAITING)
  await page.goto(`/digs/${ID}`)
  const step = (words: string) => page.getByRole('listitem').filter({ hasText: words })
  await expect(page.getByRole('heading', { name: 'Digging' })).toBeVisible()
  await expect(step('Looking through the web')).toHaveAttribute('aria-current', 'step')

  // Off to another tab and back again, with the app still open.
  await page.getByRole('link', { name: 'Places', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Places', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Digging' })).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Digging' })).toBeVisible()

  // The app opened anew, by way of the button. The dig has gone on without the screen.
  await shows(page, { ...WAITING, status: 'checking' })
  await page.goto('/gallery/dig')
  await page.getByRole('link', { name: 'See how it is going' }).click()
  await expect(page).toHaveURL(new RegExp(`/digs/${ID}$`))
  await expect(page.getByRole('heading', { name: 'Digging' })).toBeVisible()
  await expect(step('Checking each find on the map')).toHaveAttribute('aria-current', 'step')
})
