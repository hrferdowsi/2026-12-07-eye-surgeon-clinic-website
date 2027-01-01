// cr-11-T31: what the retired flow tests of web/e2e/flows proved and no spec of this folder did
// (build/cr-11/cycle-2-frontend-developer.md, "Retired flow tests"), on the Worker.
import { expect, test, type Browser, type Page } from '@playwright/test'
import { checkPage } from '../web/e2e/support/page-check.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  freeSlot,
  handBackWebPlaces,
  mobile,
  q,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { handBackRequestPlace, pre } from './cr11-support.js'
import { must } from './cr2-support.js'
import { openTimes, visitRow } from './portal-page.js'

test.use({ baseURL: BASE })
test.afterEach(() => {
  handBackWebPlaces()
})

type L = 'fa' | 'en'
const DONE = /\/booking\/done\/[A-Za-z0-9_-]+\/$/
const REQUEST_DONE = /\/request\/done\/[A-Za-z0-9_-]+\/$/

const person = () => ({ first: 'Sample', last: `Kept${word()}`, tel: mobile() })
type Person = ReturnType<typeof person>

/** A visitor of their own: its own client address, so no other test's attempts count. */
async function newVisitor(browser: Browser, script = true) {
  const context = await browser.newContext({ ...visitor(), javaScriptEnabled: script })
  return { context, page: await context.newPage() }
}

/** Chooses `value` (or a free time) on the booking page and goes on to the details. */
async function chooseTime(page: Page, lang: L, value?: string): Promise<string> {
  // The day's 24 web bookings are one limit for every spec, and some do not give theirs back: at the
  // limit the page offers no time, and a form sent then is not "taken".
  handBackWebPlaces()
  await page.goto(`${pre(lang)}/booking/`)
  const slot = value ?? freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  // Another spec may have taken a time that was asked for since it was read. Say so at once, so that
  // the caller chooses again: the pager below would look for it until the test ran out of time.
  if (value !== undefined)
    await expect(label.locator('input'), `${slot} is still free`).toBeEnabled({ timeout: 2000 })
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  return slot
}

async function fillBooking(page: Page, who: Person) {
  await page.locator('#b-first').fill(who.first)
  await page.locator('#b-last').fill(who.last)
  await page.locator('#b-tel').fill(who.tel)
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator('#b-consent').check()
}

const sendBooking = (page: Page) =>
  page.locator('[data-form-region="booking"] button[type="submit"]').click()

async function fillForm(page: Page, form: 'request' | 'abroad', who: Person) {
  const id = form === 'request' ? 'r' : 'a'
  await page.locator(`#${id}-first`).fill(who.first)
  await page.locator(`#${id}-last`).fill(who.last)
  if (form === 'abroad') {
    await page.locator('#a-country').selectOption('DE')
    await page.locator('#a-tel_country').selectOption('OM')
    await page.locator('#a-tel').fill('9000 0031')
  } else await page.locator('#r-tel').fill(who.tel)
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator(`#${id}-consent`).check()
}

const sendForm = (page: Page, form: 'request' | 'abroad') =>
  page.locator(`[data-form-region="${form}"] button[type="submit"]`).click()

/** Waits for the answer to a sent booking: true for a ticket, false for "taken". The public times
 *  are one list for every spec that books on this server, so another test may take the chosen time
 *  between the page and the send; the caller then chooses again. */
async function booked(page: Page): Promise<boolean> {
  await expect(page.locator('.ticket__when').or(page.locator('[data-focus="taken"]'))).toBeVisible()
  return DONE.test(page.url())
}

/** Books one free time for `who` through the page; returns the time. */
async function bookFreeTime(page: Page, lang: L, who: Person): Promise<string> {
  let slot = ''
  await expect(async () => {
    slot = await chooseTime(page, lang)
    await fillBooking(page, who)
    await sendBooking(page)
    expect(await booked(page), `${slot} was free when the page was made`).toBe(true)
  }).toPass({ timeout: 90_000 })
  return slot
}

/** The addresses the browser asked a page for. None may hold what was typed. */
function addresses(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (r) => {
    if (r.isNavigationRequest()) seen.push(decodeURIComponent(r.url().replace(/\+/g, ' ')))
  })
  return seen
}
function expectNoTypedValue(seen: string[], typed: string[]) {
  expect(seen.length).toBeGreaterThan(0)
  for (const address of seen) for (const value of typed) expect(address, value).not.toContain(value)
}

/** The parts of a slot's day as the two calendars name them. */
function dayWords(slot: string, locale: string) {
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(new Date(`${slot}:00+03:30`))
  return parts.filter((p) => p.type !== 'literal').map((p) => p.value)
}

// ---------- booking criterion 6 ----------

for (const lang of ['fa', 'en'] as const)
  test(`criterion 6: the ticket has the ${lang === 'fa' ? 'Jalali' : 'Gregorian and the Persian'} date, and the time then shows as taken (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    const who = person()
    const seen = addresses(page)
    const slot = await bookFreeTime(page, lang, who)
    const ticket = page.locator('.ticket__when')
    for (const part of dayWords(slot, lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-GB'))
      await expect(ticket.locator('b')).toContainText(part)
    if (lang === 'en') {
      // The day and month of the Persian calendar, in Latin letters.
      const [day] = new Intl.DateTimeFormat('en-US-u-ca-persian', {
        timeZone: 'Asia/Tehran',
        day: 'numeric',
      })
        .formatToParts(new Date(`${slot}:00+03:30`))
        .filter((p) => p.type === 'day')
      await expect(ticket).toContainText(
        new RegExp(
          `Persian calendar: \\w+ ${must(day, 'the day').value} (Farvardin|Ordibehesht|Khordad|Tir|Mordad|Shahrivar|Mehr|Aban|Azar|Dey|Bahman|Esfand) 1[34]\\d\\d`,
        ),
      )
    }
    await page.goto(`${pre(lang)}/booking/`)
    await expect(page.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(0)
    expectNoTypedValue(seen, [who.last, who.tel])
    await context.close()
  })

for (const lang of ['fa', 'en'] as const) {
  test(`R25 c: a second browser sending the same time gets "taken" with its entries kept (${lang})`, async ({
    browser,
  }) => {
    const one = await newVisitor(browser)
    const two = await newVisitor(browser)
    const [first, second] = [person(), person()]
    let slot = ''
    // Both pages hold the same free time, then one sends before the other.
    await expect(async () => {
      slot = await chooseTime(one.page, lang)
      await chooseTime(two.page, lang, slot)
      await fillBooking(one.page, first)
      await fillBooking(two.page, second)
      await sendBooking(one.page)
      expect(await booked(one.page), `${slot} was free when both pages were made`).toBe(true)
    }).toPass({ timeout: 90_000 })
    handBackWebPlaces()
    await sendBooking(two.page)
    await expect(two.page.locator('[data-focus="taken"]')).toBeFocused()
    await expect(two.page.locator('#b-first')).toHaveValue(second.first)
    await expect(two.page.locator('#b-last')).toHaveValue(second.last)
    await expect(two.page.locator('#b-tel')).toHaveValue(second.tel)
    await expect(two.page.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(0)
    expect(new URL(two.page.url()).pathname).toBe(`${pre(lang)}/booking/`)
    await one.context.close()
    await two.context.close()
  })

  test(`R25 b: a booking whose answer is withheld says so; sending again ends on the same ticket (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    await page.clock.install()
    let first = ''
    await page.route(
      (url) => url.pathname === `${pre(lang)}/booking/`,
      async (route) => {
        if (route.request().method() !== 'POST' || first !== '') return route.continue()
        const res = await route.fetch({ maxRedirects: 0 })
        first = res.headers().location ?? '?'
        // The answer is never delivered: the page waits 15 s and gives up.
      },
    )
    const who = person()
    // Specs share the diary: if another one took the time first, the withheld answer is "taken"
    // and no ticket, so another time is chosen.
    for (let attempt = 0; attempt < 3 && !DONE.test(first); attempt += 1) {
      first = ''
      await chooseTime(page, lang)
      await fillBooking(page, who)
      await sendBooking(page)
      await expect.poll(() => first).not.toBe('')
    }
    expect(first, 'the withheld answer is a ticket').toMatch(DONE)
    await page.clock.runFor(15_000)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await expect(page.locator('#b-last')).toHaveValue(who.last)
    await sendBooking(page)
    await page.waitForURL(DONE)
    expect(new URL(page.url()).pathname).toBe(first)
    expect(sql(`SELECT id FROM booking WHERE last_name = ${q(who.last)}`)).toHaveLength(1)
    await context.close()
  })

  test(`R25 e: offline when sending, the booking says so and keeps the entries; sent again it books (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    await chooseTime(page, lang)
    const who = person()
    await fillBooking(page, who)
    await context.setOffline(true)
    await sendBooking(page)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await expect(page.locator('#b-last')).toHaveValue(who.last)
    await context.setOffline(false)
    await sendBooking(page)
    if (!(await booked(page))) await bookFreeTime(page, lang, who)
    await context.close()
  })
}

// ---------- check R27, criterion 5 ----------

test('R27: a Persian booking is found with its reference and number, cancelled, and its time booked again', async ({
  browser,
}) => {
  const { context, page } = await newVisitor(browser)
  const seen = addresses(page)
  const [first, second] = [person(), person()]
  const slot = await bookFreeTime(page, 'fa', first)
  const reference = () =>
    String(
      must(
        sql(`SELECT reference FROM booking WHERE last_name = ${q(first.last)}`)[0],
        'the booking',
      ).reference,
    )
  const ref = reference()

  await page.goto('/check/')
  await page.locator('#c-ref').fill(ref)
  await page.locator('#c-tel').fill(first.tel)
  await page.locator('[data-form-region="check"] button[type="submit"]').click()
  await expect(page.locator('.ticket__status')).toContainText('ثبت')
  await page.locator('[data-form-region="check"] form button[type="submit"]').first().click()
  await expect(page.locator('[data-focus="confirm"]')).toBeVisible()
  await page.locator('[data-focus="confirm"] .btn:not(.btn--line)').click()
  await expect(page.locator('[data-focus="cancelled"]')).toBeVisible()

  await chooseTime(page, 'fa', slot)
  await fillBooking(page, second)
  await sendBooking(page)
  await page.waitForURL(DONE)
  expect(
    sql(`SELECT status, reference <> ${q(ref)} AS other FROM booking
         WHERE last_name = ${q(second.last)}`),
  ).toEqual([{ status: 'booked', other: 1 }])
  expectNoTypedValue(seen, [first.last, first.tel, second.last, ref])
  await context.close()
})

test('criterion 5, R28: with JavaScript off a request is made and a time booked, and no address holds a typed value', async ({
  browser,
}) => {
  const { context, page } = await newVisitor(browser, false)
  const seen = addresses(page)
  const [asking, booking] = [person(), person()]
  await page.goto('/request/')
  await fillForm(page, 'request', asking)
  await sendForm(page, 'request')
  await page.waitForURL(REQUEST_DONE)
  handBackRequestPlace(page.url())

  await expect(async () => {
    await page.goto('/en/booking/')
    const slot = freeSlot(await page.content())
    await page.locator(`label.slot:has(input[value="${slot}"])`).click()
    await fillBooking(page, booking)
    await sendBooking(page)
    expect(await booked(page), `${slot} was free when the page was made`).toBe(true)
  }).toPass({ timeout: 90_000 })
  expectNoTypedValue(seen, [asking.last, asking.tel, booking.last, booking.tel])
  await context.close()
})

// ---------- requests: R23, R15 ----------

for (const [form, lang] of [
  ['request', 'fa'],
  ['request', 'en'],
  ['abroad', 'en'],
] as const) {
  const at = `${pre(lang)}/${form}/`
  const id = form === 'request' ? 'r' : 'a'

  test(`${form === 'request' ? 'R23' : 'R15'}: the ${form} form is refused with a message beside each wrong field (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    await page.goto(at)
    await fillForm(page, form, person())
    await page.locator(`#${id}-first`).fill('')
    await page.locator(`#${id}-tel`).fill('12')
    await sendForm(page, form)
    await expect(page.locator(`[data-form-region="${form}"] .errsum`)).toBeFocused()
    await expect(page.locator(`#${id}-first-e`)).toBeVisible()
    await expect(page.locator(`#${id}-tel-e`)).toBeVisible()
    await expect(page.locator(`#${id}-first`)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator(`#${id}-tel`)).toHaveValue('12')
    await context.close()
  })

  test(`R25 b: the ${form} form with its answer withheld says so; sending again ends on the same reference (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    await page.clock.install()
    let posted = ''
    let first = ''
    await page.route(
      (url) => url.pathname.startsWith(pre(lang) + '/'),
      async (route) => {
        if (route.request().method() !== 'POST' || first !== '') return route.continue()
        posted = new URL(route.request().url()).pathname
        const res = await route.fetch({ maxRedirects: 0 })
        first = res.headers().location ?? '?'
      },
    )
    await page.goto(at)
    const who = person()
    await fillForm(page, form, who)
    await sendForm(page, form)
    await expect.poll(() => first, posted).not.toBe('')
    await page.clock.runFor(15_000)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await sendForm(page, form)
    await page.waitForURL(REQUEST_DONE)
    handBackRequestPlace(page.url())
    expect(new URL(page.url()).pathname).toBe(first)
    expect(sql(`SELECT id FROM request WHERE last_name = ${q(who.last)}`)).toHaveLength(1)
    await context.close()
  })

  test(`R25 e: offline when sending the ${form} form, it says so and keeps the entries; sent again it goes (${lang})`, async ({
    browser,
  }) => {
    const { context, page } = await newVisitor(browser)
    const seen = addresses(page)
    await page.goto(at)
    const who = person()
    await fillForm(page, form, who)
    await context.setOffline(true)
    await sendForm(page, form)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await expect(page.locator(`#${id}-last`)).toHaveValue(who.last)
    await context.setOffline(false)
    await sendForm(page, form)
    await page.waitForURL(REQUEST_DONE)
    handBackRequestPlace(page.url())
    expectNoTypedValue(seen, [who.last])
    await context.close()
  })
}

// ---------- criterion 7: a time closed under a patient's hand ----------

test('criterion 7: the office closes a time a patient has open on the booking page; the patient cannot book it', async ({
  browser,
}) => {
  const patient = await newVisitor(browser)
  const desk = await newVisitor(browser)
  await uiSignIn(desk.page, SEEDED.assistant, SEED_PASSWORD, '/en')
  const who = person()
  let slot = ''
  try {
    // The free times are one list for every spec: if another has booked the chosen one before
    // the office closes it, it has no such button, and the patient chooses again.
    await expect(async () => {
      slot = await chooseTime(patient.page, 'fa')
      await fillBooking(patient.page, who)
      const [date = '', time = ''] = slot.split('T')
      await desk.page.goto(`/en/staff/day/${date}/`)
      await openTimes(desk.page)
      const row = visitRow(desk.page, time)
      await row.getByRole('button', { name: 'Close this time' }).first().click({ timeout: 5000 })
      await expect(row.getByRole('button', { name: 'Close this time' })).toHaveCount(0)
    }).toPass({ timeout: 90_000 })

    await sendBooking(patient.page)
    await expect(patient.page.locator('[data-focus="taken"]')).toBeFocused()
    await expect(patient.page).not.toHaveURL(/\/booking\/done\//)
    await patient.page.goto('/booking/')
    await expect(patient.page.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(0)
  } finally {
    sql(`DELETE FROM closure WHERE starts_at = unixepoch('${slot}:00+03:30')`)
    await patient.context.close()
    await desk.context.close()
  }
})

// ---------- criteria 4 and 9: the dynamic and outcome pages ----------

for (const lang of ['fa', 'en'] as const)
  test(`criteria 4 and 9: the booking, check and request pages and the three confirmations pass the page checks (${lang})`, async ({
    browser,
  }) => {
    test.setTimeout(600_000)
    const made = await newVisitor(browser)
    await bookFreeTime(made.page, lang, person())
    const outcomes = [made.page.url()]
    for (const form of ['request', 'abroad'] as const) {
      await made.page.goto(`${pre(lang)}/${form}/`)
      await fillForm(made.page, form, person())
      await sendForm(made.page, form)
      await made.page.waitForURL(REQUEST_DONE)
      handBackRequestPlace(made.page.url())
      outcomes.push(made.page.url())
    }
    await made.context.close()

    const pages = [`${pre(lang)}/booking/`, `${pre(lang)}/check/`, `${pre(lang)}/request/`]
    for (const url of [...pages.map((p) => `${BASE}${p}`), ...outcomes])
      expect(
        await checkPage(browser, url, {
          // The chosen-time bar waits for a choice by design (design F4, Motion 17).
          ...(url.endsWith('/booking/') ? { hiddenByDesign: '.sticky-next' } : {}),
        }),
        url,
      ).toEqual([])
  })
