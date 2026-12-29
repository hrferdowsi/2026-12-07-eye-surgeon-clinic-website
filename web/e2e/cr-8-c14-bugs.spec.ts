// (cr-8 cycle 14) The web bugs of SIT round 8 in a browser, from the gallery, each a check that
// fails on the old code: a row action on "Today"'s address (cr-8-sit5-accessibility-3,
// -mobile-3) and step 2 without step 1's lines (cr-8-sit8-mobile-3). (cr-11-T18) State 17 and what
// was carried from it are gone: whom to see is chosen before the times (DS-106).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('bugs cr-8-sit5-accessibility-3, -mobile-3: on "Today"’s address a redirect to the dated day is the same page: "Saved." shows and the place is kept', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    // The list is opened at one address and names another as its dated one, as /staff/day/ and
    // /staff/day/{today}/ are; the 303 goes to the dated one, whose page holds the notice.
    const target = gallery(lang, 'portal-staff-visits-saved')
    await page.route('**/staff/bookings/*/state/', (route) =>
      route.fulfill({ status: 303, headers: { location: target } }),
    )
    await page.goto(gallery(lang, 'portal-staff-visits'))
    await expect(page.locator('main [role=status]')).toHaveCount(0)
    const dated = new URL(target).pathname
    await page.locator('[data-page-path]').evaluate((el, path) => {
      el.setAttribute('data-page-path', path)
    }, dated)
    let gets = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && new URL(r.url()).pathname === dated) gets += 1
    })
    await page.locator('li.visit').nth(2).locator('.v__sum').click()
    const button = page.locator('li.visit').nth(2).locator('.v--narrow button[type=submit]').first()
    await button.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => scrollY)
    expect(before).toBeGreaterThan(0)
    await button.click()
    await expect(page.locator('main [role=status]')).toHaveText(
      lang === 'fa' ? 'انجام شد: ثبت شد.' : 'Done: Saved.',
    )
    // One fetch of the answer and no second load, which would lose a one-shot notice.
    expect(gets).toBe(1)
    expect(new URL(page.url()).pathname).toBe(dated)
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(80)
    await expect(
      page.locator('li.visit').nth(2).locator('.v--narrow button[type=submit]').first(),
    ).toBeFocused()
    await page.unrouteAll()
  }
})

test('bug cr-8-sit8-mobile-3: step 2 hides the sign-in lines and the next free time; the new-patient line has space under it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    const space = await page
      .locator('.known--new')
      .evaluate((el) => parseFloat(getComputedStyle(el).marginBlockEnd))
    expect(space).toBeGreaterThanOrEqual(12)
    await page.locator('.next-free .btn').click()
    await expect(page.locator('#details-h')).toBeFocused()
    await expect(page.locator('.known').first()).toBeHidden()
    await expect(page.locator('.known--new')).toBeHidden()
    await expect(page.locator('.next-free')).toBeHidden()
    await page.locator('[data-change]').click()
    await expect(page.locator('.known').first()).toBeVisible()
    await expect(page.locator('.next-free')).toBeVisible()
  }
})

test('cr-8 cycle 14, DS-52: no sideways scroll at 360 px with 200% text on the changed booking states and the day list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'booking-routine-none',
      'booking-routine-refused',
      'booking-routine-refused-phone',
      'portal-staff-visits-saved',
    ]) {
      await page.goto(gallery(lang, id))
      const px = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      if (px > 0) wide.push(`${lang}/${id}: ${String(px)} px`)
    }
  expect(wide).toEqual([])
})
