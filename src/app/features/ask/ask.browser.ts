// The ask as the owner makes it: with a thumb and nothing typed, its cards, and the same picks
// again with no signal.
import type { APIRequestContext, Locator } from '@playwright/test'
import type { AskAnswer, AskFormAnswer, ShownPlace, StoredAsk } from '../../../shared/contracts/ask.ts'
import { answer, builtUrl, expect, shot, test } from '../../../../tests/browser/harness.ts'
import { uiCopy } from '../../ui/copy.ts'

const where = 'features/ask'
const get = async <T>(request: APIRequestContext, path: string): Promise<T> => (await request.get(`/api/v1${path}`)).json()

/** A real answer of the app's own, on the invented places, for a test that changes a part of it. */
async function askForReal(request: APIRequestContext): Promise<{ form: AskFormAnswer; picked: AskAnswer }> {
  const { home } = await get<{ home: { id: string } }>(request, '/start/points')
  for (let left = 1; left > 0; ) {
    const batch = await (await request.post('/api/v1/drive/batch', { data: { start_point_id: home.id } })).json()
    left = batch.done === 0 ? 0 : batch.left
  }
  const ask = { version: 1, start_point_id: home.id, drive_min: 40, walk_min: 45, tags: [], isolated: false }
  const picked = await (await request.post('/api/v1/ask', { data: { id: `0193${crypto.randomUUID().slice(4, 14)}7000-8000-000000000001`, ask } })).json()
  return { form: await get(request, '/ask/form'), picked }
}

/** One drive is an estimate and has a way in; another has neither a way in nor a dog rule. */
function withGaps(picked: AskAnswer): AskAnswer {
  const [first, second, ...rest] = picked.picks as [ShownPlace, ShownPlace, ...ShownPlace[]]
  return {
    ...picked,
    picks: [
      { ...first, drive_method: 'estimate', spot: { ...first.spot, entrance_lat: first.spot.lat + 0.001, entrance_lon: first.spot.lon, entrance_note: 'Through the gap in the hedge.' } },
      { ...second, dogs: 'unknown', dogs_note: null, spot: { ...second.spot, entrance_lat: null, entrance_lon: null, entrance_note: null } },
      ...rest,
    ],
  }
}

test('an ask is made with the dials, the chips and the toggle, and a preset fills it in again', async ({ page, request }) => {
  // The form opens with the last ask, whoever made it, so there is one to start from.
  await askForReal(request)
  await page.goto('/')
  const drive = page.getByRole('slider', { name: 'How far to drive' })
  const walk = page.getByRole('slider', { name: 'How long to walk' })
  await expect(drive).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveCount(0)

  await page.getByRole('group', { name: 'How far to drive' }).getByRole('button', { name: '40' }).click()
  await page.getByRole('button', { name: 'More how far to drive' }).click()
  await expect(page.getByText('About 45 minutes: 35 to 55')).toBeVisible()
  await page.getByRole('group', { name: 'How long to walk' }).getByRole('button', { name: '60' }).click()
  const industrial = page.getByRole('button', { name: 'Industrial', exact: true })
  await industrial.click()
  await page.getByRole('switch', { name: 'Isolated' }).click()

  await page.getByRole('button', { name: 'Save as preset' }).click()
  await expect(page.getByRole('textbox', { name: 'What to call it' })).toHaveValue('45 min, industrial')
  await shot(page, where, 'save-preset')
  await page.getByRole('button', { name: 'Save it' }).click()
  const preset = page.getByRole('group', { name: 'Presets' }).getByRole('button', { name: '45 min, industrial' })
  await expect(preset).toHaveAttribute('aria-pressed', 'true')

  // Set it all differently, then one tap.
  await page.getByRole('group', { name: 'How far to drive' }).getByRole('button', { name: '20' }).click()
  await page.getByRole('group', { name: 'How long to walk' }).getByRole('button', { name: '20' }).click()
  await industrial.click()
  await expect(preset).toHaveAttribute('aria-pressed', 'false')
  await preset.click()
  await expect(drive).toHaveAttribute('aria-valuenow', '45')
  await expect(walk).toHaveAttribute('aria-valuenow', '60')
  await expect(industrial).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await shot(page, where, 'ask', { fullPage: true })

  await page.getByRole('button', { name: 'Find a walk' }).click()
  await expect(page.getByRole('heading', { name: 'Your picks' })).toBeVisible()
  await expect(page.getByRole('article').first()).toBeVisible()

  // The form opens with the last ask. The preset is renamed, then taken away.
  await page.goto('/')
  await expect(drive).toHaveAttribute('aria-valuenow', '45')
  await expect(page.getByRole('link', { name: /Last picks/ })).toBeVisible()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('textbox', { name: 'What to call it' }).fill('Old works')
  await shot(page, where, 'edit-presets')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Old works' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Remove Old works' }).click()
  await expect(page.getByRole('group', { name: 'Presets' })).toHaveCount(0)
})

test('a card says what is known, what is not, and where the car goes', async ({ page, request }) => {
  const { picked } = await askForReal(request)
  const shown = withGaps(picked)
  await answer(page, 'POST', '/ask', shown)
  await page.goto('/')
  await page.getByRole('button', { name: 'Find a walk' }).click()

  const card = (place: ShownPlace) => page.getByRole('article', { name: place.name })
  const [first, second] = shown.picks as [ShownPlace, ShownPlace]
  await expect(card(first).getByText(`about ${first.drive_min} min`)).toBeVisible()
  for (const place of [...shown.picks, ...shown.wildcards]) await expect(card(place).getByRole('definition').getByText(uiCopy.parkingKinds[place.spot.kind], { exact: true })).toBeVisible()
  await expect(card(first).getByText('Through the gap in the hedge.')).toBeVisible()
  await expect(card(second).getByText('Not known', { exact: true })).toBeVisible()
  await expect(card(second).getByText('Way in')).toHaveCount(0)
  await expect(card(second).getByText(`${second.spot.lat.toFixed(5)}, ${second.spot.lon.toFixed(5)}`)).toBeVisible()
  await expect(card(second).getByRole('button', { name: 'Copy' })).toBeVisible()
  await expect(card(shown.wildcards[0]!).getByText('Wildcard', { exact: true })).toBeVisible()
  await expect(card(shown.already_been[0]!).getByText("You've already been")).toBeVisible()
  await expect(card(shown.extras[0]!).getByText('Look from the road')).toBeVisible()
  const link = await card(first).getByRole('link', { name: 'Navigate to parking' }).getAttribute('href')
  expect(link).toBe(`https://www.google.com/maps/dir/?api=1&destination=${first.spot.lat.toFixed(5)}%2C${first.spot.lon.toFixed(5)}&travelmode=driving`)
  await expect(card(first).getByRole('link', { name: 'I walked this' })).toHaveAttribute('href', `/walks/new?place=${first.place_id}&spot=${first.spot.id}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await shot(page, where, 'picks', { fullPage: true })

  await card(shown.already_been[0]!).getByRole('button', { name: new RegExp(shown.already_been[0]!.name) }).click()
  await expect(card(shown.already_been[0]!).getByRole('link', { name: 'Navigate to parking' })).toBeVisible()
})

test('with no signal the last picks and the chosen place still open, and a new ask replaces only the picks', async ({ page, context, request, problems }) => {
  const { form, picked } = await askForReal(request)
  const [first, second, ...rest] = picked.picks as [ShownPlace, ShownPlace, ...ShownPlace[]]
  await answer(page, 'GET', '/ask/form', form)
  await answer(page, 'GET', '/drive/status', { routed: 26, estimated: 0, todo: 0, service: true })
  await answer(page, 'GET', '/start/map-style', { style_url: null, credit: [], opens_on: [-40, 30, -39, 31] })
  await answer(page, 'POST', '/ask', picked)
  await answer(page, 'PUT', `/ask/${picked.id}/chosen`, { place_id: first.place_id })
  await page.goto(builtUrl())
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.getByRole('button', { name: 'Find a walk' }).click()
  await page.getByRole('article', { name: first.name }).getByRole('button', { name: 'Choose this one' }).click()
  await expect(page.getByText('Chosen. It opens here with no signal too.')).toBeVisible()

  // The next ask leaves the chosen place out of its picks.
  await answer(page, 'POST', '/ask', { ...picked, picks: [second, ...rest] })
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page.getByRole('link', { name: new RegExp(first.name) })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await shot(page, where, 'ask-kept')
  await page.getByRole('button', { name: 'Find a walk' }).click()
  await expect(page.getByRole('article', { name: second.name })).toBeVisible()
  await expect(page.getByRole('article', { name: first.name })).toHaveCount(0)

  // A signal too weak for an answer: nothing is said to have failed, and both are one tap away.
  await page.route('**/api/v1/**', () => undefined)
  await page.goto(builtUrl())
  await expect(page.getByRole('link', { name: /Last picks/ })).toBeVisible()
  await page.getByRole('link', { name: new RegExp(first.name) }).click()
  await expect(page.getByRole('article', { name: first.name })).toBeVisible()

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await context.setOffline(true)
  await page.goto(builtUrl())
  await expect(page.getByRole('heading', { name: 'Your last picks' })).toBeVisible()
  await expect(page.getByText(/^Saved /)).toBeVisible()
  await expect(page.getByRole('article', { name: first.name })).toHaveCount(0)
  await expect(page.getByRole('article', { name: second.name }).getByRole('link', { name: 'Navigate to parking' })).toHaveAttribute('href', new RegExp(second.spot.lat.toFixed(5)))
  // The note about the signal lies above the title, not over it.
  const box = async (locator: Locator) => (await locator.boundingBox())!
  const signal = await box(page.getByText('No signal', { exact: true }))
  expect((await box(page.getByRole('heading', { level: 1 }))).y).toBeGreaterThanOrEqual(signal.y + signal.height)
  await shot(page, where, 'no-signal')

  await page.getByRole('link', { name: new RegExp(first.name) }).click()
  await expect(page.getByRole('heading', { name: 'You chose' })).toBeVisible()
  await expect(page.getByRole('article', { name: first.name }).getByRole('link', { name: 'Navigate to parking' })).toHaveAttribute('href', new RegExp(first.spot.lat.toFixed(5)))
  await shot(page, where, 'chosen-no-signal', { fullPage: true })
  problems.length = 0
})

test('a kept place that may no longer be shown is taken off the device, and one walked since moves', async ({ page, request }) => {
  const { picked } = await askForReal(request)
  const [first, second, third] = picked.picks as [ShownPlace, ShownPlace, ShownPlace]
  const stored = await get<StoredAsk>(request, `/ask/${picked.id}`)
  // One spot no road reaches keeps its estimate for good: opening the tab must not ask for it again.
  await answer(page, 'GET', '/drive/status', { routed: 20, estimated: 1, todo: 0, service: true })
  let batches = 0
  page.on('request', (sent) => {
    if (sent.url().includes('/drive/batch')) batches++
  })
  await answer(page, 'POST', '/ask', picked)
  await page.goto('/')
  await page.getByRole('button', { name: 'Find a walk' }).click()
  await page.getByRole('article', { name: first.name }).getByRole('button', { name: 'Choose this one' }).click()
  await expect(page.getByText('Chosen. It opens here with no signal too.')).toBeVisible()

  // The first is rated never again, and the second is walked.
  const roles = new Map<string, StoredAsk['shown'][number]['role_now']>([[first.place_id, null], [second.place_id, 'already-been']])
  await answer(page, 'GET', `/ask/${picked.id}`, { ...stored, shown: stored.shown.map((row) => ({ ...row, role_now: roles.has(row.place_id) ? roles.get(row.place_id)! : row.role_now })) })
  await page.goto('/?picks')
  await expect(page.getByRole('article', { name: third.name })).toBeVisible()
  await expect(page.getByRole('article', { name: second.name }).getByText("You've already been")).toBeVisible()
  await expect(page.getByRole('article', { name: first.name })).toHaveCount(0)
  await expect(page.getByText(`${first.name} can no longer be picked`)).toBeVisible()

  // The device itself has let go of it: with no answer to check against, it is still gone.
  await page.route(`**/api/v1/ask/${picked.id}`, () => undefined)
  await page.goto('/?chosen')
  await expect(page.getByRole('heading', { name: 'No place is chosen now' })).toBeVisible()
  await page.goto('/?picks')
  await expect(page.getByRole('article', { name: third.name })).toBeVisible()
  await expect(page.getByRole('article', { name: first.name })).toHaveCount(0)
  expect(batches).toBe(0)
})

test('too few and none at all each have their own words, and a link asks a stored ask again', async ({ page, request }) => {
  const { picked } = await askForReal(request)
  const asks: unknown[] = []
  let picks = picked.picks.slice(0, 1)
  let wildcards = picked.wildcards
  await page.route('**/api/v1/ask', (route) => {
    asks.push(route.request().postDataJSON().ask)
    return route.fulfill({ json: { ...picked, picks, wildcards, already_been: [], extras: [], notes: { ...picked.notes, too_few: true } } })
  })
  await page.goto(`/?ask=${picked.id}`)
  await expect(page.getByText('Only 1 place fits between 30 and 50 minutes.')).toBeVisible()
  await expect(page).toHaveURL(/\/\?picks/)
  expect(asks).toEqual([picked.ask])

  // A wildcard is not counted as a place that fits.
  picks = []
  await page.goto(`/?ask=${picked.id}`)
  await expect(page.getByText('No place you have not walked fits this ask between 30 and 50 minutes.')).toBeVisible()
  await expect(page.getByRole('article', { name: wildcards[0]!.name })).toBeVisible()

  wildcards = []
  await page.goto(`/?ask=${picked.id}`)
  await expect(page.getByRole('heading', { name: 'Nothing new fits' })).toBeVisible()
  await shot(page, where, 'nothing-fits')
  await page.getByRole('link', { name: 'Change the ask' }).click()
  await page.getByRole('link', { name: 'From Home' }).click()
  await expect(page.getByRole('heading', { name: 'Where from?' })).toBeVisible()
  await shot(page, where, 'from', { fullPage: true })
})
