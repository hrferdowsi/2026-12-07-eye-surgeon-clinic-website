// (cr-11-T123; BA-148, BA-159, DS-190, DS-192) The drawn pages of a service that is off, unreadable or
// went off before a send, in a browser: what a narrow screen keeps, where the focus goes, with the
// script and without it, and what is left of the page the form was sent from.
import { BODIES } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'
import * as fill from './support/fill.js'
import { lost } from './support/lost.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type L = (typeof LANGS)[number]
const core = (lang: L) => lang === 'fa' || lang === 'en'
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`

const CLOSED = ['booking-off', 'booking-off-second', 'booking-unreadable']
const CLOSED_CORE = [
  'booking-routine-off',
  'request-off',
  'request-off-booking',
  'request-unreadable',
]
const REFUSED = ['booking-refused', 'abroad-refused']
const closedOf = (lang: L) => (core(lang) ? [...CLOSED, ...CLOSED_CORE] : CLOSED)
const refusedOf = (lang: L) => (core(lang) ? [...REFUSED, 'request-refused'] : REFUSED)
const OTHER = ['booking-second-off', 'no-free-time-second-off', 'paused-second-off']

for (const lang of LANGS)
  for (const script of [true, false])
    test(`DS-190 ${lang}, script ${script ? 'on' : 'off'}: every off state at 320, 360 and 1280 px, the number at 24 px on one line`, async ({
      browser,
    }) => {
      test.setTimeout(240_000)
      const context = await browser.newContext({
        javaScriptEnabled: script,
        reducedMotion: 'reduce',
      })
      const page = await context.newPage()
      for (const id of [...closedOf(lang), ...refusedOf(lang), ...OTHER]) {
        await page.goto(gallery(lang, id))
        for (const width of [320, 360, 1280]) {
          await page.setViewportSize({ width, height: 800 })
          expect(await lost(page), `${id} ${String(width)}`).toEqual({
            over: 0,
            out: [],
            split: [],
          })
        }
        if (!closedOf(lang).includes(id)) continue
        const call = page.locator('.closed a.closed__tel')
        await expect(call, id).toHaveAttribute('href', /^tel:\+98/)
        expect(await call.evaluate((e) => getComputedStyle(e).fontSize), id).toBe('24px')
        expect((await call.boundingBox())?.height ?? 0, id).toBeGreaterThanOrEqual(44)
      }
      await context.close()
    })

for (const lang of LANGS)
  test(`DS-52 ${lang}: the off and refused pages at 320 px and 200% text: nothing cut`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: 320, height: 640 })
    for (const id of [...closedOf(lang), ...refusedOf(lang)]) {
      await page.goto(gallery(lang, id))
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      expect({ ...(await lost(page)), split: [] }, id).toEqual({ over: 0, out: [], split: [] })
    }
  })

for (const lang of LANGS)
  test(`BA-159 ${lang}: without a script the refused page opens with the focus on the warning, its call link next`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    for (const id of refusedOf(lang)) {
      await page.goto(gallery(lang, id))
      const warning = page.locator('form .notice--warn[role="alert"]')
      await expect(warning, id).toBeFocused()
      await expect(warning, id).toBeInViewport()
      await page.keyboard.press('Tab')
      await expect(warning.locator('a[href^="tel:"]'), id).toBeFocused()
    }
    await context.close()
  })

interface Send {
  name: string
  /** The page the reader has open, from before the change. */
  from: () => string
  to: RegExp
  region: string
  answer: () => string
  status: number
  type: (page: Page) => Promise<void>
}
const SENDS: Send[] = [
  {
    name: 'booking, 409',
    from: () => gallery('fa', 'booking'),
    to: /\/booking\/$/,
    region: 'booking',
    answer: () => gallery('fa', 'booking-refused'),
    status: 409,
    type: async (page) => {
      await page.locator('label.slot').nth(1).click()
      await page.locator('[data-continue]').click()
      await fill.fillBooking(page, { ...PERSON.fa, tel: BODIES.booking.tel })
    },
  },
  {
    name: 'request, 503',
    from: () => gallery('en', 'request'),
    to: /\/request\/$/,
    region: 'request',
    answer: () => gallery('en', 'request-refused'),
    status: 503,
    type: (page) => fill.fillRequest(page, { ...PERSON.fa, tel: BODIES.request.tel }),
  },
  {
    name: 'abroad, 409',
    from: () => `${baseUrl('sample')}/en/abroad/`,
    to: /\/abroad\/request\/$/,
    region: 'abroad',
    answer: () => gallery('en', 'abroad-refused'),
    status: 409,
    type: (page) => fill.fillAbroad(page, { ...PERSON.en, tel: BODIES.abroad.tel }),
  },
]
for (const s of SENDS)
  test(`BA-159: a form opened before the change and sent now (${s.name}): the warning has the focus, the entries stay, nothing around it offers the service`, async ({
    page,
  }) => {
    const wrong: string[] = []
    page.on('pageerror', (e) => wrong.push(e.message))
    const body = await (await page.request.get(s.answer())).text()
    await page.route(
      (url) => s.to.test(url.pathname),
      (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: s.status, contentType: 'text/html; charset=utf-8', body })
          : route.continue(),
    )
    await page.goto(s.from())
    await s.type(page)
    await page
      .locator(`[data-form-region="${s.region}"] button[type="submit"][data-sending]`)
      .click()
    const form = page.locator(`form[data-form-region="${s.region}"]`)
    const warning = form.locator('.notice--warn[role="alert"]')
    await expect(warning).toBeFocused()
    await expect(warning).toBeInViewport()
    await expect(form.locator('input[name="first"]')).not.toHaveValue('')
    await expect(form.locator('input[name="last"]')).toBeVisible()
    await expect(form.locator('button')).toHaveCount(0)
    await expect(
      page
        .locator('main :is([data-offer], .known, .next-free, .who:not(fieldset), .or, #time)')
        .filter({
          visible: true,
        }),
    ).toHaveCount(0)
    // Enter in a field sends nothing more.
    let sent = 0
    page.on('request', (r) => (sent += r.method() === 'POST' ? 1 : 0))
    await form.locator('input[name="first"]').press('Enter')
    await page.waitForTimeout(200)
    expect(sent).toBe(0)
    expect(wrong).toEqual([])
  })
