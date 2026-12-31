// (bugs cr-11-sit5-mobile-2-1 and -2-2; BA-129, DS-138) The look-up's suggestions over a phone's
// keyboard and with text at 200%, in Safari's engine and in Chrome's. A short window stands for the
// keyboard, the root's font size for the reader's own text size. Safari pressed the rows of the
// list together where Chrome did not, and a tap chose the person over it. CI's job for these tests
// installs Chromium only (ci.yml, test-web), so there the WebKit half does not run until it has
// WebKit (change request c12-frontend-developer-3-webkit-in-ci); web/test/combo.test.ts holds the rule.
import { existsSync } from 'node:fs'
import { expect, test, webkit, type Page } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SuggestVM } from '@clinic/shared'
import { Suggestions } from '../dist/components/combo.js'
import { comboLogins, comboPatients } from '../dist/fixtures/combo.js'
import { LANGS, openLookUp, type L } from './support/look-up.js'

/** Six people, as in the bug: the whole list never fits. */
const patients = (lang: L): SuggestVM => ({
  lang,
  q: lang === 'fa' ? 'نمونه' : 'nemou',
  more: false,
  state: 'results',
  kind: 'patients',
  place: 'message',
  offer: null,
  items: [...comboPatients(lang), ...comboPatients(lang)].map((p, i) => ({
    ...p,
    id: 100 + i,
    number: String(2_000_100 + i),
    birthYear: 1985,
    telEnd: '0011',
    verified: i % 2 === 0,
    possibleDuplicate: i > 2,
    archived: false,
  })),
})
/** Staff sign in with an email, which has no space to break at. */
const users = (lang: L): SuggestVM => {
  const [patient, staff] = comboLogins(lang)
  if (patient === undefined || staff === undefined) throw new Error('fixture')
  const emails = [
    'assistant@example.com',
    'long.name.of.an.assistant@example.com',
    'dr@example.com',
  ]
  return {
    lang,
    q: lang === 'fa' ? 'نمونه' : 'nemou',
    more: false,
    state: 'results',
    kind: 'users',
    items: [patient, ...emails.map((signIn, i) => ({ ...staff, id: 50 + i, signIn }))],
  }
}

/** Opens the page as a phone of this size and types a name in its look-up. */
async function typeIn(page: Page, lang: L, id: string, field: string, vm: SuggestVM, text: string) {
  await page.route('**/staff/suggest/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: renderToStaticMarkup(createElement(Suggestions, { vm })),
    }),
  )
  await openLookUp(page, lang, id)
  await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
  await page.evaluate(() => document.fonts.ready)
  await page.locator(field).tap()
  await page.locator(field).fill(vm.q)
  await expect(page.locator('.combo__pop:visible [role="option"]')).toHaveCount(vm.items.length)
}

/** Where the open list and its options are, and which of them a tap at its middle would choose. */
const drawn = (page: Page) =>
  page.locator('.combo__pop:visible [role="listbox"]').evaluate((list) => {
    const box = list.getBoundingClientRect()
    const options = [...list.querySelectorAll<HTMLElement>('[role="option"]')]
    const boxes = options.map((o) => o.getBoundingClientRect())
    return {
      overlaps: boxes.filter((b, i) => b.bottom > (boxes[i + 1]?.top ?? Infinity) + 0.5).length,
      // Text that needs more height than its option has runs over the next one.
      spills: options.filter((o) => o.scrollHeight > o.clientHeight + 1).length,
      low: Math.min(...boxes.map((b) => b.height)),
      sideways: list.scrollWidth - list.clientWidth,
      cut: options.filter((o) => o.scrollWidth > o.clientWidth).length,
      whole: boxes.filter(
        (b) => b.top >= box.top && b.bottom <= Math.min(box.bottom, innerHeight) + 0.5,
      ).length,
      wrongTap: options.filter((o, i) => {
        const b = boxes[i]
        const y = b === undefined ? 0 : (b.top + b.bottom) / 2
        if (b === undefined || y < box.top || y > Math.min(box.bottom, innerHeight) - 1)
          return false
        return document.elementFromPoint((b.left + b.right) / 2, y)?.closest('[role]') !== o
      }).length,
      scrolls: list.scrollHeight > list.clientHeight,
    }
  })

const PAGES = [
  ['portal-combo', '#cb-p', patients],
  ['message-new', '#mn-patient', patients],
  ['admin-merge', '#mg-keep', patients],
  ['admin-merge', '#mg-other', patients],
  ['admin-act', '#af-q', users],
] as const
const SIZES = [
  [360, 300, '100%'],
  [375, 300, '100%'],
  [320, 300, '100%'],
  [320, 568, '200%'],
] as const

const ENGINES = existsSync(webkit.executablePath())
  ? (['webkit', 'chromium'] as const)
  : (['chromium'] as const)

for (const engine of ENGINES)
  for (const lang of LANGS)
    test(`bugs cr-11-sit5-mobile-2-1, -2-2, BA-129 (${engine}, ${lang}): no suggestion lies over another, two are whole, no email is cut`, async ({
      playwright,
    }) => {
      const browser = await playwright[engine].launch()
      const context = await browser.newContext({ hasTouch: true, isMobile: true, locale: 'fa' })
      for (const [id, field, vm] of PAGES)
        for (const [width, height, text] of SIZES) {
          const page = await context.newPage()
          await page.setViewportSize({ width, height })
          await typeIn(page, lang, id, field, vm(lang), text)
          const seen = await drawn(page)
          const what = `${id} ${field} ${String(width)} by ${String(height)}, ${text}: ${JSON.stringify(seen)}`
          expect.soft(seen, what).toMatchObject({
            overlaps: 0,
            spills: 0,
            sideways: 0,
            cut: 0,
            wrongTap: 0,
          })
          expect.soft(seen.low, what).toBeGreaterThanOrEqual(44)
          expect.soft(seen.whole, what).toBeGreaterThanOrEqual(2)
          await page.close()
        }
      await browser.close()
    })
