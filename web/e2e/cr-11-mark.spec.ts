// (cr-11-T97; BA-132, BA-133, DS-151, DS-153) The leaves mark in the public header, with its switch
// on and off: its size, place and clear space, the header's height, the link's name, size and
// focus, large text, and where the controls stand.
import { paths } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const WIDTHS = [
  320, 359, 360, 374, 375, 479, 480, 639, 640, 767, 768, 799, 800, 831, 832, 919, 920, 1023, 1024,
  1119, 1120, 1280,
] as const

/** The mark, the distance to the nearest other thing of the header, and the row. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector('.top .top__in')
    const mark = document.querySelector('.top .mark')
    if (row === null) throw new Error('no header')
    const box = (e: Element) => e.getBoundingClientRect()
    const shown = (e: Element) => e.checkVisibility() && box(e).width > 2
    const m = mark === null ? null : box(mark)
    const others = [
      ...document.querySelectorAll('.top .brand b, .top .brand span span, .top__in > :not(.brand)'),
    ]
      .filter(shown)
      .map((e) => (e.matches('details') ? (e.querySelector('summary') ?? e) : e))
      .filter((e) => !e.matches('.langnote'))
    const gap =
      m === null
        ? null
        : Math.min(...others.map((e) => Math.max(box(e).left - m.right, m.left - box(e).right)))
    const role = document.querySelector('.top .brand span span')
    const range = document.createRange()
    if (role !== null) range.selectNodeContents(role)
    const rtl = document.documentElement.dir === 'rtl'
    const last = others.at(-1)
    return {
      mark: m === null ? null : { w: m.width, h: m.height },
      gap,
      edge: m === null ? null : rtl ? innerWidth - m.right : m.left,
      height: Math.round(box(row).height),
      roleLines:
        role === null || !shown(role)
          ? 0
          : new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size,
      end: last === undefined ? NaN : rtl ? box(last).left : innerWidth - box(last).right,
      over: document.documentElement.scrollWidth - innerWidth,
      moves:
        mark === null
          ? []
          : [getComputedStyle(mark).transform, getComputedStyle(mark).animationName],
    }
  })

for (const lang of LANGS)
  for (const home of [true, false]) {
    const path = home ? paths.home(lang) : paths.office(lang)
    test(`DS-151, DS-153 ${path}: the mark at 28 px with 12 px clear on every side; the same rows and the controls in the same place with it off`, async ({
      page,
    }) => {
      for (const width of WIDTHS) {
        const at = `${path} at ${String(width)} px`
        await page.setViewportSize({ width, height: 800 })
        await page.goto(`${baseUrl('sample')}${path}`)
        await page.evaluate(() => document.fonts.ready)
        const on = await measure(page)
        expect(on.mark?.h, at).toBeCloseTo(28, 0)
        expect(on.mark?.w, at).toBeCloseTo(40.6, 0)
        expect(on.moves, at).toEqual(['none', 'none'])
        expect(on.gap, at).toBeGreaterThanOrEqual(11.9)
        expect(on.edge, at).toBeGreaterThanOrEqual(12)
        expect(on.over, at).toBeLessThanOrEqual(0)
        expect(on.roleLines, at).toBeLessThanOrEqual(1)
        expect(on.height, at).toBe(home || width >= 768 ? 60 : 52)
        await page.goto(`${baseUrl('markoff')}${path}`)
        await page.evaluate(() => document.fonts.ready)
        const off = await measure(page)
        expect(off.mark, at).toBeNull()
        expect(off.height, at).toBe(on.height)
        expect(Math.abs(off.end - on.end), at).toBeLessThanOrEqual(1)
        await expect(page.locator('.top .brand')).toHaveCount(home ? 0 : 1)
      }
    })
  }

for (const lang of LANGS)
  test(`BA-132 ${lang}: on the home page the mark is a link named by his name, 41 by 44 px or more, with a visible focus`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`${baseUrl('sample')}${paths.home(lang)}`)
    const link = page.getByRole('banner').getByRole('link', {
      name: testConfig('sample').doctor.name[lang],
      exact: true,
    })
    await expect(link).toHaveAttribute('aria-current', 'page')
    const box = await link.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(40.5)
    expect(box?.height).toBeGreaterThanOrEqual(44)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    expect(await link.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe('none')
    const problems: Problems = []
    await settle(page)
    await axe(page, lang, problems)
    expect(problems).toEqual([])
  })

for (const variant of ['sample', 'markoff'] as const)
  test(`DS-52: at 320 px with 200% text the header cuts nothing and no page scrolls sideways (${variant})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const bad: string[] = []
    for (const lang of LANGS)
      for (const path of [paths.home(lang), paths.office(lang), paths.about(lang)]) {
        await page.goto(`${baseUrl(variant)}${path}`)
        const seen = await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
          return {
            over: document.documentElement.scrollWidth - innerWidth,
            out: [...document.querySelectorAll('.top :is(.mark, .brand b), .top summary')]
              .filter((e) => e.checkVisibility())
              .filter((e) => {
                const r = e.getBoundingClientRect()
                return r.width > 2 && (r.left < -1 || r.right > innerWidth + 1)
              }).length,
          }
        })
        if (seen.over > 0 || seen.out > 0) bad.push(`${path} ${JSON.stringify(seen)}`)
      }
    expect(bad).toEqual([])
  })
