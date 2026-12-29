// (cr-8 cycle 12) The web bugs of SIT rounds 5 and 6 in a browser, from the gallery, each a check
// that fails on the old code: the hours refill and its errors (cr-8-sit5-accessibility-1,
// cr-8-sit6-accessibility-1, -mobile-1), the long name on the link page (cr-8-sit5-regression-4),
// a row action's notice, place and problem (cr-8-sit5-accessibility-3, -mobile-3,
// -regression-2), a refused "go to date" (cr-8-sit5-accessibility-4), the move control's
// height (-accessibility-5) and the printed day list (-accessibility-6).
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const over = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('bugs cr-8-sit5-accessibility-1, cr-8-sit6-accessibility-1: only the refused doctor’s form is open; a summary link reaches its field', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'doctors-invalid'))
    await expect(page.locator('#h-3')).toHaveAttribute('open', '')
    await expect(page.locator('#h-2')).not.toHaveAttribute('open', '')
    await expect(page.locator('#h2-sat-o')).toHaveValue('16:00')
    await expect(page.locator('#h3-sat-o')).toHaveValue('25:99')
    // The summary takes focus; its first link moves to Saturday "From", which is described by
    // its own message.
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a').first().click()
    await expect(page.locator('#h3-sat-o')).toBeFocused()
    await expect(page.locator('#h3-sat-o')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#h3-sat-o-e')).toBeVisible()
  }
})

for (const width of [320, 360])
  test(`bug cr-8-sit5-regression-4, DS-52: no sideways scroll at ${String(width)} px with 200% text on the link page with a long name, and on the refused hours`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 })
    const wide: string[] = []
    for (const lang of LANGS)
      for (const id of [
        'link-long-name',
        'link-before-day',
        'doctors-invalid',
        'portal-staff-visits',
      ]) {
        await page.goto(gallery(lang, id))
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
          return document.fonts.ready
        })
        const px = await over(page)
        if (px > 0) wide.push(`${lang}/${id}: ${String(px)} px`)
      }
    expect(wide).toEqual([])
  })

test('bugs cr-8-sit5-accessibility-3, -mobile-3: after a row action the "Saved." status is shown, the place kept and focus on the row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    // The answer to the POST is a 303 to the day, whose page carries the one-shot notice; the
    // page starts without the notice.
    const url = gallery(lang, 'portal-staff-visits-saved')
    const words = lang === 'fa' ? 'انجام شد: ثبت شد.' : 'Done: Saved.'
    await page.route('**/staff/bookings/*/state/', (route) =>
      route.fulfill({ status: 303, headers: { location: url } }),
    )
    await page.goto(url)
    await page.evaluate(() => {
      const n = document.querySelector('main > [role=status]')
      if (n) n.outerHTML = ''
    })
    await expect(page.locator('main [role=status]')).toHaveCount(0)
    let gets = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && r.url() === url) gets += 1
    })
    await page.locator('li.visit').nth(2).locator('.v__sum').click()
    const button = page.locator('li.visit').nth(2).locator('.v--narrow button[type=submit]').first()
    await button.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => scrollY)
    expect(before).toBeGreaterThan(0)
    await button.click()
    await expect(page.locator('main [role=status]')).toHaveText(words)
    // One fetch of the answer, no second load that would lose the one-shot notice.
    expect(gets).toBe(1)
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(80)
    await expect(
      page.locator('li.visit').nth(2).locator('.v--narrow button[type=submit]').first(),
    ).toBeFocused()
    await page.unrouteAll()
  }
})

test('bug cr-8-sit5-regression-2: a refused check-in (409) shows why, not "Not saved"', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const problem = await (
      await page.request.get(gallery(lang, 'portal-staff-visits-problem'))
    ).text()
    await page.route('**/staff/bookings/*/check-in/', (route) =>
      route.fulfill({ status: 409, contentType: 'text/html', body: problem }),
    )
    await page.goto(gallery(lang, 'portal-staff-visits'))
    await page
      .locator('form[action*="/check-in/"] button')
      .filter({ visible: true })
      .first()
      .click()
    const alert = page.locator('main [role=alert]')
    await expect(alert).toBeFocused()
    await expect(alert).toContainText(
      lang === 'fa' ? 'این نوبت به پرونده‌ای وصل نیست' : 'not linked to a record',
    )
    await expect(page.locator('[data-js-notice]')).toHaveCount(0)
    await page.unrouteAll()
  }
})

test('bug cr-8-sit5-accessibility-4: a refused "go to date" puts focus on its summary', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-visits-go-invalid'))
    await expect(page.locator('main .errsum')).toBeFocused()
    await page.locator('main .errsum a').click()
    await expect(page.locator('#g-month')).toBeFocused()
  }
})

test('bugs cr-8-sit5-accessibility-5, -6: the move control is 44 px high; the date and doctor form is not printed', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-visits'))
    const visit = page.locator('.v--wide', { hasText: 'سارا نادری' })
    await visit.locator('.vmenu > summary').click()
    const box = await visit.locator('.move > summary').boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.vgo')).toBeHidden()
    await page.emulateMedia({ media: 'screen' })
  }
})
