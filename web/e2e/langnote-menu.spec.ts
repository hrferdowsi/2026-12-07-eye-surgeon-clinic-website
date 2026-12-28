// Bug cr-4-sit2-accessibility-1 (WCAG 2.2 2.4.11, scope success criterion 9; DS-33, DS-34): the
// language note lay over the opened menu's first link. While the menu is open the note is not
// shown; its state is untouched, so it shows again when the menu closes, and it still ends only by
// its close button or a language link.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const base = baseUrl('sample')

const CASES: { locale: string; home: string }[] = [
  { locale: 'en-GB', home: 'en' },
  { locale: 'ar-IQ', home: 'ar' },
  { locale: 'tg-TJ', home: 'tg' },
]
const SIZES = [
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]

for (const { locale, home } of CASES)
  for (const viewport of SIZES)
    test(`${locale} at ${String(viewport.width)}x${String(viewport.height)}: with the note showing, the opened menu's first link is not covered and its focus ring shows; the note is back when the menu closes`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ locale, viewport })
      const page = await context.newPage()
      await page.goto(`${base}/`, { waitUntil: 'load' })
      await expect(page.locator('html')).toHaveAttribute('lang', home)
      const note = page.locator('#langnote')
      await expect(note).toBeVisible()

      // Open the menu by keyboard, without closing the note.
      const summary = page.locator('details.menu > summary')
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('details.menu')).toHaveJSProperty('open', true)
      await page.keyboard.press('Tab')
      const first = page.locator('.menu__panel a').first()
      await expect(first).toBeFocused()

      const hit = await first.evaluate((a) => {
        const r = a.getBoundingClientRect()
        const y = r.top + r.height / 2
        // The start, the centre and the end of the link, as the bug's report measured.
        const points = [r.left + 4, r.left + r.width / 2, r.right - 4]
        const style = getComputedStyle(a)
        return {
          onLink: points.every((x) => {
            const at = document.elementFromPoint(x, y)
            return at !== null && (at === a || a.contains(at))
          }),
          ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
        }
      })
      expect(
        hit.onLink,
        'elementFromPoint at three points of the first link returns the link',
      ).toBe(true)
      expect(hit.ring, 'the focused link draws its focus ring').toBe(true)
      await expect(note).toBeHidden()

      // Close the menu (Escape on the summary is the browser's; a click on the summary is too).
      await summary.click()
      await expect(page.locator('details.menu')).toHaveJSProperty('open', false)
      await expect(note).toBeVisible()
      // Its state is untouched: the page still carries the class the note shows by.
      expect(
        await page.evaluate(() => document.documentElement.classList.contains('autolang')),
      ).toBe(true)
      await context.close()
    })
