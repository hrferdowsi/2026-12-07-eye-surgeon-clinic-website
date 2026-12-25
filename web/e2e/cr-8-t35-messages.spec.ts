// (cr-8-T35) The Messages section and one thread in a browser, from the gallery: a refused form
// moves focus to its summary and its links reach the fields (design-spec "Accessibility"); the
// new message opens by keyboard; no sideways scroll at 360 px with 200% text (DS-52).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T35: refused forms put focus on their summary, whose links reach the fields', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-messages-refused'))
    const summary = page.locator('.errsum')
    await expect(summary).toBeFocused()
    await summary.locator('a[href="#nm-to"]').click()
    await expect(page.locator('#nm-to')).toBeFocused()
    await page.goto(gallery(lang, 'staff-thread-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a').first().click()
    await expect(page.locator('#th-text')).toBeFocused()
  }
})

test('cr-8-T35, S55: "New message to a colleague" opens by keyboard and its box is described by its who-sees line', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-messages'))
    const opener = page.locator('details.more > summary').last()
    await opener.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#nm-to')).toBeVisible()
    const described = await page.locator('#nm-text').getAttribute('aria-describedby')
    expect(described?.split(' ')).toContain('nm-sees')
  }
})

test('cr-8-T35, DS-52: no sideways scroll at 360 px with 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'staff-messages',
      'staff-messages-refused',
      'staff-thread',
      'record-messages-counts',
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
