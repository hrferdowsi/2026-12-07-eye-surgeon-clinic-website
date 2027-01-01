// cr-8 (R52, BA-41): the daily sign-up ceiling. It is for the whole site, so it is filled on a
// server of this worker's own (cr7-support.ts) and no other spec is refused. Worker only.
import type { Page } from '@playwright/test'
import { expect, test } from './cr7-support.js'
import { clientAddress, mobile, q, word } from './cr8-support.js'

async function signUp(page: Page, last: string) {
  await page.goto('/sign-up/')
  await page.getByLabel('نام', { exact: true }).fill('Sample')
  await page.getByLabel('نام خانوادگی', { exact: true }).fill(last)
  await page.getByLabel('شماره', { exact: true }).fill(mobile())
  await page.getByLabel('با این شیوهٔ نگهداری اطلاعاتم موافقم.').check()
  await page.getByRole('button', { name: 'ساختن حساب' }).click()
}

test('BA-41, R52: past the daily sign-up ceiling the page says to phone the office and makes no account', async ({
  page,
  clinic,
}) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  // 39 of the day's 40 places are taken (config/site.yaml, portal.signup_daily_ceiling), on the
  // run's fixed day. The server is shared with the other specs of this worker, so every attempt
  // written from here on is removed again: the day never ends under the fixed clock, and the
  // ceiling would stay full for them.
  const mark = Number(clinic.sql('SELECT COALESCE(MAX(id), 0) AS id FROM attempt')[0]?.id)
  const taken = Number(
    clinic.sql(
      `SELECT count(*) AS n FROM attempt WHERE kind = 'signup' AND subject = 'day|2026-12-12'`,
    )[0]?.n,
  )
  try {
    clinic.sql(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${String(39 - taken)})
       INSERT INTO attempt (kind, subject, at) SELECT 'signup', 'day|2026-12-12', 1797049800 FROM n`,
    )
    await signUp(page, word())
    await expect(page.locator('[data-otp]'), 'the fortieth of the day').toBeVisible()
    const refused = word()
    await signUp(page, refused)
    await expect(page.getByRole('alert')).toContainText('با مطب تماس بگیرید')
    await expect(page.getByRole('alert').locator('a[href^="tel:"]')).toBeVisible()
    await expect(page.locator('[data-otp]')).toHaveCount(0)
    expect(clinic.sql(`SELECT id FROM patient WHERE last_name = ${q(refused)}`)).toEqual([])
  } finally {
    clinic.sql(`DELETE FROM attempt WHERE id > ${String(mark)}`)
  }
})
