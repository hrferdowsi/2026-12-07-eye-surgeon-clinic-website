// The public header is one row at 320 and 360 px in both languages, whatever the width of the
// visitor's system font. The other-language word is set in that font (design-spec, "Type": no
// second font file for one word), so its width differs by system: this pipeline's Linux has a
// word about a third wider than macOS's. Each test widens the word further, to 1.6 times its
// width here, so the answer does not depend on the machine the test runs on. The 60 px test
// instead gives the word one fixed reference width (REFERENCE_WORD), the same on every machine.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const PAGES = [
  { lang: 'fa', path: '/abroad/' },
  { lang: 'en', path: '/en/abroad/' },
  { lang: 'ar', path: '/ar/abroad/' },
  { lang: 'tg', path: '/tg/abroad/' },
  { lang: 'fa', path: '/strabismus/children/' },
] as const
const WIDTHS = [320, 360] as const
const WIDER = 1.6

interface Row {
  /** How many rows the three take: 1 when every one of them overlaps the others in height. */
  rows: number
  past: string[]
}

/** Where the name, the language word and the menu button sit, with the word made wider. */
async function header(page: Page, widen: number, oldRule = false, atLeast = 0): Promise<Row> {
  return page.evaluate(
    ({ widen, oldRule, atLeast }) => {
      const pick = (selector: string): HTMLElement => {
        const el = document.querySelector<HTMLElement>(selector)
        if (el === null) throw new Error(`no ${selector}`)
        return el
      }
      const brand = pick('.top .brand')
      // cr-2 (DS-3, DS-4): the single word on two-language pages, the switch's summary on key pages.
      const word = pick('.top .lang, .top .langs summary')
      const menu = pick('.top .menu summary')
      // The rule this replaced: the name kept its full width and the row broke instead.
      if (oldRule) {
        brand.style.flex = '0 1 auto'
        brand.style.minWidth = '0'
        brand.style.maxWidth = 'none'
      }
      word.style.boxSizing = 'border-box'
      const own = word.getBoundingClientRect().width
      word.style.inlineSize = `${String(Math.max(own * widen, atLeast))}px`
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
    { widen, oldRule, atLeast },
  )
}

for (const { path } of PAGES)
  for (const variant of ['sample', 'filled'] as const)
    for (const width of WIDTHS) {
      test(`header: one row at ${String(width)} px with a wider system font (${path}, ${variant})`, async ({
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
// 1.6 times the language word as option A renders it on macOS (44 px minimum); decision in build/cr-1/change-requests/cycle-3-frontend-developer-english-header-reference-width.md.
const REFERENCE_WORD = 70
for (const variant of ['sample', 'filled'] as const) {
  for (const width of WIDTHS)
    test(`R12a, cr-1-3: the header is 60 px tall at ${String(width)} px in English with the longer role (${variant})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl(variant)}/en/abroad/`)
      const row = await header(page, 1, false, REFERENCE_WORD)
      const seen = await page.evaluate(() => {
        const role = document.querySelector('.top .brand span span')
        return {
          height: document.querySelector('.top .top__in')?.getBoundingClientRect().height ?? 0,
          role: role === null ? 0 : parseFloat(getComputedStyle(role).fontSize),
        }
      })
      expect(row.past).toEqual([])
      expect(seen.height).toBe(60)
      expect(seen.role).toBeGreaterThanOrEqual(12)
    })
}

// cr-3 (DS-28, Decisions cr-3 1): the header's row of page links is retired. In every language
// and at every width the menu button is the header's one navigation, its panel lists the five
// areas first (R12a), the squint area by its new name on one line; the Persian and Arabic headers
// stay one row (no taller at 1920 px than at 1280 px); from 768 px (home page: from 1120 px)
// call and book sit on the menu button's row. The area names are read from the content files, so
// a change of wording there does not break this test.
const DS28_WIDTHS = [320, 360, 768, 1024, 1120, 1280, 1400, 1472, 1920] as const
const CONTENT = fileURLToPath(new URL('../../content/', import.meta.url))

/** The areas' `name`s in a language, in their `order`, from content/<lang>/areas/*.md. */
function areaNames(lang: Lang): string[] {
  const dir = join(CONTENT, lang, 'areas')
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const text = readFileSync(join(dir, f), 'utf8')
      const name = /^name: "(.*)"$/m.exec(text)?.[1]
      const order = /^order: (\d+)$/m.exec(text)?.[1]
      if (name === undefined || order === undefined) throw new Error(`${f}: no name or order`)
      return { name, order: Number(order) }
    })
    .sort((a, b) => a.order - b.order)
    .map((a) => a.name)
}

interface Ds28 {
  nav: number
  menu: boolean
  height: number
  /** Whether call and book are shown and overlap the menu button's row. */
  callRow: boolean
  bookRow: boolean
  items: string[]
  /** Lines the first menu item's text takes. */
  firstLines: number
  scroll: number
}

async function ds28(page: Page): Promise<Ds28> {
  await page.locator('.top .menu summary').click()
  await expect(page.locator('.top .menu__panel a').first()).toBeVisible()
  return page.evaluate(() => {
    const menu = document.querySelector<HTMLElement>('.top .menu summary')
    const m = menu?.getBoundingClientRect()
    const onRow = (s: string) => {
      const el = document.querySelector<HTMLElement>(s)
      if (el === null || m === undefined || getComputedStyle(el).display === 'none') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.top < m.bottom && r.bottom > m.top
    }
    const first = document.querySelector('.top .menu__panel a')
    let firstLines = 0
    if (first !== null) {
      const range = document.createRange()
      range.selectNodeContents(first)
      firstLines = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
    }
    return {
      nav: document.querySelectorAll('.top .nav').length,
      menu: menu !== null && getComputedStyle(menu).display !== 'none' && (m?.width ?? 0) > 0,
      height: document.querySelector('.top .top__in')?.getBoundingClientRect().height ?? 0,
      callRow: onRow('.top .top__call'),
      bookRow: onRow('.top .top__book'),
      items: [...document.querySelectorAll('.top .menu__panel a')].map((a) => a.textContent.trim()),
      firstLines,
      scroll: document.documentElement.scrollWidth,
    }
  })
}

for (const variant of ['sample', 'filled'] as const)
  for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
    for (const home of [false, true])
      test(`DS-28, R12a: no row of links, the menu button at every width, five areas first, call and book on its row (${lang}, ${home ? 'home' : 'inner page'}, ${variant})`, async ({
        page,
      }) => {
        const names = areaNames(lang)
        const path = home ? paths.home(lang) : paths.abroad(lang)
        const heights = new Map<number, number>()
        for (const width of DS28_WIDTHS) {
          const at = `${path} at ${String(width)} px`
          await page.setViewportSize({ width, height: 800 })
          await page.goto(`${baseUrl(variant)}${path}`)
          const seen = await ds28(page)
          expect(seen.nav, at).toBe(0)
          expect(seen.menu, at).toBe(true)
          expect(seen.items.slice(0, 5), at).toEqual(names)
          expect(seen.firstLines, `${at}: «${names[0] ?? ''}» on one line`).toBe(1)
          expect(seen.scroll, at).toBeLessThanOrEqual(width)
          const callFrom = home ? 1120 : 768
          expect(seen.callRow, `${at}: call on the menu's row`).toBe(width >= callFrom)
          expect(seen.bookRow, `${at}: book on the menu's row`).toBe(width >= callFrom)
          heights.set(width, seen.height)
        }
        if (lang === 'fa' || lang === 'ar')
          expect(
            heights.get(1920) ?? Infinity,
            'no taller at 1920 px than at 1280 px',
          ).toBeLessThanOrEqual(heights.get(1280) ?? 0)
      })
