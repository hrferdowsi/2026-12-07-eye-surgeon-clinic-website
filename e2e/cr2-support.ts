// Shared helpers for the cr-2 specs: page lists, text readers, the booking flow.
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { fillName } from './names.js'

export type Lang = 'fa' | 'en'
export const LANGS: Lang[] = ['fa', 'en']
export const prefix = (lang: Lang) => (lang === 'en' ? '/en' : '')

// Street names of the configured address (config/site.yaml `office.address`), per language.
export const STREETS: Record<Lang, RegExp[]> = {
  fa: [/شریعتی/g, /زیبا/g],
  en: [/Shariati/g, /Ziba/g],
}
// The full configured address, as the footer and the office page write it.
export const ADDRESS: Record<Lang, string> = {
  fa: 'خیابان شریعتی، بین ظفر و میرداماد، خیابان زیبا (کودکان میناب)، پلاک ۵۸',
  en: 'Ziba St (Koodakan-e Minab), off Shariati St between Zafar and Mirdamad',
}

// Words retired by cr-2-1, cr-2-3, cr-2-2 and cr-2-4b/c. Words, not facts: the list says what
// must not appear anywhere in a page, its structured data or its meta tags.
export const RETIRED_CR2 = [
  'این سایتِ مطب',
  'این سایت مطب',
  "doctor's own site",
  'doctor’s own site',
  'come from his office',
  'سه ساعت و نیم جلوتر',
  'گرینویچ',
  'UTC+3:30 all year',
  'compare it with the time where you live',
  'نمای ساختمان از خیابان',
  'The building from the street',
  'جای عکس',
  'Photograph needed',
  'ضلع شرقی خیابان شریعتی',
  'east side of Shariati',
]

/** Every fa and en page of the sitemap, as paths (the sitemap's host is the configured origin). */
export async function sitemapPaths(request: APIRequestContext): Promise<Record<Lang, string[]>> {
  const res = await request.get('/sitemap.xml')
  expect(res.status()).toBe(200)
  const xml = await res.text()
  const all = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (m) => new URL(must(m[1], 'a sitemap address')).pathname,
  )
  return {
    en: all.filter((p) => p.startsWith('/en/')),
    fa: all.filter((p) => !p.startsWith('/en/') && !/^\/(ar|tg)\//.test(p)),
  }
}

/** The page's HTML (with structured data and meta tags) plus its visible text. */
export async function pageSource(page: Page, url: string) {
  const res = await page.goto(url)
  expect(res?.status(), url).toBe(200)
  return { html: await page.content(), visible: await page.locator('body').innerText() }
}

/** A value the test needs: fails with `what` when it is missing, instead of a non-null assertion. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`missing: ${what}`)
  return value
}

/** A value as text, for a message. */
export const s = (v: unknown): string => String(v)

export const count = (haystack: string, re: RegExp) => (haystack.match(re) ?? []).length

/** Books `time` on the first day that offers it; returns the page's reference digits. */
export async function bookVisit(
  page: Page,
  lang: Lang,
  opts: { time: string; phone: string; name?: string },
): Promise<{ reference: string }> {
  await page.goto(`${prefix(lang)}/booking/`)
  const slots = page.locator('[data-form-region="booking"] label.slot:visible')
  await expect(slots.first()).toBeVisible()
  await page
    .locator(`[data-form-region="booking"] label.slot:visible:has(input[value$="T${opts.time}"])`)
    .first()
    .click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  await fillName(page, opts.name ?? 'Regression Tester')
  await page.locator('#b-tel').fill(opts.phone)
  const details = page.locator('#details')
  await details.locator('input[name="child"][value="no"]').check()
  await details.locator('input[name="reason"][value="cataract-lasik-glaucoma"]').check()
  await page.locator('#b-consent').check()
  await page.locator('[data-form-region="booking"] button[type="submit"]').click()
  await expect(page).toHaveURL(/\/booking\/done\//)
  const body = await page.locator('main').innerText()
  const digits = /(?<!\d)(\d{4})(\d{4})(?!\d)/.exec(
    body.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)),
  )
  const reference = must(digits, 'the eight-digit reference on the confirmation')
    .slice(1, 3)
    .join('')
  return { reference }
}

/**
 * Gives the page its own client address for the wrong-try limit of the check page (R27: five wrong
 * tries per client in 15 minutes). The suite's clock is fixed, so that window never ends, and every
 * test comes from 127.0.0.1: without this, the tests that look up a wrong pair on purpose use up
 * the limit for all the others, and a correct lookup in whichever test runs next is refused. The
 * server trusts the loopback address as its proxy (playwright.config.ts), so it reads this one.
 */
export async function ownClient(page: Page) {
  const byte = () => s(Math.floor(Math.random() * 256))
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.${byte()}.${byte()}.${byte()}` })
}
