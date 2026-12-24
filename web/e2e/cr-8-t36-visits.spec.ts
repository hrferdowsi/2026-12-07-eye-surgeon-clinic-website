// (cr-8-T36) The visits section, the pathway and the check-ups due in a browser, from the
// gallery: refused forms move focus to their summary and its links reach the fields (design-spec
// "Accessibility"); a visit's payment form opens by keyboard; no sideways scroll at 360 px with
// 200% text (DS-52).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T36: refused payment and stage forms put focus on their summary, whose links reach the fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-visits-refused'))
    const pay = page.locator('.errsum')
    await expect(pay).toBeFocused()
    await pay.locator('a').first().click()
    await expect(page.locator('[id$="-amount"][aria-invalid=true]')).toBeFocused()
    await page.goto(gallery(lang, 'record-path-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a[href="#sp-place"]').click()
    await expect(page.locator('#sp-place')).toBeFocused()
    await page.goto(gallery(lang, 'record-visits-not-checked-in'))
    await expect(page.locator('main [role=alert]')).toBeFocused()
  }
})

test('cr-8-T36, DS-77: a visit’s payment form opens by keyboard', async ({ page }) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-visits'))
    const opener = page.locator('li.row details.more > summary').first()
    await opener.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('li.row details.more[open] input[name=amount]').first()).toBeVisible()
  }
})

test('cr-8-T36, DS-52: no sideways scroll at 360 px with 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'record-visits',
      'record-visits-doctor',
      'record-visits-refused',
      'record-path',
      'record-path-refused',
      'staff-follow-ups',
    ]) {
      await page.goto(gallery(lang, id))
      const px = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        document.querySelectorAll('details').forEach((d) => {
          d.open = true
        })
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      if (px > 0) wide.push(`${lang}/${id}: ${String(px)} px`)
    }
  expect(wide).toEqual([])
})
