// Shared helpers for the Arabic and Tajik specs (cr-2-T6 to cr-2-T9): the page list, the strings the
// specs read, and the booking flow in a chosen language.
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import {
  ARABIC_MONTHS,
  IN_ENGLISH_AR,
  OFFICE_LANGUAGES_LINE_AR,
  SWITCH_NAME_AR,
  TEHRAN_TIME_AR,
} from './ar.js'
import { must } from './cr2-support.js'
import { fillName } from './names.js'

export type XLang = 'ar' | 'tg'
export const XLANGS: XLang[] = ['ar', 'tg']
export const dirOf: Record<XLang, 'rtl' | 'ltr'> = { ar: 'rtl', tg: 'ltr' }

/** The key pages of R40, as paths below the language (home is ''). Booking and check are served pages. */
export const KEY_PAGES = [
  '',
  'about/',
  'office/',
  'abroad/',
  'privacy/',
  'strabismus/',
  'eyelids/',
  'tear-ducts/',
  'orbit/',
  'cataract-lasik-glaucoma/',
  // stopgap cr-6 (cr-6-T6 folded into cr-6-T7): the sixth area page (cr-6-4).
  'laser-vision/',
] as const
export const SERVED_PAGES = ['booking/', 'check/'] as const
export const ALL_PAGES = [...KEY_PAGES, ...SERVED_PAGES]
export const url = (lang: XLang, page: string) => `/${lang}/${page}`

/** The phone number as the configuration writes it (international form). */
export const OFFICE_TEL = 'tel:+982122845812'

/** The language line (R44): the office speaks Persian. Default configuration, per language. */
export const OFFICE_LANGUAGES_LINE: Record<XLang, RegExp> = {
  ar: OFFICE_LANGUAGES_LINE_AR,
  tg: /Дар кабинет бо забони форсӣ гап мезананд/,
}
/** "Tehran time" in the page's language (R3, R42). */
export const TEHRAN_TIME: Record<XLang, string> = { ar: TEHRAN_TIME_AR, tg: 'бо вақти Теҳрон' }

/** The word a link to an English page must carry (R46, BA-10). */
export const IN_ENGLISH: Record<XLang, RegExp> = { ar: IN_ENGLISH_AR, tg: /англисӣ/ }

/** The four names of the language switch (BA-6). */
export const SWITCH_NAMES = ['فارسی', 'English', SWITCH_NAME_AR, 'Тоҷикӣ']

export { ARABIC_MONTHS }
export const TAJIK_DECEMBER = 'Декабр'

/** Persian digits U+06F0 to U+06F9, Arabic-Indic digits U+0660 to U+0669. */
export const PERSIAN_DIGITS = /[۰-۹]/u
export const ARABIC_INDIC_DIGITS = /[٠-٩]/u
/** Persian yeh U+06CC and keheh U+06A9 (R41: Arabic text uses the Arabic letters instead). */
export const PERSIAN_LETTERS = /[یک]/u

/** What the page shows to a reader, minus what is written in another language on purpose: the
 *  language switch (each language is named in its own script) and elements marked `lang="fa"`
 *  (the Persian address a driver can read, DS "office page"). */
export async function readerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement
    for (const el of clone.querySelectorAll(
      '.lang, [lang="fa"], [lang="en"], script, style, noscript',
    ))
      el.remove()
    return clone.innerText || clone.textContent || ''
  })
}

/** Book `time` on `day` (2026-12-14 or 2026-12-16 with the suite's clock) in `lang`.
 *  Returns the page's eight reference digits. Tests that book also cancel with `cancelVisit`. */
export async function bookAt(
  page: Page,
  lang: XLang,
  opts: { day: string; time: string; phone: string; name?: string },
): Promise<{ reference: string; doneUrl: string }> {
  await page.goto(`/${lang}/booking/`)
  const slot = page.locator(
    `[data-form-region="booking"] label.slot:has(input[value="${opts.day}T${opts.time}"])`,
  )
  // The first week is shown; the slot is in it.
  await slot.first().click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  await fillName(page, opts.name ?? 'Regression Tester')
  await page.locator('#b-tel').fill(opts.phone)
  const details = page.locator('#details')
  await details.locator('input[name="child"][value="no"]').check()
  await details.locator('input[name="reason"][value="cataract-lasik-glaucoma"]').check()
  await page.locator('#b-consent').check()
  await page.locator('[data-form-region="booking"] button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/${lang}/booking/done/`))
  const body = await page.locator('main').innerText()
  const digits = /(?<!\d)(\d{4})(\d{4})(?!\d)/.exec(body)
  return {
    reference: must(digits, 'the eight-digit reference on the confirmation').slice(1, 3).join(''),
    doneUrl: page.url(),
  }
}

/** Opens the check page, looks the booking up and, if `cancel`, cancels it. */
export async function checkVisit(page: Page, lang: XLang, reference: string, phone: string) {
  await page.goto(`/${lang}/check/`)
  await page.locator('#c-ref').fill(reference)
  await page.locator('#c-tel').fill(phone)
  await page.locator('main form button[type="submit"]').click()
}

export async function sitemapExtra(request: APIRequestContext): Promise<string[]> {
  const res = await request.get('/sitemap.xml')
  expect(res.status()).toBe(200)
  const xml = await res.text()
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (m) => new URL(must(m[1], 'a sitemap address')).pathname,
  )
}

/** Cancels the booking the check page is showing: the page asks once more, then the first button cancels. */
export async function cancelShownVisit(page: Page) {
  // The lookup's answer replaces the lookup form (no reference field left). Without this wait the first click could land
  // on the lookup's own button before the answer arrived (flaky in CI, 2026-12-14), and the second step never showed.
  await expect(page.locator('#c-ref')).toHaveCount(0)
  const buttons = page.locator('main button[type="submit"]')
  await buttons.first().click()
  await expect(buttons).toHaveCount(2)
  await buttons.first().click()
}

/** Seven digits, to end a mobile number that no other test in the suite is likely to use. */
export function uniqueDigits(): string {
  return String(Math.floor(1_000_000 + Math.random() * 8_999_999))
}

/** Clicks a form's submit button and waits until the answer to the post has been received and drawn. */
export async function submitAndSettle(page: Page, button: Locator) {
  const answered = page.waitForResponse((r) => r.request().method() === 'POST')
  await button.click()
  await answered
  await page.waitForLoadState('networkidle')
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done()
          })
        })
      }),
  )
}
