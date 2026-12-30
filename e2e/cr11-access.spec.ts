// cr-11-T41: what the confirmation and "check a booking" show (BA-100, BA-101), the two calendar
// controls (BA-102), on the Worker. They use a private server (cr7-support.ts): the portal server's
// specs give web places back by back-dating every web booking, which would end the hour in which a
// confirmation shows the patient's details.
import type { Page } from '@playwright/test'
import { expect, test } from './cr7-support.js'
import { must } from './cr2-support.js'
import { faDigits, latinDigits, clientAddress, word } from './cr8-support.js'
import { diaryMark, fixtureMobile, openOptional, pre } from './cr11-support.js'

type Lang = 'fa' | 'en'

const WORDS = {
  fa: {
    booked: 'نوبت شما ثبت شد',
    cancelledDone: 'نوبت شما لغو شد',
    details: 'مشخصات بیمار',
    withDoctor: /^با .*فردوسی/,
    remove: 'اگر این نوبت را در تقویم گذاشته‌اید، خودتان آن را پاک کنید.',
    google: 'افزودن به تقویم گوگل',
    file: 'افزودن به تقویم گوشی یا کامپیوتر',
    fileHint: 'برای آیفون، آیپد، مک و ویندوز',
    added: /به تقویم (شما )?(اضافه|افزوده) شد/,
    ref: 'کد پیگیری',
    show: 'دیدن نوبت',
    cancel: 'لغو این نوبت',
    confirm: 'لغو نوبت',
    notFound: 'نوبتی با این کد و این شماره پیدا نشد',
    cancelled: 'لغو شده',
  },
  en: {
    booked: 'Your visit is booked',
    cancelledDone: 'Your visit is cancelled',
    details: 'Patient details',
    withDoctor: /With .*Ferdousi/,
    remove: 'If you added this visit to your calendar, remove it there too.',
    google: 'Add to Google Calendar',
    file: 'Add to phone or computer calendar',
    fileHint: 'For iPhone, iPad, Mac and Windows',
    added: /(added|is) (to|in) your calendar/i,
    ref: 'Reference',
    show: 'Show the booking',
    cancel: 'Cancel this visit',
    confirm: 'Cancel the visit',
    notFound: 'No booking was found with this reference and this number',
    cancelled: 'cancelled',
  },
} as const

const FAKE_NOW_SQL = `unixepoch('2026-12-12 04:30:00')`
const digitsOf = (lang: Lang, s: string) => (lang === 'fa' ? faDigits(s) : s)

interface Typed {
  first: string
  last: string
  tel: string
  email: string
  note: string
}
const typed = (): Typed => ({
  first: 'Sample',
  last: `Seen${word()}`,
  tel: fixtureMobile(),
  email: `${word()}@example.com`,
  note: `note${word()}`,
})

interface Made {
  /** The confirmation's address, as a path. */
  path: string
  slot: string
  reason: string
  reference: string
}

/** The time these bookings take: no spec that shares the private server books it (cr7-staff takes
 *  16:00, 16:30, 18:00 and 18:30 of set days, cr7-worker 16:00). */
const TIME = '19:15'

/** Before this day only: cr11-working-days reads and closes days from here on, and cr7-staff reads
 *  2027-01-23 as a day with no booking. */
const BEFORE = '2027-01-06'

/** A booking made on the page, at TIME of a day after today. */
async function bookOnPage(
  page: Page,
  clinic: { sql: (q: string) => Record<string, unknown>[] },
  lang: Lang,
  who: Typed,
): Promise<Made> {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await page.goto(`${pre(lang)}/booking/`)
  const free = await page
    .locator('input[name="slot"]:not([disabled])')
    .evaluateAll((all) => all.map((o) => (o as HTMLInputElement).value))
  const late = free.filter(
    (v) => v.endsWith(`T${TIME}`) && !v.startsWith('2026-12-12') && v < BEFORE,
  )
  const slot = must(late[Math.floor(Math.random() * late.length)], `a free time at ${TIME}`)
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  await page.locator('#b-first').fill(who.first)
  await page.locator('#b-last').fill(who.last)
  await page.locator('#b-tel').fill(who.tel)
  await openOptional(page)
  await page.locator('#b-email').fill(who.email)
  await page.locator('input[name="child"][value="no"]').check()
  const orbit = page.locator('input[name="reason"][value="orbit"]')
  await orbit.check()
  const reason = await orbit.evaluate((el) =>
    ((el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim(),
  )
  await page.locator('textarea[name="note"]').fill(who.note)
  await page.locator('#b-consent').check()
  await page.locator('[data-form-region="booking"] button[type="submit"]').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(WORDS[lang].booked)
  const [row] = clinic.sql(`SELECT reference FROM booking WHERE last_name = '${who.last}'`)
  return {
    path: new URL(page.url()).pathname,
    slot,
    reason,
    reference: String(must(row, 'the booking').reference),
  }
}

/** The bookings leave the day's ceiling of web bookings (R26a); their times stay taken. */
const giveBack = (clinic: { sql: (q: string) => unknown }, ...who: Typed[]) => {
  for (const w of who)
    clinic.sql(`UPDATE booking SET source = 'staff' WHERE last_name = '${w.last}'`)
}

/** The patient's own part of a ticket: absent when the server does not send it. */
const own = (page: Page, lang: Lang) => page.locator(`dl[aria-label="${WORDS[lang].details}"]`)

/** The page's words with Latin digits and no spaces, to find numbers however they are grouped. */
const squeezed = async (page: Page) =>
  latinDigits(await page.locator('main').innerText()).replace(/\s/g, '')

async function expectDetails(page: Page, lang: Lang, who: Typed, email: string) {
  const dl = own(page, lang)
  await expect(dl).toContainText(`${who.first} ${who.last}`)
  expect(latinDigits(await dl.innerText()).replace(/\s/g, '')).toContain(`+98${who.tel.slice(1)}`)
  await expect(dl).toContainText(email)
  await expect(page.getByText(WORDS[lang].withDoctor).first()).toBeVisible()
}

async function expectNothingPrivate(page: Page, lang: Lang, who: Typed) {
  await expect(own(page, lang)).toHaveCount(0)
  const words = await squeezed(page)
  for (const secret of [who.last, who.email, who.tel.slice(1), who.note])
    expect(words).not.toContain(secret)
}

// The private server is shared with the other specs of this worker (cr7-support.ts): each test
// takes its visits away again, also when it fails.
let dropDiary: (() => void) | undefined
test.beforeEach(({ clinic }) => {
  dropDiary = diaryMark(clinic)
})
test.afterEach(() => {
  dropDiary?.()
})

for (const lang of ['fa', 'en'] as const) {
  test(`BA-100 (${lang}): the confirmation shows name, phone with its code, email and whom; never the reason or note; nothing in the address; the first screen at 360 by 640 keeps reference, time, address and phone`, async ({
    page,
    clinic,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    const who = typed()
    const made = await bookOnPage(page, clinic, lang, who)
    giveBack(clinic, who)
    await expectDetails(page, lang, who, who.email)
    const words = await squeezed(page)
    expect(words).not.toContain(who.note)
    expect(words).not.toContain(made.reason.replace(/\s/g, ''))
    for (const secret of [who.first, who.last, who.tel.slice(1), who.email, made.reference])
      expect(made.path, 'the address holds nothing of the patient').not.toContain(secret)

    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    const ref = digitsOf(lang, made.reference)
    const firstScreen = [
      page.getByRole('heading', { level: 1 }),
      page.getByText(new RegExp(`${ref.slice(0, 4)}\\s?${ref.slice(4)}`)).first(),
      page.getByText(new RegExp(digitsOf(lang, TIME))).first(),
      page.getByRole('main').getByRole('definition').first(),
      page.getByRole('main').locator('dd a[href^="tel:"]').first(),
    ]
    for (const part of firstScreen) {
      const box = must(await part.boundingBox(), 'a part of the confirmation')
      expect(box.y + box.height).toBeLessThanOrEqual(640)
    }
  })
}

test('BA-100: the same address in another browser shows the visit and no detail', async ({
  page,
  browser,
  baseURL,
  clinic,
}) => {
  const who = typed()
  const made = await bookOnPage(page, clinic, 'en', who)
  giveBack(clinic, who)
  await expectDetails(page, 'en', who, who.email)
  const context = await browser.newContext({ baseURL: must(baseURL, 'baseURL') })
  try {
    const other = await context.newPage()
    await other.goto(made.path)
    await expect(other.getByRole('heading', { level: 1 })).toHaveText(WORDS.en.booked)
    await expect(other.getByText(new RegExp(TIME)).first()).toBeVisible()
    await expectNothingPrivate(other, 'en', who)
  } finally {
    await context.close()
  }
})

test('BA-100: after one hour (the server’s clock) the same browser sees no detail; a minute before, it still does', async ({
  page,
  clinic,
}) => {
  const who = typed()
  await bookOnPage(page, clinic, 'en', who)
  giveBack(clinic, who)
  const age = (seconds: number) => {
    clinic.sql(
      `UPDATE booking SET created_at = ${FAKE_NOW_SQL} - ${String(seconds)} WHERE last_name = '${who.last}'`,
    )
  }
  age(3540)
  await page.reload()
  await expectDetails(page, 'en', who, who.email)
  age(3601)
  await page.reload()
  await expectNothingPrivate(page, 'en', who)
  await expect(page.getByText(new RegExp(TIME)).first()).toBeVisible()
})

test('BA-100: the confirmation cookie of one booking shows nothing at another booking’s address', async ({
  page,
  clinic,
}) => {
  const first = typed()
  const second = typed()
  const a = await bookOnPage(page, clinic, 'en', first)
  giveBack(clinic, first)
  const b = await bookOnPage(page, clinic, 'en', second)
  giveBack(clinic, second)
  await page.goto(a.path)
  await expectNothingPrivate(page, 'en', first)
  await expectNothingPrivate(page, 'en', second)
  await page.goto(b.path)
  await expectDetails(page, 'en', second, second.email)
})

async function check(page: Page, lang: Lang, reference: string, tel: string) {
  await page.goto(`${pre(lang)}/check/`)
  await page.locator('#c-ref').fill(reference)
  await page.locator('#c-tel').fill(tel)
  await page.getByRole('button', { name: WORDS[lang].show }).click()
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-101 (${lang}): the check page, the cancel question and the cancelled page show name, phone, whom, time and the masked email; a wrong pair shows none of it`, async ({
    page,
    browser,
    baseURL,
    clinic,
  }) => {
    const who = typed()
    const made = await bookOnPage(page, clinic, lang, who)
    giveBack(clinic, who)
    // Another browser: the details come from the pair, not from the confirmation cookie.
    const context = await browser.newContext({
      baseURL: must(baseURL, 'baseURL'),
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    try {
      const seen = await context.newPage()
      const masked = `${who.email.charAt(0)}•••@example.com`
      const safe = async () => {
        await expectDetails(seen, lang, who, masked)
        await expect(seen.getByText(new RegExp(digitsOf(lang, TIME))).first()).toBeVisible()
        const words = await squeezed(seen)
        for (const secret of [who.email, who.note, made.reason.replace(/\s/g, '')])
          expect(words).not.toContain(secret)
        for (const secret of [made.reference, who.tel.slice(1), who.last])
          expect(seen.url()).not.toContain(secret)
      }

      await check(seen, lang, made.reference, fixtureMobile())
      await expect(seen.getByText(WORDS[lang].notFound)).toBeVisible()
      await expectNothingPrivate(seen, lang, who)

      await check(seen, lang, made.reference, who.tel)
      await safe()
      await seen.getByRole('button', { name: WORDS[lang].cancel }).click()
      const question = seen.getByRole('region', { name: new RegExp(who.last) })
      await expect(question, 'the question names the patient and the doctor').toContainText(
        lang === 'fa' ? 'با دکتر فردوسی' : 'with Dr Ferdousi',
      )
      await safe()
      await seen.getByRole('button', { name: WORDS[lang].confirm, exact: true }).click()
      await expect(seen.getByText(WORDS[lang].cancelledDone)).toBeVisible()
      await safe()
      await expect(seen.getByText(WORDS[lang].remove)).toBeVisible()
    } finally {
      await context.close()
    }
  })
}

/** "2026-12-14T16:00" in Tehran (UTC+3:30) as a calendar writes it in UTC. */
function utcStamp(slot: string, plusMinutes = 0): string {
  const at = new Date(Date.parse(`${slot}:00+03:30`) + plusMinutes * 60_000)
  return at.toISOString().replace(/[-:]|\.\d{3}/g, '')
}

/** The calendar file's lines, unfolded (RFC 5545), after checking its shape. */
function icsLines(text: string): string[] {
  expect(text.endsWith('\r\n'), 'CRLF line ends').toBe(true)
  const raw = text.slice(0, -2).split('\r\n')
  for (const line of raw) {
    expect(line).not.toContain('\n')
    expect(Buffer.byteLength(line, 'utf8'), line).toBeLessThanOrEqual(75)
  }
  const lines = text.slice(0, -2).replace(/\r\n /g, '').split('\r\n')
  const open: string[] = []
  for (const line of lines) {
    expect(line).toMatch(/^[A-Z-]+[:;]/)
    if (line.startsWith('BEGIN:')) open.push(line.slice(6))
    if (line.startsWith('END:')) expect(open.pop()).toBe(line.slice(4))
  }
  expect(open).toEqual([])
  return lines
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-102 (${lang}): two calendar controls, a Google link in universal time and a valid file, neither holding the patient; no other origin on load`, async ({
    page,
    clinic,
  }) => {
    const who = typed()
    const origins = new Set<string>()
    page.on('request', (r) => origins.add(new URL(r.url()).origin))
    const made = await bookOnPage(page, clinic, lang, who)
    giveBack(clinic, who)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(WORDS[lang].booked)
    await page.evaluate(() => document.fonts.ready)
    expect([...origins]).toEqual([clinic.base])
    expect(await page.locator('main').innerText()).not.toMatch(WORDS[lang].added)

    const google = page.getByRole('link', { name: WORDS[lang].google })
    const file = page.getByRole('link', { name: WORDS[lang].file })
    await expect(google).toBeVisible()
    await expect(file).toContainText(WORDS[lang].fileHint)
    expect(await file.innerText()).not.toMatch(/Android|اندروید/i)

    const address = (
      await page.getByRole('main').getByRole('definition').first().innerText()
    ).trim()
    const url = new URL(must(await google.getAttribute('href'), 'the Google link'))
    expect(url.origin).toBe('https://calendar.google.com')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('dates')).toBe(`${utcStamp(made.slot)}/${utcStamp(made.slot, 15)}`)
    expect(utcStamp(made.slot), 'a 19:15 Tehran visit is 15:45 UTC').toMatch(/T154500Z$/)
    expect(url.searchParams.has('ctz')).toBe(false)
    expect(url.searchParams.get('text')).toMatch(/فردوسی|Ferdousi/)
    expect(url.searchParams.get('location')).toBe(address)
    const details = must(url.searchParams.get('details'), 'the text')
    expect(latinDigits(details)).toContain(TIME)
    expect(latinDigits(details).replace(/[\s()-]/g, '')).toContain('22845812')

    const name = `visit-${made.slot.slice(0, 10)}.ics`
    await expect(file).toHaveAttribute('download', name)
    const answer = await page.request.get(must(await file.getAttribute('href'), 'the file'))
    expect(answer.status()).toBe(200)
    expect(answer.headers()['content-type']).toContain('text/calendar')
    expect(answer.headers()['content-disposition']).toContain(name)
    const lines = icsLines(await answer.text())
    for (const line of [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      `DTSTART:${utcStamp(made.slot)}`,
      `DTEND:${utcStamp(made.slot, 15)}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
    ])
      expect(lines).toContain(line)
    for (const key of ['PRODID:', 'UID:', 'DTSTAMP:', 'SUMMARY:', 'LOCATION:', 'DESCRIPTION:'])
      expect(
        lines.some((l) => l.startsWith(key)),
        key,
      ).toBe(true)

    const both = latinDigits(`${decodeURIComponent(url.search)}\n${lines.join('\n')}`).replace(
      /[\s+]/g,
      '',
    )
    for (const secret of [
      who.first,
      who.last,
      who.tel.slice(1),
      who.email,
      who.note,
      made.reason.replace(/\s/g, ''),
      made.reference,
    ])
      expect(both).not.toContain(secret)
  })
}
