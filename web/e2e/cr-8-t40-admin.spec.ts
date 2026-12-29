// (cr-8-T40 part 1) The admin's pages in a browser, from the gallery: the users table's region is
// reached by Tab and scrolls by keyboard (DS-80); refused forms move focus to their summary and
// its links reach the fields; no sideways scroll of the page at 360 px with 200% text (DS-52).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T40, DS-80: the users table region takes focus and scrolls sideways by keyboard at 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-users'))
    const region = page.getByRole('region', { name: lang === 'fa' ? /کاربر از/ : /users/ })
    await region.focus()
    await expect(region).toBeFocused()
    const before = await region.evaluate((el) => el.scrollLeft)
    await page.keyboard.press(lang === 'fa' ? 'ArrowLeft' : 'ArrowRight')
    await page.keyboard.press(lang === 'fa' ? 'ArrowLeft' : 'ArrowRight')
    await expect
      .poll(async () => Math.abs((await region.evaluate((el) => el.scrollLeft)) - before))
      .toBeGreaterThan(0)
  }
})

test('cr-8-T40: refused admin forms put focus on their summary, whose links reach the fields', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-new-user-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a[href="#nu-email"]').click()
    await expect(page.locator('#nu-email')).toBeFocused()
    await page.goto(gallery(lang, 'admin-profile-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a[href="#as-reason"]').click()
    await expect(page.locator('#as-reason')).toBeFocused()
    await page.goto(gallery(lang, 'admin-new-user-taken'))
    await expect(page.locator('main [role=alert]')).toBeFocused()
  }
})

test('cr-8-T40, DS-52: no sideways scroll of the page at 360 px with 200% text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'admin-home',
      'admin-users',
      'admin-users-refused',
      'admin-new-user',
      'admin-new-user-refused',
      'admin-act',
      'admin-act-found',
      'admin-act-refused',
      'admin-profile',
      'admin-profile-refused',
      'admin-profile-closed',
      'assistant-home',
      'doctor-home',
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
