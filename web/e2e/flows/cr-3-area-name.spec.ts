// cr-3 (DS-29, DS-17): the squint area's longer name is whole wherever it shows, at 320, 360, 768
// and 1280 px: the menu panel, the footer's treatments list, the home areas line, the home and
// about rows, the area and topic breadcrumbs, the topic side-list heading, and the reason choice
// on the booking and call-request forms (booking page) and the contact form (abroad page). Whole
// means: every line of it inside the viewport, not clipped by any box that hides overflow, never
// ended with an ellipsis; and no page scrolls sideways. The reason choice is one line beside its
// drawing in Persian, English and Arabic and at most two in Tajik. The name is read from the
// content file, so a change of wording does not break this test. The booking page is looked at
// without script, where both of its steps show (the reason is in the second).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import type { Browser } from '@playwright/test'
import { expect, test } from './product.js'

const WIDTHS = [320, 360, 768, 1280] as const

function squintName(lang: Lang): string {
  const file = fileURLToPath(
    new URL(`../../../content/${lang}/areas/strabismus.md`, import.meta.url),
  )
  const name = /^name: "(.*)"$/m.exec(readFileSync(file, 'utf8'))?.[1]
  if (name === undefined) throw new Error(`${file}: no name`)
  return name
}

/** Where the name must show on a page, by a selector each occurrence is looked for in. */
interface Place {
  what: string
  within: string
}
const MENU: Place = { what: 'menu panel', within: '.top .menu__panel' }
const FOOT: Place = { what: 'footer treatments list', within: '.foot' }
const CRUMBS: Place = { what: 'breadcrumb', within: 'nav.crumbs, .crumbs' }
const REASON: Place = { what: 'reason choice', within: '.choice' }

interface PageSpec {
  path: string
  places: Place[]
  script: boolean
}

function pagesOf(lang: Lang): PageSpec[] {
  const core = lang === 'fa' || lang === 'en'
  const pages: PageSpec[] = [
    {
      path: paths.home(lang),
      places: [
        MENU,
        FOOT,
        { what: 'home areas line', within: '.hero' },
        { what: 'home rows', within: 'main a.area, main .areas' },
      ],
      script: true,
    },
    { path: paths.area(lang, 'strabismus'), places: [MENU, FOOT, CRUMBS], script: true },
    { path: paths.abroad(lang), places: [MENU, FOOT, REASON], script: true },
  ]
  pages.push({
    path: paths.about(lang),
    // (cr-11-T87) the page lists his operations in his own words, not the areas' names
    places: [MENU, FOOT],
    script: true,
  })
  if (core)
    pages.push(
      ...['children', 'lazy-eye'].map((slug) => ({
        path: paths.topic(lang, 'strabismus', slug),
        places: [MENU, FOOT, CRUMBS, { what: 'side-list heading', within: 'aside, .side' }],
        script: true,
      })),
      { path: paths.booking(lang), places: [MENU, FOOT, REASON], script: false },
    )
  return pages
}

interface Seen {
  where: string[]
  problems: string[]
  reasonLines: number[]
  scroll: number
}

async function look(
  browser: Browser,
  url: string,
  width: number,
  script: boolean,
  name: string,
  places: Place[],
): Promise<Seen> {
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    javaScriptEnabled: script,
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    const res = await page.goto(url)
    expect(res?.status(), url).toBe(200)
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.top .menu > summary').click()
    // (cr-11-T86) below 64rem the areas are a closed group under the site's own pages
    const group = page.locator('.mareas > summary')
    if (await group.isVisible()) await group.click()
    return await page.evaluate(
      ({ name, places }) => {
        const vw = document.documentElement.clientWidth
        const problems: string[] = []
        const where: string[] = []
        const reasonLines: number[] = []
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
          const raw = n.textContent ?? ''
          const start = raw.indexOf(name)
          const el = n.parentElement
          if (start < 0 || el === null) continue
          if (el.closest('script, template, noscript, .vh, .skip') !== null) continue
          if (!el.checkVisibility()) continue
          const range = document.createRange()
          range.setStart(n, start)
          range.setEnd(n, start + name.length)
          const rects = [...range.getClientRects()].filter((r) => r.width > 0)
          const label = places.find((p) => el.closest(p.within) !== null)?.what ?? el.tagName
          where.push(label)
          for (const r of rects)
            if (r.left < -0.5 || r.right > vw + 0.5)
              problems.push(`${label}: a line runs from ${String(r.left)} to ${String(r.right)}`)
          for (
            let a: HTMLElement | null = el;
            a !== null && a !== document.body;
            a = a.parentElement
          ) {
            const cs = getComputedStyle(a)
            if (cs.textOverflow === 'ellipsis' && a.scrollWidth > a.clientWidth)
              problems.push(`${label}: ended with an ellipsis in <${a.tagName}>`)
            if (/hidden|clip/.test(cs.overflowX + cs.overflowY)) {
              const box = a.getBoundingClientRect()
              for (const r of rects)
                if (
                  r.left < box.left - 0.5 ||
                  r.right > box.right + 0.5 ||
                  r.top < box.top - 0.5 ||
                  r.bottom > box.bottom + 0.5
                )
                  problems.push(`${label}: cut by <${a.tagName} class="${a.className}">`)
            }
          }
          if (label === 'reason choice')
            reasonLines.push(new Set(rects.map((r) => Math.round(r.bottom))).size)
        }
        return { where, problems, reasonLines, scroll: document.documentElement.scrollWidth }
      },
      { name, places },
    )
  } finally {
    await context.close()
  }
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`DS-29, DS-17: the squint area's name is whole in every place it shows, at ${WIDTHS.join(', ')} px, with no sideways scroll (${lang})`, async ({
    browser,
    product,
  }) => {
    const name = squintName(lang)
    for (const spec of pagesOf(lang))
      for (const width of WIDTHS) {
        const at = `${spec.path} at ${String(width)} px`
        const seen = await look(
          browser,
          `${product.url}${spec.path}`,
          width,
          spec.script,
          name,
          spec.places,
        )
        for (const place of spec.places)
          expect(seen.where, `${at}: ${place.what}`).toContain(place.what)
        expect(seen.problems, at).toEqual([])
        expect(seen.scroll, at).toBeLessThanOrEqual(width)
        for (const lines of seen.reasonLines)
          expect(lines, `${at}: reason choice lines`).toBeLessThanOrEqual(lang === 'tg' ? 2 : 1)
      }
  })
