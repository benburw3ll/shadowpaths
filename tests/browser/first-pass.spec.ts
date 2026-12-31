// The whole first pass, end to end: from an empty database to a walk picked, walked, logged and
// learned from, and a dig whose find is picked only because the check passed it. Every feature's own
// tests stop at its edge; this one goes through all of them on one database, with only the outside
// services faked.
import type { APIRequestContext, Page } from '@playwright/test'
import { placeId } from '../../fixtures/sample-county/index.ts'
import { AskAnswer, type ShownPlace, StoredAsk } from '../../src/shared/contracts/ask.ts'
import { DigAnswer } from '../../src/shared/contracts/digs.ts'
import { DriveStatusAnswer } from '../../src/shared/contracts/drive.ts'
import { WalkView } from '../../src/shared/contracts/walks.ts'
import { type DevServer, startDevServer } from './servers.ts'
import { expect, shot, test } from './harness.ts'

const pictures = 'first-pass'
const look = (page: Page, name: string, options: { fullPage?: boolean } = {}) => shot(page, pictures, name, { ...options, keep: false })

/** The app, as the owner's thumb and as its own API see it. */
class App {
  readonly page: Page
  readonly url: string
  constructor(page: Page, url: string) {
    this.page = page
    this.url = url
  }

  get request(): APIRequestContext {
    return this.page.request
  }
  open = (path: string) => this.page.goto(this.url + path)
  tab = (name: string) => this.page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
  card = (name: string) => this.page.getByRole('article', { name, exact: true })
  json = async (path: string): Promise<unknown> => (await this.request.get(`${this.url}/api/v1${path}`)).json()

  /** Waits until every parking spot has a drive from Home, which the Ask tab does by itself. */
  async drivesDone(): Promise<void> {
    const { home } = (await this.json('/start/points')) as { home: { id: string } }
    await expect.poll(async () => DriveStatusAnswer.parse(await this.json(`/drive/status?start=${home.id}`)).todo, { timeout: 30_000 }).toBe(0)
    await expect(this.page.getByRole('progressbar')).toHaveCount(0)
  }

  /** Does what makes the app ask, and hands back the answer that is on the screen. */
  async answerTo(press: () => Promise<unknown>): Promise<AskAnswer> {
    const answered = this.page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/ask' && response.request().method() === 'POST')
    await press()
    const answer = AskAnswer.parse(await (await answered).json())
    await expect(this.page.getByRole('heading', { name: 'Your picks' })).toBeVisible()
    return answer
  }

  /** The Ask tab, then the button: the form opens with the last ask. */
  async askAgain(): Promise<AskAnswer> {
    await this.open('/')
    await this.drivesDone()
    return this.answerTo(() => this.page.getByRole('button', { name: 'Find a walk' }).click())
  }

  async dismiss(): Promise<void> {
    const close = this.page.getByRole('button', { name: 'Dismiss' })
    if (await close.isVisible()) await close.click()
  }
}

const names = (places: readonly ShownPlace[]) => places.map((place) => place.name)
const shown = ({ picks, wildcards, already_been, extras }: AskAnswer) => names([...picks, ...wildcards, ...already_been, ...extras])
const walkOf = (page: Page) => /\/walks\/([0-9a-f-]{36})/.exec(page.url())![1]!

test('the whole first pass, from an empty database to a dig', async ({ page }) => {
  test.setTimeout(240_000)
  page.setDefaultTimeout(15_000)
  const server: DevServer = await startDevServer('fresh', 'first-pass')
  try {
    await pass(new App(page, server.url), server)
    // The page keeps asking while it is open, and a stopped server is no problem of the app's.
    await page.goto('about:blank')
  } finally {
    server.stop()
  }
})

async function pass(app: App, server: DevServer): Promise<void> {
  const { page } = app
  let first!: AskAnswer
  let loved!: ShownPlace
  let badParking!: ShownPlace
  let never!: ShownPlace

  await test.step('Home is set in Sampletown', async () => {
    await app.open('/')
    await page.getByRole('textbox', { name: 'Address' }).fill('1 Example Street')
    await page.getByRole('button', { name: 'Look up' }).click()
    await page.getByRole('button', { name: /Sampletown/ }).click()
    await page.getByRole('button', { name: 'Set Home here' }).click()
    await expect(page.getByText('Home is set')).toBeVisible()
  })

  await test.step('the places come in, and every tab has a screen of its own', async () => {
    server.cli('dev-seed')
    // What the owner does once on their own machine, so that a dig may start. The client is the fake.
    server.cli('ai-set', 'ai.provider_limit_usd', '20')
    expect((await app.request.put(`${server.url}/api/v1/settings/sources.states`, { data: { value: ['zz'] } })).ok()).toBe(true)
    for (const [path, title] of Object.entries({ '/walks': 'Log', '/places': 'Places', '/taste': 'Taste', '/settings': 'Settings' })) {
      await app.open(path)
      await expect(page.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible()
      await expect(page.getByText(/not built/i)).toHaveCount(0)
    }
  })

  await test.step('the drives are worked out, and an ask answers with three picks, a wildcard and what stands beside them', async () => {
    first = await app.askAgain()
    expect(first.picks).toHaveLength(3)
    expect(first.wildcards).toHaveLength(1)
    expect(names(first.already_been)).toContain('Demo Dam Walk')
    expect(names(first.extras)).toEqual(['Demo Smokestack'])
    for (const place of [...first.picks, ...first.wildcards]) await expect(app.card(place.name).getByText('Navigate to parking')).toBeVisible()
    await expect(app.card(first.wildcards[0]!.name).getByText('Wildcard', { exact: true })).toBeVisible()
    await expect(app.card('Demo Dam Walk').getByText("You've already been")).toBeVisible()
    await expect(app.card('Demo Smokestack').getByText('Look from the road')).toBeVisible()
    await look(page, 'ask-picks', { fullPage: true })
  })

  await test.step('one is chosen, and its page opens', async () => {
    loved = first.picks[0]!
    await app.card(loved.name).getByRole('button', { name: 'Choose this one' }).click()
    await expect(page.getByText('Chosen. It opens here with no signal too.')).toBeVisible()
    await app.dismiss()
    await app.card(loved.name).getByRole('link', { name: loved.name }).click()
    await expect(page.getByRole('heading', { name: loved.name, level: 1 })).toBeVisible()
    await look(page, 'place', { fullPage: true })
  })

  await test.step('the walk there is logged with one tap, from the spot that was chosen', async () => {
    await app.tab('Log')
    await page.getByRole('link', { name: 'Log a walk' }).click()
    await expect(page.getByRole('heading', { name: loved.name })).toBeVisible()
    await look(page, 'log-a-walk')
    await page.getByRole('button', { name: 'Loved it' }).click()
    await expect(page.getByText('Walk saved')).toBeVisible()
    const walk = WalkView.parse(await app.json(`/walks/${walkOf(page)}`))
    expect(walk).toMatchObject({ place: { id: loved.place_id }, parking_spot: { id: loved.spot.id }, card: { rating: 'loved' } })
    await page.getByRole('radiogroup', { name: 'Would you come back?' }).getByRole('radio', { name: 'Yes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await look(page, 'walk-card', { fullPage: true })
    await page.getByRole('link', { name: 'Done' }).click()
    await expect(page.getByRole('link', { name: 'Edit the card' })).toBeVisible()
    // It is walked, so the next walk is not taken to be there too.
    await app.open('/walks/new')
    await expect(page.getByRole('heading', { name: 'Where did you walk?' })).toBeVisible()
    await app.open('/walks')
    await expect(page.getByRole('link', { name: new RegExp(loved.name) })).toBeVisible()
    await look(page, 'walk-list', { fullPage: true })
  })

  await test.step('the next ask has it as already been, and never as a pick', async () => {
    // It has been walked, so it is not where the owner is going any more.
    await app.open('/')
    await expect(page.getByRole('link', { name: /Last picks/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /You chose/ })).toHaveCount(0)
    const answer = await app.askAgain()
    expect(names([...answer.picks, ...answer.wildcards])).not.toContain(loved.name)
    expect(names(answer.already_been)).toContain(loved.name)
    await expect(app.card(loved.name).getByText("You've already been")).toBeVisible()
    expect(answer.picks).toHaveLength(3)
    // Each has the one spot, so a bad one leaves nothing to park at.
    badParking = answer.picks.find((place) => place.name !== 'Fixture Brickworks' && place.name !== 'Fixture State Park')!
    never = answer.picks.find((place) => place.place_id !== badParking.place_id)!
  })

  await test.step('parking that was not as described takes its place out of the answers', async () => {
    await app.card(badParking.name).getByRole('link', { name: 'I walked this' }).click()
    await page.getByRole('button', { name: 'It was fine' }).click()
    await page.getByRole('radio', { name: 'Bad' }).click()
    await expect(page.getByText('Marked bad. No pick here until there is other parking.')).toBeVisible()
    const answer = await app.askAgain()
    expect(shown(answer)).not.toContain(badParking.name)
    await expect(app.card(badParking.name)).toHaveCount(0)
  })

  await test.step('never again takes a place out of the picks, the list and an answer that was kept', async () => {
    const kept = await app.askAgain()
    if (!names(kept.picks).includes(never.name)) never = kept.picks[0]!
    await app.card(never.name).getByRole('link', { name: 'I walked this' }).click()
    await page.getByRole('button', { name: 'Never again' }).click()
    await expect(page.getByText('This place will not show again.')).toBeVisible()

    // The answer this device kept, and the same one as the app stored it.
    await app.open('/')
    await page.getByRole('link', { name: /Last picks/ }).click()
    await expect(page.getByRole('heading', { name: 'Your picks' })).toBeVisible()
    await expect(app.card(kept.wildcards[0]!.name)).toBeVisible()
    await expect(app.card(never.name)).toHaveCount(0)
    const stored = StoredAsk.parse(await app.json(`/ask/${kept.id}`))
    expect(stored.shown.find((place) => place.place_id === never.place_id)).toMatchObject({ role: 'pick', role_now: null })

    expect(shown(await app.askAgain())).not.toContain(never.name)
    await app.tab('Places')
    await page.getByRole('textbox', { name: 'Search places by name' }).fill(never.name)
    await expect(page.getByText('Nothing like that')).toBeVisible()
  })

  await test.step('the taste page shows what the cards taught, and a reason names a walk', async () => {
    await app.open('/taste')
    await expect(page.getByText(/^Your picks lean to /)).toBeVisible()
    await look(page, 'taste', { fullPage: true })
    const answer = await app.askAgain()
    const reasoned = answer.picks.filter((place) => place.reasons.some((reason) => reason.example))
    expect(names(reasoned)).not.toEqual([])
    const { example } = reasoned[0]!.reasons.find((reason) => reason.example)!
    await expect(app.card(reasoned[0]!.name).getByText(new RegExp(`^Because you loved .*${example!}`))).toBeVisible()
    await look(page, 'ask-reasons', { fullPage: true })
  })

  await test.step('a dig adds a find, and only the one the check passed is picked', async () => {
    await app.open('/')
    await app.drivesDone()
    const drive = page.getByRole('group', { name: 'How far to drive' })
    await drive.getByRole('button', { name: '40' }).click()
    await page.getByRole('button', { name: 'Less how far to drive' }).click()
    await page.getByRole('group', { name: 'How long to walk' }).getByRole('button', { name: '60' }).click()
    await page.getByRole('button', { name: 'Ruins', exact: true }).click()
    const before = await app.answerTo(() => page.getByRole('button', { name: 'Find a walk' }).click())
    expect(before.picks.length).toBeLessThan(3)
    await look(page, 'ask-thin', { fullPage: true })

    await page.getByRole('button', { name: 'Dig for something new' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Start the dig' }).click()
    await expect(page.getByRole('heading', { name: 'Digging' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '1 new place' })).toBeVisible({ timeout: 60_000 })
    const { dig } = DigAnswer.parse(await app.json('/digs/latest'))
    expect(dig).toMatchObject({ known: 1, dropped: [{ reason: 'no-evidence', count: 1 }], fits: true })
    // What the map says, and not what the find claims: the map has a lot there, the find a pull-off.
    expect(dig!.checked).toMatchObject([{ name: 'Placeholder Pump House', parking: 'lot', access: 'walkable', dogs: 'allowed', lacks: [] }])
    expect(dig!.candidates).toMatchObject([{ name: 'Imaginary Glass Works', parking: null, lacks: ['parking'] }])
    await look(page, 'dig-result', { fullPage: true })

    const after = await app.answerTo(() => page.getByRole('link', { name: 'Ask again' }).click())
    expect(names(after.picks)).toContain('Placeholder Pump House')
    expect(shown(after)).not.toContain('Imaginary Glass Works')
    await expect(app.card('Placeholder Pump House').getByText('Navigate to parking')).toBeVisible()
    await look(page, 'ask-after-dig', { fullPage: true })

    await app.tab('Places')
    await page.getByRole('textbox', { name: 'Search places by name' }).fill('placeholder')
    await expect(page.getByRole('link', { name: /Placeholder Pump House/ })).toBeVisible()
    await page.getByRole('textbox', { name: 'Search places by name' }).fill('')
    await expect(page.getByRole('link', { name: /Example Mill Ruins/ })).toHaveAttribute('href', `/places/${placeId('Example Mill Ruins')}`)
    await look(page, 'place-list', { fullPage: true })
  })
}
