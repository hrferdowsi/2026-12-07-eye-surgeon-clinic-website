// (cr-4-3, cr-4-8, cr-4-T10) The footer's icons, the line for visitors outside Iran and the profile
// glyphs. DS-36: a pin before the address (or the office link), a clock before the hours, a phone
// before the number and a plane before the new line; the profile links are two 44 by 44 px glyph
// links with marketing's accessible names and no visible word, in the footer and on the about
// pages; no page requests an icon file, icon font or anything from another origin. DS-37, BA-30:
// on every public page in four languages the line links to the abroad page of the same language
// (the contact page in Arabic and Tajik), in the served HTML, and the "Site" list does not repeat
// it; the menu's clinic links have it too. axe at 360 and 1280 px.
import { paths, type Lang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { axe, settle, type Problems } from './support/page-check.js'

const config = testConfig('sample')
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const AREAS = config.areas.list.map((a) => a.id)
const keyPages = (lang: Lang) => [
  paths.home(lang),
  paths.about(lang),
  paths.office(lang),
  paths.abroad(lang),
  paths.privacy(lang),
  ...AREAS.map((a) => paths.area(lang, a)),
]
const corePages = (lang: 'fa' | 'en') => [
  paths.articles(lang),
  paths.questions(lang),
  paths.topic(lang, 'strabismus', 'lazy-eye'),
]
const pagesOf = (lang: Lang) =>
  lang === 'fa' || lang === 'en' ? [...keyPages(lang), ...corePages(lang)] : keyPages(lang)

/** The drawings the footer's first column shows, by their first path, in order. */
const ICON_START: Record<'pin' | 'clock' | 'phone' | 'plane', string> = {
  pin: 'M12 21s',
  clock: 'M12 7.5V12',
  phone: 'M5 4h3.5',
  plane: 'M3 13.5 21 5',
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.evaluate(() => document.fonts.ready)
}

for (const lang of LANGS)
  test(`DS-37, BA-30 ${lang}: every public page's footer and menu link the outside-Iran line to the page of the same language, in the served HTML; "Site" does not repeat it`, async ({
    request,
  }) => {
    const t = dict(lang).footer
    const href = paths.abroad(lang)
    for (const path of pagesOf(lang)) {
      const html = await (await request.get(`${baseUrl('sample')}${path}`)).text()
      const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
      const first = footer.slice(0, footer.indexOf('<nav'))
      expect(first, path).toContain(`<li class="foot__out">`)
      expect(first, path).toContain(`<a href="${href}">${t.outside.link}</a>`)
      expect(first.indexOf('href="tel:'), `${path}: after the number`).toBeLessThan(
        first.indexOf('foot__out'),
      )
      const site = footer.slice(footer.lastIndexOf('<nav'))
      expect(site, `${path}: "Site" does not repeat it`).not.toContain(`href="${href}"`)
      const menu = /<nav class="menu__panel[^"]*"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? ''
      expect(menu, `${path}: the menu's clinic links`).toContain(`href="${href}"`)
    }
  })

for (const lang of LANGS)
  test(`DS-36 ${lang}: the footer's four icons, the profile glyphs at 44 by 44 px with their accessible names in the footer and on the about page, no icon file or other origin`, async ({
    page,
  }) => {
    const t = dict(lang).footer.profiles
    const requests: string[] = []
    page.on('request', (r) => requests.push(r.url()))
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const path of [paths.home(lang), paths.about(lang), paths.office(lang)]) {
        await open(page, path)
        const where = `${path} at ${String(width)} px`
        const icons = await page
          .locator('footer .foot__facts li > svg.icon path:first-of-type')
          .evaluateAll((els) => els.map((e) => e.getAttribute('d') ?? ''))
        // The office page has no address and no office link in its footer (DS-2).
        const expected =
          path === paths.office(lang)
            ? ['clock', 'phone', 'plane']
            : (['pin', 'clock', 'phone', 'plane'] as const)
        expect(
          icons.map((d) => Object.entries(ICON_START).find(([, s]) => d.startsWith(s))?.[0]),
          where,
        ).toEqual(expected)
        const places =
          path === paths.about(lang)
            ? [page.locator('footer .social'), page.locator('main .social')]
            : [page.locator('footer .social')]
        for (const place of places) {
          for (const key of ['instagram', 'linkedin'] as const) {
            const href = config.links[key]
            if (href === null) continue
            const link = place.getByRole('link', { name: t[key].name, exact: true })
            await expect(link, where).toHaveAttribute('href', href)
            await expect(link, where).toHaveAttribute('title', t[key].text)
            expect((await link.innerText()).trim(), `${where}: no visible word`).toBe('')
            await link.scrollIntoViewIfNeeded()
            const box = await link.boundingBox()
            expect(box?.width, `${where}: ${key} width`).toBe(44)
            expect(box?.height, `${where}: ${key} height`).toBe(44)
          }
        }
      }
    }
    const origin = new URL(baseUrl('sample')).origin
    for (const url of requests) {
      const { pathname } = new URL(url)
      expect(new URL(url).origin, url).toBe(origin)
      // The site's own tab icon (favicon.svg, favicon.ico, apple-touch-icon.png) is the only
      // file of its kind; nothing else is an icon, sprite or drawing file.
      if (/^\/(favicon\.(svg|ico)|apple-touch-icon\.png)$/.test(pathname)) continue
      expect(url, 'no icon file or icon font').not.toMatch(/icon|sprite|\.svg(\?|$)/i)
    }
  })

for (const lang of LANGS)
  for (const width of [360, 1280])
    test(`DS-36 ${lang}: axe finds no violation on the about page with the new footer (${String(width)} px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width < 768 ? 640 : 800 })
      await open(page, paths.about(lang))
      await settle(page)
      const problems: Problems = []
      await axe(page, `${lang} about, ${String(width)} px`, problems)
      expect(problems).toEqual([])
    })

// (cr-6-5) The profile glyphs sit on the label's line: each drawing's vertical centre is within
// 2 px of the "Dr Ferdousi on:" text's, in four languages, at 360 and 1280 px.
for (const lang of LANGS)
  for (const width of [360, 1280])
    test(`cr-6-5 ${lang}: the footer's profile glyphs are centred on the label's line (${String(width)} px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await open(page, paths.home(lang))
      const line = page.locator('footer .social')
      await line.scrollIntoViewIfNeeded()
      const label = await line.locator('> span').boundingBox()
      expect(label).not.toBeNull()
      const middle = (b: { y: number; height: number }) => b.y + b.height / 2
      const glyphs = await line.locator('a svg').all()
      expect(glyphs.length).toBeGreaterThan(0)
      for (const glyph of glyphs) {
        const box = await glyph.boundingBox()
        expect(box).not.toBeNull()
        if (label === null || box === null) continue
        expect(Math.abs(middle(box) - middle(label))).toBeLessThanOrEqual(2)
      }
    })
