// The taste page on the invented walks. It leaves no correction behind, so the next test finds
// taste as the cards have it.
import type { Page } from '@playwright/test'
import { TastePage } from '../../../shared/contracts/taste.ts'
import { answer, expect, shot, test } from '../../../../tests/browser/harness.ts'

const read = async (page: Page) => TastePage.parse(await (await page.request.get('/api/v1/taste')).json())
const verdictOf = async (page: Page, key: string) => (await read(page)).signals.find((signal) => signal.key === key)!.verdict

test('the page shows what was learned, with the walks behind it, and takes a correction', async ({ page }) => {
  await page.goto('/taste')
  await expect(page.getByRole('heading', { name: 'Taste', exact: true })).toBeVisible()
  await expect(page.getByText(/^Your picks lean to /)).toBeVisible()
  await expect(page.getByText('A change here counts from your next ask.')).toBeVisible()
  const railBed = (await read(page)).signals.find((signal) => signal.key === 'tag:rail-bed')!
  const row = page.getByRole('button', { name: /^Rail bed/ })
  await expect(row).toContainText(`${railBed.walks} walks, ${railBed.loved} lovedLikes`)
  await shot(page, 'features/taste', 'taste', { fullPage: true })

  await row.click()
  await page.getByRole('radio', { name: 'Less' }).click()
  await expect(row).toContainText('You set thisLess')
  await expect.poll(() => verdictOf(page, 'tag:rail-bed')).toBe('less')
  await page.getByRole('radio', { name: 'Ignore' }).click()
  await expect(row).toContainText('You set thisIgnored')
  await expect.poll(() => verdictOf(page, 'tag:rail-bed')).toBe('neutral')
  await expect(page.getByText(`Learned: likes, from ${railBed.walks} walks: ${railBed.loved} loved`)).toBeVisible()
  await shot(page, 'features/taste', 'taste-corrected')
  await page.getByRole('button', { name: 'Back to what was learned' }).click()
  await expect(row).toContainText(`${railBed.walks} walks`)
  await expect.poll(() => verdictOf(page, 'tag:rail-bed')).toBeNull()
})

test('a kind of place with no walks yet can be corrected too', async ({ page }) => {
  const silent = (await read(page)).signals.find((signal) => signal.group === 'tag' && signal.walks === 0)!
  await page.goto('/taste')
  const kinds = page.getByRole('region', { name: 'Kinds of place' })
  await kinds.getByRole('button', { name: /with no view yet$/ }).click()
  const row = kinds.getByRole('button', { name: new RegExp(`^${silent.label!}`) })
  await expect(row).toContainText('No view yet')
  await row.click()
  await page.getByRole('radio', { name: 'More' }).click()
  await expect(row).toContainText('You set thisMore')
  await expect(page.getByText(new RegExp(`^Your picks lean to .*${silent.label!.toLowerCase()}`))).toBeVisible()
  await expect.poll(() => verdictOf(page, silent.key)).toBe('more')
  expect((await page.request.delete(`/api/v1/taste/corrections/${silent.key}`)).ok()).toBe(true)
})

test('with no cards the page says how it fills in', async ({ page }) => {
  const { signals } = await read(page)
  await answer(page, 'GET', '/taste', { cards: 0, signals: signals.map((signal) => ({ ...signal, value: 0, lean: 'none', walks: 0, loved: 0, verdict: null })) })
  await page.goto('/taste')
  await expect(page.getByText('Log a few walks and this page fills in.')).toBeVisible()
  await shot(page, 'features/taste', 'taste-empty')
  await page.getByRole('button', { name: 'Say what you like now' }).click()
  await expect(page.getByRole('region', { name: 'Kinds of place' })).toBeVisible()
  await expect(page.getByText('No lean yet')).toBeVisible()
})

test('no card’s note is on the page, with every row that has walks behind it opened', async ({ page }) => {
  const read = async (path: string) => (await page.request.get(`/api/v1${path}`)).json()
  const { walks } = (await read('/walks')) as { walks: { id: string }[] }
  const cards = await Promise.all(walks.map(async ({ id }) => ((await read(`/walks/${id}`)) as { card: { note: string | null } | null }).card))
  const notes = cards.flatMap((card) => card?.note ?? [])
  expect(notes.length).toBeGreaterThan(1)

  await page.goto('/taste')
  const rows = page.getByRole('main').locator('button[aria-expanded]')
  await expect(rows.first()).toBeVisible()
  for (const row of await rows.all()) {
    await row.click()
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    const shown = await page.content()
    for (const note of notes) expect(shown).not.toContain(note)
  }
})
