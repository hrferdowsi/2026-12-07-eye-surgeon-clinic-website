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

// cr-1 (Decisions cr-1 2, 4): the English role is 47 letters and there are five areas.
for (const variant of ['sample', 'filled'] as const) {
  for (const width of WIDTHS)
    test(`R12a, cr-1-3: the header is 60 px tall at ${String(width)} px in English with the longer role (${variant})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl(variant)}/en/abroad/`)
      // Measured at the word's width here and at 1.6 times it, as the one-row tests above do,
      // so a macOS run sees what the pipeline's wider Linux font gives.
      for (const widen of [1, WIDER]) {
        const row = await header(page, widen)
        const seen = await page.evaluate(() => {
          const role = document.querySelector('.top .brand span span')
          return {
            height: document.querySelector('.top .top__in')?.getBoundingClientRect().height ?? 0,
            role: role === null ? 0 : parseFloat(getComputedStyle(role).fontSize),
          }
        })
        expect(row.past, `×${String(widen)}`).toEqual([])
        expect(seen.height, `×${String(widen)}`).toBe(60)
        expect(seen.role, `×${String(widen)}`).toBeGreaterThanOrEqual(12)
      }
    })

  test(`R12a: the Persian row of eight items, one row 60 px tall, starts at 1472 px; at 1471 px the menu button stays (${variant})`, async ({
    page,
  }) => {
    for (const [width, row] of [
      [1399, false],
      [1400, false],
      [1471, false],
      [1472, true],
      [1920, true],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${baseUrl(variant)}/abroad/`)
      const seen = await page.evaluate(() => {
        const shown = (s: string) => {
          const el = document.querySelector<HTMLElement>(s)
          return el !== null && getComputedStyle(el).display !== 'none'
        }
        return {
          nav: shown('.top .nav'),
          menu: shown('.top .menu'),
          items: document.querySelectorAll('.top .nav li').length,
          height: document.querySelector('.top .top__in')?.getBoundingClientRect().height ?? 0,
        }
      })
      expect(seen.nav, String(width)).toBe(row)
      expect(seen.menu, String(width)).toBe(!row)
      expect(seen.height, String(width)).toBe(60)
      if (row) expect(seen.items).toBe(8)
    }
  })
}
