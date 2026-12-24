// (cr-8 cycle 13) The web bugs of SIT round 7 in a browser, from the gallery, each a check that
// fails on the old code: the one-time password page after "Make an account for the patient"
// (cr-8-sit7-accessibility-1), focus on the patient pages (cr-8-sit7-accessibility-2,
// -regression-1, -mobile-1) and on the record's account forms (-accessibility-3, -4), and the
// birth date row at 360 px (-mobile-4).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const js of [true, false])
  test.describe(`script ${js ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: js })
    test('bug cr-8-sit7-accessibility-1 (R66, R51): "Make an account for the patient" shows the one-time password page', async ({
      page,
      request,
    }) => {
      for (const lang of LANGS) {
        // The POST answers 200 with the one-time password page (openapi 1.15.0, own_login).
        const otp = await (await request.get(gallery(lang, 'portal-otp-desk'))).text()
        await page.route('**/staff/patients/*/links/', (route) =>
          route.request().method() === 'POST'
            ? route.fulfill({ status: 200, contentType: 'text/html', body: otp })
            : route.continue(),
        )
        await page.goto(gallery(lang, 'record-links-none'))
        const own = page.getByRole('button', {
          name: lang === 'fa' ? 'ساختن حساب برای خود بیمار' : 'Make an account for the patient',
        })
        await own.click()
        await page.waitForLoadState('load')
        await expect(page.locator('[data-js-notice]')).toHaveCount(0)
        await expect(page.locator('main')).not.toContainText(
          lang === 'fa' ? 'ثبت نشد' : 'Not saved',
        )
        await expect(page.locator('h1')).toHaveText(
          lang === 'fa' ? /رمز یک‌بارمصرف/ : /one-time password/i,
        )
        await page.unroute('**/staff/patients/*/links/')
      }
    })
  })

test('bugs cr-8-sit7-accessibility-2, -regression-1, -mobile-1 (WCAG 3.3.1): a patient page moves focus to its summary or heading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  for (const lang of LANGS) {
    for (const id of ['portal-patient-add-refused', 'portal-patient-change-refused']) {
      await page.goto(gallery(lang, id))
      const summary = page.locator('.errsum')
      await expect(summary).toBeFocused()
      await expect(summary).toBeInViewport()
    }
    await page.goto(gallery(lang, 'portal-patient-cancel'))
    await expect(page.locator('h1')).toBeFocused()
  }
})

test('bugs cr-8-sit7-accessibility-3, -4, -mobile-1 (WCAG 3.3.1): the record’s refused account forms move focus to their summary', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-links-tick-one'))
    const tick = page.locator('.errsum')
    await expect(tick).toBeFocused()
    await expect(tick).toBeInViewport()
    await tick.locator('a').click()
    await expect(page.locator('#issue-42-checked')).toBeFocused()

    await page.goto(gallery(lang, 'record-links-unknown'))
    const sum = page.locator('.errsum')
    await expect(sum).toBeFocused()
    await expect(page.locator('#l-login')).toHaveValue('9999999')
    await expect(page.locator('#l-login-e')).toHaveText(
      lang === 'fa'
        ? 'هیچ حساب بیماری این شمارهٔ پرونده یا ایمیل را ندارد.'
        : 'No patient account has this number or email.',
    )
    await sum.locator('a').click()
    await expect(page.locator('#l-login')).toBeFocused()
  }
})

test('bug cr-8-sit7-mobile-4: day, month and year of birth on one row at 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-patient-add'))
    const tops = await page
      .locator('.date3 > .field')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(tops).toHaveLength(3)
    expect(new Set(tops).size).toBe(1)
  }
})
