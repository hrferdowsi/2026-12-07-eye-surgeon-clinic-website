// cr-4-sit2-accessibility-1 (WCAG 2.2 2.4.11, success criterion 9, DS-33, DS-34): while the language note shows,
// opening the menu must not leave its first link under the note. The fix hides the note while the menu is open
// (`.menu[open] ~ .langnote`); closing the menu brings the note back, because only its own close button or a
// language link ends it (DS-33).
import { expect, test } from '@playwright/test'
import { menuButton, menuPanel, must, openMenu, visitor } from './cr4-support.js'

const LOCALES = [
  { lang: 'en', locale: 'en-GB' },
  { lang: 'ar', locale: 'ar-IQ' },
  { lang: 'tg', locale: 'tg-TJ' },
] as const

for (const { lang, locale } of LOCALES) {
  for (const width of [320, 360, 768, 1280]) {
    test(`cr-4-sit2-accessibility-1, DS-33, DS-34 (${lang}, ${String(width)} px): with the note showing, the opened menu's first link is not covered, can be reached by Tab and clicked, and the note is back when the menu closes`, async ({
      browser,
      baseURL,
    }) => {
      const ctx = await visitor(browser, baseURL, {
        languages: [locale],
        viewport: { width, height: 800 },
      })
      try {
        const page = await ctx.newPage()
        await page.goto('/')
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        const note = page.locator('#langnote')
        await expect(note).toBeVisible()
        await openMenu(page)
        const first = menuPanel(page).getByRole('link').first()
        await expect(first).toBeVisible()
        // Three points of the link are the link itself (nothing lies over it).
        const box = must(await first.boundingBox(), 'first link box')
        const hits = await page.evaluate(
          ([x, y, w, h]) =>
            [0.2, 0.5, 0.8].map((f) => {
              const el = document.elementFromPoint(
                Number(x) + Number(w) * f,
                Number(y) + Number(h) / 2,
              )
              return el?.closest('a')?.getAttribute('href') ?? el?.tagName ?? 'nothing'
            }),
          [box.x, box.y, box.width, box.height],
        )
        const href = must(await first.getAttribute('href'), 'first link href')
        expect(hits).toEqual([href, href, href])
        // Keyboard: Tab from the button lands on the first link, which stays in view.
        await menuButton(page).focus()
        await page.keyboard.press('Tab')
        await expect(first).toBeFocused()
        // Closing the menu: the note is shown again; it has not been dismissed.
        await menuButton(page).click()
        await expect(menuPanel(page)).toBeHidden()
        await expect(note).toBeVisible()
      } finally {
        await ctx.close()
      }
    })
  }
}
