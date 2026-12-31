// cr-11: tests that stay for bugs whose fix came with #239 and had none on the built Worker or in
// a browser: cr-11-sit3-functional-3 (MK-93) and cr-11-T141-regression-2 (R33a, DS-168).
// The other bugs of that list are held already: cr-11-sit2-functional-3-01 and -3-02 by
// web/e2e/cr-11-messaging.spec.ts, -3-03 by backend/worker/test/cr11-sit2-links.test.ts,
// cr-11-sit3-functional-1 by web/e2e/cr-11-c7-month.spec.ts and -5 by web/e2e/combo.spec.ts.
import { expect, test } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  clientAddress,
  loginIdOf,
  newStaff,
  sql,
  uiSignIn,
} from './cr8-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

// ---------------------------------------------------------------- whose hours were saved

const OWN = {
  '': { save: 'ثبت', said: 'ساعت کار هفتگی ثبت شد.' },
  '/en': { save: 'Save', said: 'Your weekly hours are saved.' },
} as const

for (const prefix of ['', '/en'] as const) {
  const lang = prefix === '' ? 'fa' : 'en'

  test(`MK-93 (${lang}): a doctor who saves their own weekly hours is told "your weekly hours" (bug cr-11-sit3-functional-3)`, async ({
    page,
  }) => {
    // A doctor of the test's own, with a calendar no other spec reads.
    const staff = await newStaff('doctor')
    await staff.actor.close()
    const id = Number(
      sql(`SELECT id FROM doctor WHERE login_id = ${String(loginIdOf(staff.email))}`)[0]?.id,
    )
    sql(
      `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes) VALUES (${String(id)}, 'mon', '10:00', '11:00', 30)`,
    )
    try {
      await uiSignIn(page, staff.email, staff.password, prefix)
      await expect(page).toHaveURL(`${BASE}${prefix}/staff/`)
      await page.goto(`${prefix}/staff/doctors/${String(id)}/hours/`)
      await page.getByRole('main').getByRole('button', { name: OWN[prefix].save }).click()
      await expect(
        page.getByRole('main').getByRole('status').filter({ hasText: OWN[prefix].said }),
      ).toBeVisible()
    } finally {
      sql(`DELETE FROM doctor_hours WHERE doctor_id = ${String(id)}`)
      sql(`UPDATE doctor SET active = 0, login_id = NULL WHERE id = ${String(id)}`)
    }
  })
}

// ---------------------------------------------------------------- the last month of working days

// The server's day is 12 December 2026, so staff reach 12 December 2027 (R33a).
const LAST_DAY = '2027-12-12'
// The last month of each calendar: Azar 1406 and December 2027. Both run past that day.
const LAST_MONTH = { '': '2027-11-22', '/en': '2027-12-01' } as const

for (const prefix of ['', '/en'] as const) {
  const lang = prefix === '' ? 'fa' : 'en'

  test(`R33a, DS-168 (${lang}): in the last month of the working days no day past twelve months is a link (bug cr-11-T141-regression-2)`, async ({
    page,
  }) => {
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
    await expect(page).toHaveURL(`${BASE}${prefix}/staff/`)
    const shown = await page.goto(`${prefix}/staff/closures/${LAST_MONTH[prefix]}/office/`)
    expect(shown?.status()).toBe(200)

    // The links of single days: each leads to closing or opening that day.
    const day = /\/staff\/closures\/(\d{4}-\d{2}-\d{2})\/office\/(close|open)\//
    const hrefs = await page
      .getByRole('main')
      .getByRole('link')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))
    const days = hrefs.flatMap((href) => {
      const found = day.exec(href)
      return found === null ? [] : [{ href, date: found[1] ?? '' }]
    })
    expect(days.length, 'the days up to the last one are links').toBeGreaterThan(0)
    expect(
      days.filter((d) => d.date > LAST_DAY).map((d) => d.date),
      'days past the last one',
    ).toEqual([])
    // And what is linked opens: the latest of them is the page that closes or opens it.
    const latest = days.reduce((a, b) => (a.date > b.date ? a : b))
    expect((await page.goto(latest.href))?.status(), latest.href).toBe(200)
  })
}
