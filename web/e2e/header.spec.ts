// The public header of an inner page is one row at 320 and 360 px in all four languages. Until
// cr-4 the other-language word sat in this row in the visitor's system font, whose width differs
// by machine, and these tests widened it to prove the row held. (cr-10, DS-94, DS-97) The
// language control and the sign-in link are in the strip above the header, so the header row holds
// the name, the role and the menu button only; the home page's row, which holds both, and the fit
// of every header item are tested in languages.spec.ts.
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

interface Row {
  /** How many rows the name and the menu button take: 1 when they overlap in height. */
  rows: number
  past: string[]
  /** The header row's height. */
  height: number
  /** The role line's font size, where it is shown. */
  role: number
}

async function header(page: Page): Promise<Row> {
  return page.evaluate(() => {
    const pick = (selector: string): HTMLElement => {
      const el = document.querySelector<HTMLElement>(selector)
      if (el === null) throw new Error(`no ${selector}`)
      return el
    }
    const vw = document.documentElement.clientWidth
    const past: string[] = []
    let top = -Infinity
    let bottom = Infinity
    for (const [name, el] of [
      ['name', pick('.top .brand')],
      ['menu', pick('.top .menu > summary')],
    ] as const) {
      const r = el.getBoundingClientRect()
      top = Math.max(top, r.top)
      bottom = Math.min(bottom, r.bottom)
      if (r.left < -1 || r.right > vw + 1) past.push(name)
    }
    const role = document.querySelector('.top .brand span span')
    return {
      rows: top < bottom ? 1 : 2,
      past,
      height: pick('.top .top__in').getBoundingClientRect().height,
      role:
        role === null || getComputedStyle(role).display === 'none'
          ? 0
          : parseFloat(getComputedStyle(role).fontSize),
    }
  })
}

for (const { path } of PAGES)
  for (const variant of ['sample', 'filled'] as const)
    for (const width of WIDTHS) {
      test(`header: one row at ${String(width)} px, nothing past the edges (${path}, ${variant})`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 640 })
        await page.goto(`${baseUrl(variant)}${path}`)
        const row = await header(page)
        expect(row.past).toEqual([])
        expect(row.rows).toBe(1)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        )
      })
    }

// cr-1 (Decisions cr-1 2, 4): the English role is 47 letters and there are five areas. (cr-4-5)
// Under 48rem the strip's 45 px are given back: the header row under the strip is 52 px, not 60;
// the English role line makes it 55 px in the design's stand-in font ("Measurements", cr-4).
for (const variant of ['sample', 'filled'] as const) {
  for (const width of WIDTHS)
    test(`R12a, cr-1-3, DS-94: the English header row under the strip is at most 60 px at ${String(width)} px with the longer role (${variant})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl(variant)}/en/abroad/`)
      const row = await header(page)
      expect(row.past).toEqual([])
      expect(row.rows).toBe(1)
      expect(row.height).toBeGreaterThanOrEqual(52)
      expect(row.height).toBeLessThanOrEqual(60)
      expect(row.role).toBeGreaterThanOrEqual(12)
    })
}

// cr-3 (DS-28, Decisions cr-3 1): the header's row of page links is retired. In every language
// and at every width the menu button is the header's one navigation, its panel lists the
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
  /** (cr-4, DS-34) The menu's group heads: the five areas. */
  items: string[]
  /** Lines the first group head's name takes (its drawing left out). */
  firstLines: number
  scroll: number
}

async function ds28(page: Page): Promise<Ds28> {
  await page.locator('.top .menu > summary').click()
  await expect(page.locator('.top .menu__panel a').first()).toBeVisible()
  // (cr-11-T86) Below 64rem the areas are one closed row.
  const row = page.locator('.top .mareas > summary')
  if (await row.isVisible()) await row.click()
  return page.evaluate(() => {
    const menu = document.querySelector<HTMLElement>('.top .menu > summary')
    const m = menu?.getBoundingClientRect()
    const onRow = (s: string) => {
      const el = document.querySelector<HTMLElement>(s)
      if (el === null || m === undefined || getComputedStyle(el).display === 'none') return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.top < m.bottom && r.bottom > m.top
    }
    const first = [...document.querySelectorAll('.top .menu__panel .mgroup__h > span')].find((x) =>
      x.checkVisibility(),
    )
    let firstLines = 0
    if (first !== undefined) {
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
      items: [...document.querySelectorAll('.top .menu__panel .mgroup__h')]
        .filter((a) => a.checkVisibility())
        .map((a) => a.textContent.trim()),
      firstLines,
      scroll: document.documentElement.scrollWidth,
    }
  })
}

for (const variant of ['sample', 'filled'] as const)
  for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
    for (const home of [false, true])
      test(`DS-28, R12a: no row of links, the menu button at every width, the six areas, call and book on its row (${lang}, ${home ? 'home' : 'inner page'}, ${variant})`, async ({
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
          expect(seen.items.slice(0, names.length), at).toEqual(names)
          // (cr-4, DS-34; cr-11-T86) Beside its drawing the Tajik name takes two lines; the others
          // keep one, but where three columns stand beside the site's pages on a small screen.
          const most = lang === 'tg' || width === 1024 || width === 1120 ? 2 : 1
          expect(
            seen.firstLines,
            `${at}: «${names[0] ?? ''}» on ${String(most)} line(s) at most`,
          ).toBeLessThanOrEqual(most)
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
