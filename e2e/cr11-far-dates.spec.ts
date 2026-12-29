// cr-11-T137 (R20f, BA-150, DS-162): any bookable week within two presses on the public picker, in
// Persian and Tajik, and nothing after the 45th day, on the Worker. The clock is 2026-12-12, so
// the last bookable day is 2027-01-26 and the 46th is Wednesday 2027-01-27, an office day.
import { expect, test } from '@playwright/test'
import { Actor, BASE, handBackWebPlaces, q, sql, tokenIn, visitor, word } from './cr8-support.js'
import { fixtureMobile, pre } from './cr11-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })
test.afterEach(() => {
  handBackWebPlaces()
})

const LAST_DAY = '2027-01-26'
const AFTER = '2027-01-27'
const slotsIn = (html: string) =>
  [...html.matchAll(/name="slot"[^>]*value="(\d{4}-\d\d-\d\dT\d\d:\d\d)"/g)].map((m) =>
    must(m[1], 'a slot'),
  )

for (const script of [true, false])
  for (const lang of ['fa', 'tg'] as const)
    test(`BA-150 (${lang}, script ${script ? 'on' : 'off'}): by keyboard, the last week with free times is on screen after two presses, its heading focused`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        ...visitor(),
        javaScriptEnabled: script,
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      await page.goto(`${pre(lang)}/booking/`)
      const button = page.locator('.weeks > summary:visible')
      await button.focus()
      await page.keyboard.press('Enter')
      const days = page.locator('.weeks__days a:visible')
      await expect(days.first()).toBeVisible()
      // A full or closed day is words and no link.
      for (const day of await page.locator('.weeks__days .wk').all())
        await expect(day.locator('small')).toHaveText(/\S/)
      const last = days.last()
      const head = must(await last.getAttribute('href'), 'the week it leads to').slice(1)
      await last.focus()
      await page.keyboard.press('Enter')
      const heading = page.locator(`[id="${head}"]`)
      await expect(heading).toBeInViewport()
      if (script) await expect(heading).toBeFocused()
      const block = page.locator('[data-week]').filter({ has: heading })
      await expect(block.locator('input[name="slot"]:not([disabled])').first()).toBeVisible()
      await context.close()
    })

for (const lang of ['fa', 'tg'] as const)
  test(`BA-150 (${lang}): the last time offered is on the 45th day or before; previous and next week work as before`, async ({
    page,
  }) => {
    await page.goto(`${pre(lang)}/booking/`)
    const dates = slotsIn(await page.content())
      .map((s) => s.slice(0, 10))
      .sort()
    expect(
      must(dates.at(-1), 'a last day') <= LAST_DAY,
      `last offered ${String(dates.at(-1))}`,
    ).toBe(true)
    // The last week of the list is the week of the 45th day.
    expect(must(dates.at(-1), 'a last day') >= '2027-01-23').toBe(true)
    await page.locator('[data-week="0"] [data-pager="next"]').click()
    await expect(page.locator('#week-2-h')).toBeFocused()
    await page.locator('[data-week="1"] [data-pager="prev"]').click()
    await expect(page.locator('#week-1-h')).toBeFocused()
  })

test('BA-150, R20f: a time on the 46th day sent directly is refused and nothing is stored; the last offered time is taken', async () => {
  const guest = await Actor.make()
  const page = await (await guest.get('/en/booking/')).text()
  const offered = slotsIn(page)
  // A Wednesday's time, so that only the date is wrong.
  const wednesday = must(
    offered.find((s) => new Date(`${s.slice(0, 10)}T12:00:00Z`).getUTCDay() === 3),
    'a Wednesday time',
  )
  const fields = (slot: string, last: string, html: string) => ({
    form_token: tokenIn(html),
    slot,
    first: 'Sample',
    last,
    tel: fixtureMobile(),
    child: 'no',
    reason: 'orbit',
    consent: 'on',
  })
  const late = `Far${word()}`
  const refused = await guest.send(
    '/en/booking/',
    fields(`${AFTER}${wednesday.slice(10)}`, late, page),
  )
  expect(refused.status()).not.toBe(303)
  expect(refused.status()).toBeLessThan(500)
  expect(sql(`SELECT id FROM booking WHERE last_name = ${q(late)}`)).toEqual([])

  const near = `Near${word()}`
  await expect(async () => {
    const html = await (await guest.get('/en/booking/')).text()
    const slot = must(slotsIn(html).sort().at(-1), 'the last time')
    expect((await guest.send('/en/booking/', fields(slot, near, html))).status()).toBe(303)
  }).toPass({ timeout: 60_000 })
  expect(sql(`SELECT id FROM booking WHERE last_name = ${q(near)}`)).toHaveLength(1)
})
