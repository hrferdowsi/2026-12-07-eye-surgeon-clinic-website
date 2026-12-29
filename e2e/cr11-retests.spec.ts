// The bugs of build cycle 6 that had no test of their own on the Worker: cr-11-T121-regression-1
// (BA-14), cr-11-T37-techlead-1 (DS-52) and cr-8-audience-2-p3-1 (MK-47). The other three are held
// by cr11-phones (BA-95 fa, cr-11-T31-regression-1), cr8-admin-pages and cr8-c16 (BA-48,
// cr-11-T34-regression-1) and cr8-accounts (BA-44, DS-58, cr-11-T37-regression-1).
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  freeSlot,
  patientWithLogin,
  sideways,
  sql,
  uiSignIn,
} from './cr8-support.js'
import { fixtureMobile, pre, type AllLang } from './cr11-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** The booking page at step 2, with one of its free times chosen. */
async function bookingStepTwo(page: Page, path: string) {
  await page.goto(path)
  const slot = freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
}

/** A number in Iraq, built from the fixtures' range. */
const iraqi = () => {
  const own = fixtureMobile()
  return `+964 770 ${own.slice(-7, -4)} ${own.slice(-4)}`
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as AllLang[]) {
  test(`BA-14, BA-137 (${lang}): the tick about the country is there while the number is typed, and the first press below it lands (bug cr-11-T121-regression-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await bookingStepTwo(page, `${pre(lang)}/booking/`)
    const number = page.locator('#b-tel')
    const tick = page.locator('input[name="remember_country"]')
    await expect(tick).toBeHidden()
    await number.click()
    await number.pressSequentially(iraqi())
    // Still in the number field: the tick has its place before anything else is aimed at.
    await expect(number).toBeFocused()
    await expect(tick).toBeVisible()
    const no = page.locator('input[name="child"][value="no"]')
    await no.check()
    await expect(no).toBeChecked()
    await expect(number).not.toBeFocused()
  })
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-137 (${lang}): on the request page too the tick shows while the number is typed (bug cr-11-T121-regression-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${pre(lang)}/request/`)
    const number = page.locator('#r-tel')
    await number.click()
    await number.pressSequentially(iraqi())
    await expect(number).toBeFocused()
    await expect(page.locator('input[name="remember_country"]')).toBeVisible()
  })

  test(`DS-52 (${lang}): sign-up does not scroll sideways at 320 px with text at 200% (bug cr-11-T37-techlead-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${pre(lang)}/sign-up/`)
    expect(await sideways(page), 'at 100%').toBe(0)
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%'
      await document.fonts.ready
    })
    await expect(page.getByRole('banner')).toBeVisible()
    expect(await sideways(page), 'at 200%').toBe(0)
  })

  test(`MK-47 (${lang}): "Book this check-up" goes on to the times with the check-up chosen, and the visit is booked as one (bug cr-8-audience-2-p3-1)`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    const doc = await Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)
    const set = await doc.post(`/en/staff/patients/${String(p.id)}/path/next-step/`, {
      op: 'set',
      year: '2027',
      month: '1',
      day: '20',
    })
    expect(set.status(), 'the next check-up is set').toBe(303)
    await doc.close()

    const prefix = lang === 'en' ? '/en' : ''
    await page.setViewportSize({ width: 360, height: 640 })
    await uiSignIn(page, p.number, p.password, prefix)
    await page
      .getByRole('button', {
        name: lang === 'en' ? 'Book this check-up' : 'گرفتن نوبت این معاینه',
      })
      .click()
    // Step 2, not step 1 asking for a reason.
    await expect(page).toHaveURL(new RegExp(`${prefix}/portal/book/$`))
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('input[name="reason"][type="radio"]')).toHaveCount(0)
    await expect(page.locator('input[name="reason"]').first()).toHaveValue('post-op')
    await expect(page.locator('input[name="slot"]').first()).toBeAttached()
    expect(
      sql(`SELECT count(*) AS n FROM booking WHERE patient_id = ${String(p.id)}`)[0]?.n,
      'nothing is booked yet',
    ).toBe(0)
  })
}
