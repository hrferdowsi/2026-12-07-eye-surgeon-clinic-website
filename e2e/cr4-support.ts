// Shared helpers for the cr-4 specs (cr-4-T16, first round): the language list, the menu, the hours line.
import { expect, type Page } from '@playwright/test'
import { CLANGS, lp, type CLang } from './cr3-support.js'
import { must } from './cr2-support.js'

export { CLANGS, lp, must }
export type { CLang }

/** DS-32: the names of the four languages, each in its own script, in this order. */
export const LANG_NAMES: Record<CLang, string> = {
  fa: 'فارسی',
  en: 'English',
  ar: 'العربية',
  tg: 'Тоҷикӣ',
}
export const LANG_DIR: Record<CLang, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr', ar: 'rtl', tg: 'ltr' }

/** The viewports DS-32 names. */
export const LIST_WIDTHS = [320, 360, 768, 1280] as const

/** The menu button of the header. */
export const menuButton = (page: Page) => page.locator('header details.menu > summary')
export const menuDetails = (page: Page) => page.locator('header details.menu')
export const menuPanel = (page: Page) => page.locator('header details.menu nav')

export async function isMenuOpen(page: Page): Promise<boolean> {
  return menuDetails(page).evaluate((d) => (d as HTMLDetailsElement).open)
}

export async function openMenu(page: Page) {
  await menuButton(page).click()
  await expect(menuPanel(page)).toBeVisible()
}

/** The language links of the page, in the order the page lists them. */
export const langLinks = (page: Page) => page.locator('nav.langs a')

/** The languages a page says it exists in (its `hreflang` alternates, without x-default), mapped to paths. */
export async function alternates(page: Page): Promise<Partial<Record<CLang, string>>> {
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [
      l.getAttribute('hreflang') ?? '',
      l.getAttribute('href') ?? '',
    ]),
  )
  const out: Partial<Record<CLang, string>> = {}
  for (const [code, href] of rows) {
    if (code === 'fa' || code === 'en' || code === 'ar' || code === 'tg')
      out[code] = new URL(must(href, 'an alternate href')).pathname
  }
  return out
}

/** Whole pixels of a box, or fail. */
export async function box(loc: ReturnType<Page['locator']>, what: string) {
  return must(await loc.boundingBox(), what)
}
