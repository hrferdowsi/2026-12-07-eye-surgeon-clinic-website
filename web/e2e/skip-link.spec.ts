// Bug cr-3-sit1-accessibility-1 (WCAG 2.2 1.4.4; design-spec, Accessibility, "Zoom, reflow and
// enlarged text", DS-26). The skip link was hidden a fixed 80 px above the page. With the text at
// 200% it wraps and grows taller than that (149 px in Arabic), so its bottom edge lay over the
// header and took the clicks meant for the menu button, the language switch (since cr-10 the
// language control) and the name. It is
// now hidden by its own height, so no length of text can bring it into the page until it has focus.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const PAGES = [
  { lang: 'ar', path: '/ar/strabismus/' },
  { lang: 'en', path: '/en/' },
  { lang: 'tg', path: '/tg/' },
] as const

const CONTROLS = {
  menu: '.top .menu > summary',
  // (cr-10, DS-94, DS-97) in the header's row on the home page, in the strip above it elsewhere
  language: '.lang > summary',
  signin: '.top__signin',
  brand: '.top .brand',
} as const

for (const { lang, path } of PAGES) {
  test(`bug cr-3-sit1-accessibility-1, WCAG 1.4.4: at 320 px with text at 200% the hidden skip link covers no header control, and shows whole on Tab (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto(`${baseUrl('sample')}${path}`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })

    for (const [name, selector] of Object.entries(CONTROLS)) {
      const hit = await page
        .locator(selector)
        .first()
        .evaluate((el) => {
          const box = el.getBoundingClientRect()
          const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
          return top?.closest('a.skip') ? 'a.skip' : (top?.tagName ?? 'nothing')
        })
      expect(hit, `${name} control`).not.toBe('a.skip')
    }

    await page.keyboard.press('Tab')
    const skip = page.locator('a.skip')
    await expect(skip).toBeFocused()
    const inside = await skip.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const vw = document.documentElement.clientWidth
      return {
        top: r.top,
        left: r.left,
        right: r.right,
        bottom: r.bottom,
        fits: r.top >= 0 && r.left >= 0 && r.right <= vw && r.bottom <= window.innerHeight,
      }
    })
    expect(inside.fits, JSON.stringify(inside)).toBe(true)

    // Focus leaves the link, it hides again, and a click on the menu button opens the menu
    // (Playwright's click fails if another element would take it).
    await skip.evaluate((el) => {
      el.blur()
    })
    const menu = page.locator('.top .menu')
    await page.locator(CONTROLS.menu).click({ timeout: 5_000 })
    await expect(menu).toHaveAttribute('open', '')
  })
}
