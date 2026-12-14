// (cr-4-5, cr-4-T3) DS-32, the language list: every language a page exists in is on screen with
// nothing opened, in the order fa, en, ar, tg (a key page: four; a Persian-and-English page: two),
// each a plain link with its own `lang`, `dir` and `hreflang` to the same page in that language,
// at least 44 px high and 24 px wide; the current one `aria-current="true"`, bold and underlined.
// On the home page it is in the header's row and the header is one row; on every other page it is
// in a strip above the header. Nothing in the header opens a language panel. At 320, 360, 768 and
// 1280 px, in four languages, with JavaScript on and off.
import { paths, type Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { settle } from './support/page-check.js'

const ORDER = ['fa', 'en', 'ar', 'tg'] as const
const NAMES: Record<Lang, string> = { fa: 'فارسی', en: 'English', ar: 'العربية', tg: 'Тоҷикӣ' }
const DIR: Record<Lang, string> = { fa: 'rtl', en: 'ltr', ar: 'rtl', tg: 'ltr' }
const WIDTHS = [320, 360, 768, 1280] as const

interface Case {
  path: string
  /** Where the page is served in this test: the booking page, which the backend serves, is
   *  rendered by the same renderer in the fixture gallery. */
  url: string
  home: boolean
  /** The languages the page exists in, each with its address. */
  langs: { lang: Lang; href: string }[]
}

function cases(lang: Lang): Case[] {
  const key = (href: (l: Lang) => string, home = false, url = href(lang)): Case => ({
    path: href(lang),
    url,
    home,
    langs: ORDER.map((l) => ({ lang: l, href: href(l) })),
  })
  const gallery = `${lang === 'fa' ? '' : `/${lang}`}/_gallery/booking/`
  const out = [key(paths.home, true), key(paths.office), key(paths.booking, false, gallery)]
  if (lang === 'fa' || lang === 'en') {
    const topic = (l: 'fa' | 'en') => paths.topic(l, 'strabismus', 'children')
    out.push({
      path: topic(lang),
      url: topic(lang),
      home: false,
      langs: (['fa', 'en'] as const).map((l) => ({ lang: l, href: topic(l) })),
    })
  }
  return out
}

interface Seen {
  lists: number
  inHeaderRow: boolean
  stripBeforeHeader: boolean
  stripHeight: number
  headerRow: number
  oneRow: boolean
  panels: number
  links: {
    lang: string | null
    dir: string | null
    hreflang: string | null
    href: string | null
    text: string
    current: string | null
    visible: boolean
    left: number
    right: number
    top: number
    bottom: number
    width: number
    height: number
    weight: number
    line: string
  }[]
}

function look(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const list = document.querySelector('.langs')
    const row = document.querySelector('.top .top__in')
    const strip = document.querySelector('.langbar')
    const rowBox = row?.getBoundingClientRect()
    // One row: every shown child of the header's row overlaps the others in height.
    const kids = [...(row?.children ?? [])]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0)
    const top = Math.max(...kids.map((r) => r.top))
    const bottom = Math.min(...kids.map((r) => r.bottom))
    return {
      lists: document.querySelectorAll('.langs').length,
      inHeaderRow: list?.parentElement === row,
      stripBeforeHeader:
        strip !== null &&
        strip.contains(list) &&
        strip.nextElementSibling?.tagName === 'HEADER' &&
        strip.previousElementSibling?.matches('a.skip') === true,
      stripHeight: strip?.getBoundingClientRect().height ?? 0,
      headerRow: rowBox?.height ?? 0,
      oneRow: top < bottom,
      // Anything that could open a language panel: a disclosure other than the menu, a
      // summary or a button in the list, or a control that says it expands something.
      panels: document.querySelectorAll(
        'header details:not(.menu), .langbar details, .langs :is(details, summary, button, [aria-expanded], [popover])',
      ).length,
      links: [...document.querySelectorAll<HTMLAnchorElement>('.langs a')].map((a) => {
        const r = a.getBoundingClientRect()
        const after = getComputedStyle(a, '::after')
        return {
          lang: a.getAttribute('lang'),
          dir: a.getAttribute('dir'),
          hreflang: a.getAttribute('hreflang'),
          href: a.getAttribute('href'),
          text: a.textContent.trim(),
          current: a.getAttribute('aria-current'),
          visible: a.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
          weight: Number(getComputedStyle(a).fontWeight),
          line: after.content === 'none' ? 'none' : `${after.height} ${after.backgroundColor}`,
        }
      }),
    }
  })
}

for (const lang of ORDER)
  for (const js of [true, false])
    test(`DS-32 ${lang}, JavaScript ${js ? 'on' : 'off'}: every name on screen at 320, 360, 768 and 1280 px, plain links, the current one marked; nothing opens`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js })
      const page = await context.newPage()
      try {
        for (const c of cases(lang))
          for (const width of WIDTHS) {
            const at = `${c.path} at ${String(width)} px`
            await page.setViewportSize({ width, height: 640 })
            await page.goto(`${baseUrl('sample')}${c.url}`)
            await page.evaluate(() => document.fonts.ready)
            await settle(page)
            const seen = await look(page)
            expect(seen.lists, at).toBe(1)
            expect(seen.panels, `${at}: a control that opens`).toBe(0)
            if (c.home) {
              expect(seen.inHeaderRow, `${at}: in the header's row`).toBe(true)
              expect(seen.oneRow, `${at}: the header is one row`).toBe(true)
              expect(seen.headerRow, `${at}: header row height`).toBeLessThanOrEqual(61)
            } else {
              expect(seen.stripBeforeHeader, `${at}: strip between skip link and header`).toBe(true)
              expect(seen.stripHeight, `${at}: strip height`).toBeGreaterThanOrEqual(44)
              expect(seen.stripHeight, `${at}: strip height`).toBeLessThanOrEqual(46)
            }
            expect(
              seen.links.map((l) => l.lang),
              at,
            ).toEqual(c.langs.map((l) => l.lang))
            for (const [i, l] of seen.links.entries()) {
              const want = c.langs[i]
              if (want === undefined) throw new Error(`${at}: link ${String(i)} not expected`)
              const name = `${at}: ${want.lang}`
              expect(l.text, name).toBe(NAMES[want.lang])
              expect(l.dir, name).toBe(DIR[want.lang])
              expect(l.hreflang, name).toBe(want.lang)
              expect(l.href, name).toBe(want.href)
              expect(l.visible, name).toBe(true)
              expect(l.left, name).toBeGreaterThanOrEqual(0)
              expect(l.right, name).toBeLessThanOrEqual(width)
              expect(l.top, name).toBeGreaterThanOrEqual(0)
              expect(l.bottom, `${name}: in the first screen`).toBeLessThanOrEqual(640)
              expect(l.height, name).toBeGreaterThanOrEqual(44)
              expect(l.width, name).toBeGreaterThanOrEqual(24)
              if (want.lang === lang) {
                expect(l.current, name).toBe('true')
                expect(l.weight, `${name}: bold`).toBeGreaterThanOrEqual(700)
                expect(l.line, `${name}: the ochre line under it`).toBe('2px rgb(230, 176, 74)')
              } else {
                expect(l.current, name).toBeNull()
                expect(l.weight, name).toBeLessThan(700)
                expect(l.line, name).toBe('none')
              }
            }
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
              `${at}: sideways scrolling`,
            ).toBeLessThanOrEqual(width)
          }
      } finally {
        await context.close()
      }
    })

test('DS-32: with JavaScript off a name is a plain link to the same page in that language', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  try {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${baseUrl('sample')}/en/office/`)
    await page.locator('.langs a[hreflang="tg"]').click()
    await expect(page).toHaveURL(/\/tg\/office\/$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'tg')
    await page.locator('.langs a[hreflang="fa"]').click()
    await expect(page).toHaveURL(/\/office\/$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
    await page.goto(`${baseUrl('sample')}/strabismus/children/`)
    await page.locator('.langs a[hreflang="en"]').click()
    await expect(page).toHaveURL(/\/en\/strabismus\/children\/$/)
  } finally {
    await context.close()
  }
})

for (const path of ['/', '/en/office/', '/ar/_gallery/booking/', '/strabismus/children/'])
  test(`DS-32, design "Language list": the list comes right after the skip link in Tab order, with a visible focus ring (${path})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${baseUrl('sample')}${path}`)
    await page.keyboard.press('Tab')
    await expect(page.locator('a.skip')).toBeFocused()
    await page.keyboard.press('Tab')
    const first = page.locator('.langs a').first()
    await expect(first).toBeFocused()
    expect(await first.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    await page.keyboard.press('Tab')
    await expect(page.locator('.langs a').nth(1)).toBeFocused()
  })

// A name the page's own fonts cannot draw is in the visitor's system font (F9, DS-8), whose width
// differs by machine: this pipeline's Linux draws them wider than macOS. So that the answer does
// not depend on the machine, each such name is given a fixed width: what macOS draws under 30rem
// (45, 58, 47 and 60 px, measured on the product in cr-4-T3) and 3 px more.
const REFERENCE: Record<Lang, number> = { fa: 48, en: 61, ar: 50, tg: 63 }
for (const lang of ORDER)
  test(`DS-32 ${lang}: the home header stays one row at 320 and 360 px with the other names at their reference width`, async ({
    page,
  }) => {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl('sample')}${paths.home(lang)}`)
      await page.evaluate(() => document.fonts.ready)
      await settle(page)
      await page.evaluate((reference) => {
        for (const a of document.querySelectorAll<HTMLElement>('.top .langs a.sys')) {
          a.style.boxSizing = 'border-box'
          a.style.inlineSize = `${String(reference[a.lang as keyof typeof reference])}px`
        }
      }, REFERENCE)
      const seen = await look(page)
      expect(seen.oneRow, `${String(width)} px`).toBe(true)
      expect(seen.headerRow, `${String(width)} px`).toBeLessThanOrEqual(61)
      for (const l of seen.links) {
        expect(l.left, `${String(width)} px ${String(l.lang)}`).toBeGreaterThanOrEqual(0)
        expect(l.right, `${String(width)} px ${String(l.lang)}`).toBeLessThanOrEqual(width)
      }
    }
  })
