// (build cycle 17; DS-201, WCAG 1.4.4) Bugs cr-11-sit10-mobile-2-1 and cr-11-sit9-mobile-2-1: the home
// page's two buttons with the text enlarged. The root's font size stands for the reader's own text size.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { ENGINES, open } from './support/focus-walk.js'
import { reachingPast } from './support/page-check.js'

/** Both buttons, the column, and every word of the call button that is broken or past its border. */
const look = (page: Page) =>
  page.locator('.hero__actions').evaluate((row) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect()
      return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10)
    }
    const [book, call] = row.children
    if (!book || !call) throw new Error('not two buttons')
    const edge = call.getBoundingClientRect()
    const wrong: string[] = []
    const check = (node: Node, from: number, to: number, what: string) => {
      const range = document.createRange()
      range.setStart(node, from)
      range.setEnd(node, to)
      const parts = [...range.getClientRects()].filter((r) => r.width > 0.5)
      if (new Set(parts.map((r) => Math.round(r.top))).size !== 1) wrong.push(`${what}: broken`)
      for (const r of parts)
        if (
          r.left < Math.max(edge.left, 0) - 0.5 ||
          r.right > Math.min(edge.right, document.documentElement.clientWidth) + 0.5
        )
          wrong.push(`${what}: past the edge`)
    }
    const words = call.children[1]?.firstChild
    const number = call.querySelector('bdi')?.firstChild
    if (!words?.textContent || !number?.textContent) throw new Error('not the call button')
    for (const m of words.textContent.matchAll(/\S+/g))
      check(words, m.index, m.index + m[0].length, m[0])
    check(number, 0, number.textContent.length, number.textContent)
    return {
      column: row.clientWidth,
      book: box(book),
      call: box(call),
      under: call.getBoundingClientRect().top >= book.getBoundingClientRect().bottom,
      wrong,
    }
  })

const WIDTHS = [320, 360, 390, 416, 428, 430, 478, 600, 767]

for (const engine of ENGINES)
  for (const lang of ['fa', 'en', 'ar', 'tg'])
    test(`DS-201 (${engine}, ${lang}): with text at 200% the home's two buttons are one under the other, and no word or number is broken or cut`, async ({
      playwright,
    }) => {
      test.slow()
      const browser = await playwright[engine].launch()
      const page = await browser.newPage({ locale: 'fa', reducedMotion: 'reduce' })
      const url = `${baseUrl('sample')}/${lang}/`
      for (const text of [130, 150, 200])
        for (const width of [...WIDTHS, 831, 833, 900, 959, 960, 1024, 1280]) {
          await open(page, url, [width, 900], text)
          const what = `${String(width)} px, ${String(text)}%`
          const seen = await look(page)
          expect.soft(seen.wrong, what).toEqual([])
          expect.soft(await reachingPast(page), what).toEqual([])
          if (width >= 960) continue
          const narrow = width < 26 * 0.16 * text
          expect.soft(seen.under, what).toBe(narrow)
          if (!narrow) continue
          for (const [, , wide = 0] of [seen.book, seen.call])
            expect.soft(Math.abs(wide - seen.column), what).toBeLessThanOrEqual(1)
        }
      await browser.close()
    })

test('DS-201: at the default text size the two buttons stand where they stood', async ({
  page,
}) => {
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const lang of ['fa', 'en', 'ar', 'tg'])
    for (const width of [320, 360, 390, 415, 416, 430, 480, 600, 767, 768, 900, 959]) {
      await open(page, `${baseUrl('sample')}/${lang}/`, [width, 900], 100)
      const now = await look(page)
      // The arrangement before this change: a grid, two columns from 416 px.
      await page.evaluate((two) => {
        document.styleSheets[0]?.insertRule(
          `.hero__actions{display:grid!important;grid-template-columns:${two ? 'auto 1fr' : 'minmax(0,1fr)'}!important}`,
          document.styleSheets[0].cssRules.length,
        )
      }, width >= 416)
      const before = await look(page)
      const far = [...now.book, ...now.call].filter(
        (n, i) => Math.abs(n - ([...before.book, ...before.call][i] ?? 0)) > 1,
      )
      expect.soft(far, `${lang} ${String(width)}`).toEqual([])
    }
})
