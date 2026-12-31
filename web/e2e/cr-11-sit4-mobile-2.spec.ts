// Bugs cr-11-sit4-mobile-2-1 and -2-2 (DS-113, BA-146; DS-80), from the gallery: the visits that must
// change are the first card of the staff home, with the grid's gap to its neighbour; the users table
// says who each linked record is.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
const at = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const lang of LANGS) {
  test(`the page checks pass on the home (${lang})`, async ({ browser }) => {
    expect(await checkPage(browser, at(lang, 'admin-home-must-change'))).toEqual([])
  })
  test(`DS-113: the first card, reached first by keyboard, one gap from the next (${lang})`, async ({
    page,
    browserName,
  }) => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(at(lang, 'admin-home-must-change'))
      const card = page.locator('.cards .card').first()
      await expect(card).toHaveAccessibleName(
        lang === 'fa'
          ? '۲ نوبت باید تغییر کند چهارشنبه ۲۵ آذر · به بیمار تلفن بزنید'
          : '2 visits must change Wednesday 16 December · phone the patient',
      )
      await expect(card).toHaveAttribute('href', /2026-12-16/)
      const gap = await page.evaluate(() => {
        const [a, b] = [...document.querySelectorAll('.cards .card')].map((c) =>
          c.getBoundingClientRect(),
        )
        if (a === undefined || b === undefined) return null
        // under it in one column, beside it (either side) in several
        const between =
          b.top >= a.bottom ? b.top - a.bottom : Math.max(b.left - a.right, a.left - b.right)
        const grid = document.querySelector('.cards')
        return [between, grid === null ? 0 : parseFloat(getComputedStyle(grid).columnGap)]
      })
      // The grid's own gap, never less than 12 px (it was 0 between the line and the cards).
      expect(Math.round(gap?.[0] ?? 0), String(width)).toBe(gap?.[1])
      expect(gap?.[1]).toBeGreaterThanOrEqual(12)
      const count = await page.locator('main h1').evaluate((h) => {
        const all = [...document.querySelectorAll('main a')]
        return all.filter(
          (a) =>
            h.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING &&
            !a.closest('.cards') &&
            a.getClientRects().length > 0,
        ).length
      })
      expect(count, 'no line outside the grid').toBe(0)
    }
    await page.locator('main h1').evaluate((h) => {
      h.tabIndex = -1
      h.focus()
    })
    // Safari's engine goes to links with Option and Tab
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(page.locator('.cards .card').first()).toBeFocused()
  })
  test(`DS-80: each linked record: a link by name, who it is, the number (${lang})`, async ({
    page,
  }) => {
    await page.goto(at(lang, 'admin-users'))
    const [first, second] = lang === 'fa' ? ['خودش', 'پدر یا مادر'] : ['own record', 'parent']
    const cell = page.locator('td').filter({ has: page.locator('a[href*="/patients/42/"]') })
    await expect(cell.locator('p').first()).toContainText(`(${first})`)
    await expect(cell.locator('p').nth(1)).toContainText(`(${second})`)
    await expect(cell.getByRole('link').first()).not.toContainText(/[0-9۰-۹(]/)
  })
}
