// (cr-11-T178, DS-203) `font-display: optional`: a font that is late on the first load is not drawn on
// that page, and the files a page does not preload (the Latin digits of Arabic and Tajik pages) often
// are. A test that measures text in the site's own font loads the page, waits for its fonts, which
// are in the cache then, and loads it again. A page with `page.route` has no cache.
import type { Page } from '@playwright/test'

export async function gotoInWebFont(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
}
