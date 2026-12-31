// cr-11-T179, BA-168 (R26a): the day's ceiling of online bookings, set to 2, on a Worker and
// database of each test's own (cr11-c18-support.ts), so no other spec's booking counts and no other
// spec is refused. The clock is fixed: the next day is the same database started a day later.
import { expect, test as base, type Browser, type Page } from '@playwright/test'
import { startOwn, staff, guest, STAFF, TOMORROW, type Own } from './cr11-c18-support.js'
import { fact } from './cr4-scratch.js'
import { clientAddress, csrfIn, freeSlot, mobile, tokenIn, word } from './cr8-support.js'
import { must } from './cr2-support.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type Lang = (typeof LANGS)[number]
const pre = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)
const PAUSED = fact('booking.paused_line') as Record<Lang, string>
/** "No time is free in the next 45 days", which the paused page never says. */
const NONE_FREE: Record<Lang, RegExp> = {
  fa: /نوبت خالی نیست/,
  en: /No time is free/,
  ar: /لا يوجد وقت متاح/,
  tg: /вақти холӣ нест/,
}
/** What the page says when a send simply failed. */
const NOT_SENT: Record<Lang, RegExp> = {
  fa: /ارسال نشد|فرستاده نشد/,
  en: /could not be sent/,
  ar: /تعذ.ر الإرسال/,
  tg: /фиристода нашуд/,
}

const test = base.extend<{ site: Own }>({
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const site = await startOwn({ ceiling: 2 })
      try {
        await use(site)
      } finally {
        await site.stop()
      }
    },
    { timeout: 300_000 },
  ],
  baseURL: async ({ site }, use) => {
    await use(site.base)
  },
})

/** The public form opened now, to be sent without a browser whenever the test likes. */
async function openedForm(site: Own) {
  const visitor = await guest(site)
  const form = await (await visitor.get('/booking/')).text()
  const fields = {
    form_token: tokenIn(form),
    slot: freeSlot(form),
    first: 'Sample',
    last: word(),
    tel: mobile(),
    child: 'no',
    reason: 'orbit',
    consent: 'on',
  }
  return async () => {
    const answer = await visitor.post('/booking/', { form: fields, maxRedirects: 0 })
    await visitor.dispose()
    return answer.status()
  }
}

const webBooking = async (site: Own) => (await openedForm(site))()

/** Two web bookings made today: the ceiling is reached. */
async function reachCeiling(site: Own) {
  for (const nth of [1, 2]) expect(await webBooking(site), `web booking ${String(nth)}`).toBe(303)
}

/** The stored web bookings. The seed holds some of its own, booked before today. */
const webRows = (site: Own) =>
  Number(site.sql(`SELECT count(*) AS n FROM booking WHERE source = 'web'`)[0]?.n)

/** The number to phone, as the page's own line under the heading gives it. */
const officeTel = async (page: Page) =>
  must(
    await page.getByRole('main').locator('a[href^="tel:"]').first().getAttribute('href'),
    'the office number',
  )

/** The paused message, the number, "Request a call" in Persian and English, and no time. */
async function saysPaused(page: Page, lang: Lang, tel: string) {
  const main = page.getByRole('main')
  await expect(main, lang).toContainText(PAUSED[lang])
  await expect(main, lang).not.toContainText(NONE_FREE[lang])
  await expect(main.locator(`a[href="${tel}"]`).filter({ visible: true }).first()).toBeVisible()
  const ask = main.locator(`a[href="${pre(lang)}/request/"]`).filter({ visible: true })
  if (lang === 'fa' || lang === 'en')
    await expect(ask.first(), `${lang}: ask to be called`).toBeVisible()
  else await expect(main.locator('a[href*="/request/"]')).toHaveCount(0)
  await expect(
    page.locator('input[name="slot"]').filter({ visible: true }),
    `${lang}: no times`,
  ).toHaveCount(0)
  await expect(
    page.locator('label').filter({ has: page.locator('input[name="slot"]'), visible: true }),
  ).toHaveCount(0)
}

test('BA-168, R26a: with the ceiling reached the booking page, opened anew in each language, says online booking is paused and offers no time', async ({
  page,
  site,
}) => {
  await page.goto('/booking/')
  const tel = await officeTel(page)
  // Before the ceiling there are times to choose.
  await expect(page.locator('input[name="slot"]').first()).toBeAttached()
  await reachCeiling(site)
  for (const lang of LANGS) {
    const answer = await page.goto(`${pre(lang)}/booking/`)
    expect(answer?.status(), lang).toBe(200)
    await saysPaused(page, lang, tel)
    await expect(page.locator('input[name="slot"]'), lang).toHaveCount(0)
    await expect(page.getByRole('main'), lang).not.toContainText(NOT_SENT[lang])
  }
})

/** Opens the form in this language and fills it, with a time chosen; does not send it. */
async function filledForm(browser: Browser, site: Own, lang: Lang, script: boolean) {
  const context = await browser.newContext({
    baseURL: site.base,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    javaScriptEnabled: script,
  })
  const page = await context.newPage()
  await page.goto(`${pre(lang)}/booking/`)
  const slot = freeSlot(await page.content())
  const label = page.locator(`[data-form-region="booking"] label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  await page.locator('input[name="first"]').fill('Sample')
  await page.locator('input[name="last"]').fill(word())
  await page.locator('input[name="tel"]').fill(mobile())
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator('input[name="consent"]').check()
  return { context, page }
}

for (const script of [true, false])
  test(`BA-168, R26a: a booking form opened before the ceiling and sent after it stores nothing and says booking is paused, in four languages (script ${script ? 'on' : 'off'})`, async ({
    browser,
    site,
  }) => {
    const forms = []
    for (const lang of LANGS)
      forms.push({ lang, ...(await filledForm(browser, site, lang, script)) })
    const before = webRows(site)
    await reachCeiling(site)
    for (const { lang, context, page } of forms) {
      const tel = await officeTel(page)
      const [answer] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'POST'),
        page.locator('[data-form-region="booking"] button[type="submit"]').click(),
      ])
      expect(answer.status(), lang).toBe(429)
      const alert = page.getByRole('alert').filter({ hasText: PAUSED[lang] })
      await expect(alert, `${lang}: the message is an alert`).toBeVisible()
      await expect(alert, `${lang}: the message has the focus`).toBeFocused()
      await saysPaused(page, lang, tel)
      await expect(page.getByRole('main'), lang).not.toContainText(NOT_SENT[lang])
      await expect(
        page.locator('[data-form-region="booking"] button[type="submit"]'),
        `${lang}: nothing left to send`,
      ).toHaveCount(0)
      expect(webRows(site), `${lang}: nothing is stored`).toBe(before + 2)
      await context.close()
    }
  })

test('BA-168, R26a: past the ceiling the office still books, its page says the ceiling was reached, and the next day the site books again', async ({
  page,
  site,
}) => {
  const desk = await staff(site, STAFF.assistant)
  const reached = /limit of online bookings has been reached/
  await page.context().addCookies((await desk.storageState()).cookies)
  await page.goto('/en/staff/')
  await expect(page.getByRole('main')).not.toContainText(reached)

  const before = webRows(site)
  const late = await openedForm(site)
  await reachCeiling(site)
  expect(await late(), 'a third web booking').toBe(429)
  await page.goto('/en/staff/')
  await expect(page.getByRole('main')).toContainText(reached)

  const csrf = csrfIn(await (await desk.get('/password/')).text())
  const slot = freeSlot(await (await desk.get('/staff/bookings/new/month/2027-02-10/1/')).text())
  const last = word()
  const booked = await desk.post('/staff/bookings/', {
    form: { csrf, slot, first: 'Sample', last, tel: mobile(), child: 'no', reason: 'orbit' },
    maxRedirects: 0,
  })
  expect(booked.status(), 'the office booking').toBe(303)
  expect(site.sql(`SELECT source FROM booking WHERE last_name = '${last}'`)).toHaveLength(1)
  expect(webRows(site), 'it is no web booking').toBe(before + 2)
  await desk.dispose()

  await site.restart(TOMORROW)
  await page.context().clearCookies()
  await page.goto('/booking/')
  await expect(page.getByRole('main')).not.toContainText(PAUSED.fa)
  await expect(page.locator('input[name="slot"]').first()).toBeAttached()
  expect(await webBooking(site), 'the next day').toBe(303)
  expect(webRows(site)).toBe(before + 3)
})
