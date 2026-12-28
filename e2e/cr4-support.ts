// Shared helpers for the cr-4 specs (cr-4-T16, first round): the language list, the menu, the hours line.
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { CLANGS, homeOf, lp, type CLang } from './cr3-support.js'
import { must } from './cr2-support.js'

export { CLANGS, homeOf, lp, must }
export type { CLang }

/** DS-94: the names of the four languages, each in its own script, in this order. */
export const LANG_NAMES: Record<CLang, string> = {
  fa: 'فارسی',
  en: 'English',
  ar: 'العربية',
  tg: 'Тоҷикӣ',
}
export const LANG_DIR: Record<CLang, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr', ar: 'rtl', tg: 'ltr' }

/** The viewports DS-94 names. */
export const LIST_WIDTHS = [320, 375, 768, 1024, 1280, 1920] as const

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

/** cr-10-1 (DS-94): the language control, its panel's links in the order the page lists them. */
export const langControl = (page: Page) => page.locator('details.lang > summary')
export const langLinks = (page: Page) => page.locator('details.lang .lang__panel a')

export async function openLangs(page: Page) {
  await langControl(page).click()
  await expect(langLinks(page).first()).toBeVisible()
  // The panel's 140 ms entrance moves it by fractions of a pixel: measure it at rest.
  await page.locator('.lang__panel').evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished))
  })
}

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

// ---------------------------------------------------------------------------------------------
// cr-4-T7 / cr-4-T8 (second round): a visitor whose browser sends a given language list.
// ---------------------------------------------------------------------------------------------

export interface Visitor {
  /** The languages the browser reports (navigator.languages), in order. Default: the config's locale. */
  languages?: string[]
  /** Values for localStorage `lang` already in the browser before the first visit. */
  storedLang?: string
  userAgent?: string
  javaScriptEnabled?: boolean
  viewport?: { width: number; height: number }
}

/** A fresh browser profile for one visitor (own cookies, storage and cache), as a real person's first visit. */
export async function visitor(
  browser: Browser,
  baseURL: string | undefined,
  v: Visitor = {},
): Promise<BrowserContext> {
  const base = must(baseURL, 'baseURL')
  const ctx = await browser.newContext({
    baseURL: base,
    locale: v.languages?.[0] ?? 'fa',
    ...(v.userAgent === undefined ? {} : { userAgent: v.userAgent }),
    ...(v.javaScriptEnabled === undefined ? {} : { javaScriptEnabled: v.javaScriptEnabled }),
    ...(v.viewport === undefined ? {} : { viewport: v.viewport }),
    ...(v.storedLang === undefined
      ? {}
      : {
          storageState: {
            cookies: [],
            origins: [
              {
                origin: new URL(base).origin,
                localStorage: [{ name: 'lang', value: v.storedLang }],
              },
            ],
          },
        }),
  })
  if (v.languages !== undefined) {
    const list = v.languages
    // (cr-11, Q18) `/` is chosen by the server from Accept-Language, and `locale` sends the first only.
    if (list.length > 1) {
      const accept = list.map((l, i) => (i === 0 ? l : `${l};q=${String((10 - i) / 10)}`)).join(',')
      await ctx.route(`${new URL(base).origin}/`, (route) =>
        route.continue({ headers: { ...route.request().headers(), 'accept-language': accept } }),
      )
    }
    await ctx.addInitScript((l: string[]) => {
      Object.defineProperty(Navigator.prototype, 'languages', { get: () => l, configurable: true })
    }, list)
  }
  return ctx
}

/** What the page's browser keeps for the site. */
export async function stored(page: Page) {
  return page.evaluate(() => ({
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    sessionKeys: Object.keys(sessionStorage),
    cookie: document.cookie,
  }))
}
