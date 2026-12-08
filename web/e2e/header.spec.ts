// The public header is one row at 320 and 360 px in both languages, whatever the width of the
// visitor's system font. The other-language word is set in that font (design-spec, "Type": no
// second font file for one word), so its width differs by system: this pipeline's Linux has a
// word about a third wider than macOS's. Each test widens the word further, to 1.6 times its
// width here, so the answer does not depend on the machine the test runs on.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const PAGES = [
  { lang: 'fa', path: '/abroad/' },
  { lang: 'en', path: '/en/abroad/' },
] as const
const WIDTHS = [320, 360] as const
const WIDER = 1.6

interface Row {
  /** How many rows the three take: 1 when every one of them overlaps the others in height. */
  rows: number
  past: string[]
}

/** Where the name, the language word and the menu button sit, with the word made wider. */
async function header(page: Page, widen: number, oldRule = false): Promise<Row> {
  return page.evaluate(
    ({ widen, oldRule }) => {
      const pick = (selector: string): HTMLElement => {
        const el = document.querySelector<HTMLElement>(selector)
        if (el === null) throw new Error(`no ${selector}`)
        return el
      }
      const brand = pick('.top .brand')
      const word = pick('.top .lang')
      const menu = pick('.top .menu summary')
      // The rule this replaced: the name kept its full width and the row broke instead.
      if (oldRule) {
        brand.style.flex = '0 1 auto'
        brand.style.minWidth = '0'
        brand.style.maxWidth = 'none'
      }
      word.style.boxSizing = 'border-box'
      word.style.inlineSize = `${String(word.getBoundingClientRect().width * widen)}px`
      const vw = document.documentElement.clientWidth
      const past: string[] = []
      let top = -Infinity
      let bottom = Infinity
      for (const [name, el] of [
        ['name', brand],
        ['word', word],
        ['menu', menu],
      ] as const) {
        const r = el.getBoundingClientRect()
        top = Math.max(top, r.top)
        bottom = Math.min(bottom, r.bottom)
        if (r.left < -1 || r.right > vw + 1) past.push(name)
      }
      return { rows: top < bottom ? 1 : 2, past }
    },
    { widen, oldRule },
  )
}

for (const { lang, path } of PAGES)
  for (const variant of ['sample', 'filled'] as const)
    for (const width of WIDTHS) {
      test(`header: one row at ${String(width)} px with a wider system font (${lang}, ${variant})`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 640 })
        await page.goto(`${baseUrl(variant)}${path}`)
        for (const widen of [1, WIDER]) {
          const row = await header(page, widen)
          expect(row.past, `×${String(widen)}`).toEqual([])
          expect(row.rows, `×${String(widen)}`).toBe(1)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
      })
    }

test('header: the companion: under the rule this replaced, the wider word puts the menu on a second row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${baseUrl('sample')}/en/abroad/`)
  const row = await header(page, WIDER, true)
  expect(row.rows).toBe(2)
})
