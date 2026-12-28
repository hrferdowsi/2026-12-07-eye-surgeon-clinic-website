// cr-11-T31: the states of "Request a call" (BA-97) and of the optometrist's calendar (BA-99) that
// need a diary of their own, on a private Worker (cr7-support.ts). Each test puts back what it sets.
import { expect, test } from './cr7-support.js'
import { mobile, q, uiSignIn, visitor, word } from './cr8-support.js'
import { must } from './cr2-support.js'
import { pre } from './cr11-support.js'

const CALL = { fa: 'درخواست تماس', en: 'Request a call' } as const

test('BA-97: with no free time in 45 days, and with booking paused, "Request a call" is the booking page’s main action', async ({
  page,
  clinic,
}) => {
  const main = () => page.locator('main a.btn:not(.btn--line)').first()
  const nothingFree = () =>
    clinic.sql(
      `INSERT INTO closure (starts_at, ends_at, note, created_at)
         VALUES (unixepoch('2026-12-11 00:00:00'), unixepoch('2027-03-01 00:00:00'), 'cr11-request', 0)`,
    )
  nothingFree()
  try {
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(`${pre(lang)}/booking/`)
      await expect(page.locator('input[name="slot"]:not([disabled])')).toHaveCount(0)
      await expect(main()).toHaveText(CALL[lang])
      await expect(main()).toHaveAttribute('href', `${pre(lang)}/request/`)
    }
  } finally {
    clinic.sql(`DELETE FROM closure WHERE note = 'cr11-request'`)
  }
  // Paused: the day's web bookings are used up (R26a, 24 a day in config/site.yaml).
  clinic.sql(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
       INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child, reason, lang, source, status, created_at)
       SELECT CAST(77000000 + i AS TEXT), 'cr11paused' || i, 1700000000 + i * 3600, 1700000900 + i * 3600,
              'Sample Paused', '+989120000099', 0, 'orbit', 'fa', 'web', 'booked', unixepoch('2026-12-12 04:00:00')
       FROM n`,
  )
  try {
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(`${pre(lang)}/booking/`)
      await expect(main()).toHaveText(CALL[lang])
      await expect(main()).toHaveAttribute('href', `${pre(lang)}/request/`)
    }
  } finally {
    clinic.sql(`DELETE FROM booking WHERE view_key LIKE 'cr11paused%'`)
  }
})

test('BA-99: with no hours for the optometrist, that choice shows the office’s number and the call link and no time', async ({
  page,
}) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(`${pre(lang)}/booking/routine/`)
    await expect(page.locator('input[name="slot"]')).toHaveCount(0)
    const main = page.locator('main')
    await expect(main.locator('a[href="tel:+982122845812"]:visible').first()).toBeVisible()
    await expect(main.locator(`a[href="${pre(lang)}/request/optometrist/"]`)).toHaveText(CALL[lang])
  }
})

test('BA-99: the optometrist’s page shows his times only and asks for no reason; 16:00 books with each, and the office’s list names him', async ({
  page,
  clinic,
}) => {
  // The optometrist sits on Monday afternoons here, so that 16:00 is a time of both.
  clinic.sql(`INSERT INTO doctor (id, title, name_fa, name_en, active, created_at)
     VALUES (9, 'optometrist', 'بینایی‌سنج نمونه', 'Sample Optometrist', 1, 0)`)
  clinic.sql(
    `INSERT INTO doctor_hours (id, doctor_id, weekday, opens, closes, slot_minutes)
     VALUES (900, 9, 'mon', '16:00', '18:00', 30)`,
  )
  const account = clinic.addStaff(`desk${word().toLowerCase()}`)
  try {
    await page.context().setExtraHTTPHeaders(visitor().extraHTTPHeaders)
    for (const [calendar, path] of [
      ['doctor', '/en/booking/'],
      ['optometrist', '/en/booking/routine/'],
    ] as const) {
      await page.goto(path)
      if (calendar === 'optometrist')
        await expect(page.locator('input[type="radio"][name="reason"]')).toHaveCount(0)
      // Monday 28 December: the same day and time with each of the two.
      const slot = '2026-12-28T16:00'
      const label = page.locator(`label.slot:has(input[value="${slot}"])`)
      while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
      await label.click()
      const next = page.locator('[data-continue]')
      if (await next.isVisible()) await next.click()
      const last = `Seen${word()}`
      const tel = mobile()
      await page.locator('#b-first').fill('Sample')
      await page.locator('#b-last').fill(last)
      await page.locator('#b-tel').fill(tel)
      await page.locator('input[name="child"][value="no"]').check()
      if (calendar === 'doctor') await page.locator('input[name="reason"][value="orbit"]').check()
      await page.locator('#b-consent').check()
      await page.locator('[data-form-region="booking"] button[type="submit"]').click()
      await expect(page).toHaveURL(/\/booking\/done\//)
      if (calendar === 'doctor') continue

      const named = 'Sample Optometrist'
      // The confirmation, the check page and the calendar file name no one yet (cr-11-T20, T25, T26).
      const [row] = clinic.sql(`SELECT reference FROM booking WHERE last_name = ${q(last)}`)
      const reference = String(must(row, 'the booking').reference)
      await page.goto('/en/check/')
      await page.locator('#c-ref').fill(reference)
      await page.locator('#c-tel').fill(tel)
      await page.locator('main form button[type="submit"]').click()
      await expect(page.locator('#c-ref')).toHaveCount(0)
      await uiSignIn(page, account.user, account.password, '/en')
      await page.goto(`/en/staff/day/${slot.slice(0, 10)}/`)
      const main = page.locator('main')
      await expect(main).toContainText(`Sample ${last}`)
      await expect(main).toContainText(`Doctor: ${named}`)
    }
  } finally {
    clinic.sql(`DELETE FROM booking`)
    clinic.sql(`DELETE FROM doctor WHERE id = 9`)
  }
})
