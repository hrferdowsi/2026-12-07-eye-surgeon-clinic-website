// (cr-11-T61, DS-203) The site's fonts are `font-display: optional`: a page whose font was not there
// at its first paint keeps the phone's own for as long as it is open. A test that measures widths in
// the site's font therefore loads the page, waits for the fonts, and loads it again: the second
// load has the font from the browser's store. Only for pages reached by GET; a page that answered a
// form is not loaded again (the pages before it have stored the font already).
import type { Page } from '@playwright/test'

const fontsReady = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined))

/** Loads the page that is open once more, in the site's font. */
export async function reloadInSiteFont(page: Page): Promise<void> {
  await fontsReady(page)
  await page.reload()
  await fontsReady(page)
}

/** Opens a page in the site's font. */
export async function gotoInSiteFont(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await reloadInSiteFont(page)
}
