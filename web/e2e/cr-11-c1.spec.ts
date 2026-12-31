// cr-11, build cycle 1, in a browser, from the gallery. Bug cr-8-audience-2-p3-1 (MK-47): "Book
// this check-up" sends step 1 for the open record with the check-up reason, with the script and
// without it, by keyboard, and the times page says and keeps that reason.
import { portalPaths } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { patientDict } from '../dist/i18n/patient.js'
import { baseUrl, galleryPaths } from './support/env.js'
import { gotoInWebFont } from './support/web-font.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const script of [true, false])
  test(`MK-47, bug cr-8-audience-2-p3-1: the check-up button leads to the times with its reason (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script, locale: 'fa' })
    const page = await context.newPage()
    for (const lang of LANGS) {
      const t = patientDict(lang)
      let sent = ''
      const times = await (
        await page.request.get(gallery(lang, 'portal-patient-book-time-checkup'))
      ).text()
      await page.route(`**${portalPaths.portal.book(lang)}`, async (route) => {
        sent = `${route.request().method()} ${route.request().postData() ?? ''}`
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: times })
      })
      await page.goto(gallery(lang, 'portal-patient-home'))
      const button = page.getByRole('button', { name: t.bookCheckup })
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await button.focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.chosen')).toContainText(t.booking.reasonPostOp)
      const fields = new URLSearchParams(sent.replace(/^POST /, ''))
      expect(sent).toMatch(/^POST /)
      expect(fields.get('who')).toBe('11')
      expect(fields.get('reason')).toBe('post-op')
      expect(fields.get('csrf')).not.toBe('')
      for (const kept of await page.locator('main input[name=reason]').all())
        await expect(kept).toHaveValue('post-op')
    }
    await context.close()
  })

/** The ten digits of a page's language, and the pages that show codes, times and amounts. */
const DIGITS = { fa: '۰۱۲۳۴۵۶۷۸۹', en: '0123456789', ar: '0123456789', tg: '0123456789' } as const
/** A page with a field: each kind of page carries only the rules it uses (cr-11-T30). */
const BOOKING = {
  fa: '/_gallery/booking/',
  en: '/en/_gallery/booking/',
  ar: '/ar/_gallery/booking/',
  tg: '/tg/_gallery/booking/',
} as const

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`cr-11-T7, cr-11-16: the ten digits have one width in the page's own font, at every weight, in text and in a field (${lang})`, async ({
    page,
  }) => {
    await gotoInWebFont(page, `${baseUrl('sample')}${BOOKING[lang]}`)
    const got = await page.evaluate(async (digits) => {
      await document.fonts.ready
      const field = document.createElement('input')
      field.className = 'input input--tel'
      const line = document.createElement('p')
      document.querySelector('main')?.append(line, field)
      const widths = (weight: string, numeric: string) => {
        line.style.fontWeight = weight
        line.style.fontVariantNumeric = numeric
        return Array.from(digits).map((d) => {
          const span = document.createElement('span')
          span.textContent = d.repeat(20)
          line.replaceChildren(span)
          return Math.round((span.getBoundingClientRect().width / 20) * 100) / 100
        })
      }
      // The page's own font alone: the size-matched fallbacks are fonts of the machine, and where
      // one is not installed (the pipeline's Linux) loading it is an error.
      const [own = ''] = getComputedStyle(document.body).fontFamily.split(',')
      await Promise.all(['400', '800'].map((w) => document.fonts.load(`${w} 17px ${own}`, digits)))
      return {
        even: ['400', '600', '800'].map((w) => new Set(widths(w, '')).size),
        natural: new Set(widths('400', 'normal')).size,
        field: getComputedStyle(field).fontVariantNumeric,
        faces: [...document.fonts].filter((f) => f.status === 'loaded').length,
      }
    }, DIGITS[lang])
    expect(got.even).toEqual([1, 1, 1])
    expect(got.field).toBe('tabular-nums')
    expect(got.faces).toBeGreaterThan(0)
    // The companion: without the setting the digits of Vazirmatn and Atkinson differ, so the
    // check above can fail (Noto Sans is even by nature).
    if (lang !== 'tg') expect(got.natural).toBeGreaterThan(1)
  })

/** What a person gets who selects the whole of an element and copies it. */
const selected = (el: Element) => {
  const s = getSelection()
  s?.selectAllChildren(el)
  return s?.toString().trim() ?? ''
}

for (const lang of LANGS)
  test(`BA-94, DS-101: every code on a page is one run, and selecting it gives no space (${lang})`, async ({
    page,
  }) => {
    for (const [id, code, what] of [
      ['ticket', '.ref', /^[0-9۰-۹]{8}$/],
      ['check-result', '.ref', /^[0-9۰-۹]{8}$/],
      ['portal-patient-book-done', '.code', /^[0-9۰-۹]{7,8}$/],
      ['portal-staff-visits', '.code', /^[0-9۰-۹]{7,8}$/],
      ['admin-requests', '.code', /^[0-9۰-۹]{7,8}$/],
      ['record-visits', '.code', /^[0-9۰-۹]{7,8}$/],
      ['portal-patient-home', '.people .code', /^[0-9۰-۹]{7}$/],
      ['portal-otp-signup', '[data-otp-number]', /^[0-9۰-۹]{7}$/],
      ['portal-otp-signup', '[data-otp]', /^[0-9a-z]{10}$/],
    ] as const) {
      await page.goto(gallery(lang, id))
      const all = page.locator(code)
      expect(await all.count(), `${id} ${code}`).toBeGreaterThan(0)
      // (cr-11-T39) What a visit's row holds is selected once the row is open.
      await page.evaluate(() => {
        for (const d of document.querySelectorAll<HTMLDetailsElement>('.visit details'))
          d.open = true
      })
      for (const el of await all.filter({ visible: true }).all()) {
        expect(await el.evaluate(selected), `${id} ${code}`).toMatch(what)
        expect(await el.evaluate((e) => e.textContent), `${id} ${code}`).toMatch(what)
      }
    }
  })

test('cr-11-T7: every digit a gallery page draws, on any element and in any field, has the one width', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const other = () =>
    page.evaluate(() => {
      const digit = /[0-9\u06f0-\u06f9\u0660-\u0669]/
      return [...document.querySelectorAll('body *')]
        .filter(
          (el) =>
            [...el.childNodes].some((n) => n.nodeType === 3 && digit.test(n.textContent ?? '')) ||
            el.matches('input:not([type=radio], [type=checkbox], [type=hidden]), select, textarea'),
        )
        .filter((el) => el.closest('svg, script, style, .trap') === null)
        .filter((el) => getComputedStyle(el).fontVariantNumeric !== 'tabular-nums')
        .map((el) => `${el.tagName}.${el.getAttribute('class') ?? ''}`)
    })
  const wrong = new Set<string>()
  for (const path of galleryPaths('sample')) {
    await page.goto(baseUrl('sample') + path)
    for (const el of await other()) wrong.add(`${el} ${path}`)
  }
  expect([...wrong]).toEqual([])
  // and the check can fail: the shorthand that hid this on the one-time password sheet
  await page.goto(`${baseUrl('sample')}/_gallery/portal-otp-desk/`)
  await page.evaluate(() => {
    const dd = document.querySelector<HTMLElement>('.otp dd')
    if (dd !== null) dd.style.font = '700 28px monospace'
  })
  expect(await other()).not.toEqual([])
})
