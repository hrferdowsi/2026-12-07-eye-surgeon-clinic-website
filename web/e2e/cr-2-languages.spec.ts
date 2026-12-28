// cr-2-T6 in the browser: the Arabic and Tajik key pages pass the page checks (axe at 360 and
// 1280 px, no sideways scroll, reduced motion, no script); the header one row at 320 and 360 px
// (DS-6, amended in cr-4); which pages download the Tajik font files (DS-8). The cr-2 switch
// (DS-3, DS-4) is retired in cr-4; the language control is in languages.spec.ts (DS-94).
import { paths, type Lang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const config = testConfig('sample')
// (cr-6-4) The configured areas, six since cr-6, rather than a pinned list.
const AREAS = config.areas.list.map((a) => a.id)
const KEY = (lang: Lang) => [
  paths.home(lang),
  paths.about(lang),
  paths.office(lang),
  paths.abroad(lang),
  paths.privacy(lang),
  ...AREAS.map((a) => paths.area(lang, a)),
]

for (const lang of ['ar', 'tg'] as const)
  for (const path of KEY(lang))
    test(`DS-7, criterion 9: the page checks pass on ${path}`, async ({ browser }) => {
      expect(await checkPage(browser, `${baseUrl('sample')}${path}`)).toEqual([])
    })

// (cr-4-5) The four-language switch of DS-3 and DS-4 is retired, and its tests with it: the
// language control that replaced it is tested in languages.spec.ts (DS-94).

for (const lang of ['ar', 'tg'] as const)
  for (const width of [320, 360])
    test(`DS-6 (amended cr-4): the ${lang} office page's header is one row at ${String(width)} px: mark, name, menu; the languages in the strip above it`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 })
      await page.goto(`${baseUrl('sample')}${paths.office(lang)}`)
      const rows = await page.evaluate(() => {
        const boxes = ['.top .brand', '.top .menu > summary'].map((s) => {
          const el = document.querySelector(s)
          if (el === null) throw new Error(`no ${s}`)
          return el.getBoundingClientRect()
        })
        const vw = document.documentElement.clientWidth
        const top = Math.max(...boxes.map((b) => b.top))
        const bottom = Math.min(...boxes.map((b) => b.bottom))
        const strip = document.querySelector('.langbar')
        return {
          stripFirst: strip?.nextElementSibling?.tagName === 'HEADER',
          oneRow: top < bottom,
          inside: boxes.every((b) => b.left >= -1 && b.right <= vw + 1),
          roleShown:
            getComputedStyle(document.querySelector('.top .brand span span') ?? document.body)
              .display !== 'none',
        }
      })
      expect(rows).toEqual({ stripFirst: true, oneRow: true, inside: true, roleShown: false })
    })

/** The font files a page downloads, with the language panel open (its names are in other
 *  scripts). */
async function fontsLoaded(page: Page, path: string): Promise<{ url: string; bytes: number }[]> {
  const fonts: { url: string; bytes: number }[] = []
  page.on('response', (res) => {
    if (!res.url().endsWith('.woff2')) return
    void res.body().then((b) => fonts.push({ url: res.url(), bytes: b.length }))
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.locator('.lang > summary').click()
  await expect(page.locator('.lang__panel a').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  return fonts
}

for (const path of ['/fa/', '/en/', '/ar/', '/ar/office/'])
  test(`DS-8: ${path} does not download the Tajik font files, with «Тоҷикӣ» in the open language panel`, async ({
    page,
  }) => {
    const fonts = await fontsLoaded(page, path)
    expect(fonts.length).toBeGreaterThan(0)
    expect(fonts.filter((f) => f.url.includes('noto-sans'))).toEqual([])
  })

test('DS-8: the Tajik home page draws with Noto Sans and downloads only its files', async ({
  page,
}) => {
  const fonts = await fontsLoaded(page, '/tg/')
  expect(
    fonts.every((f) => f.url.includes('noto-sans')),
    JSON.stringify(fonts),
  ).toBe(true)
  // The 90 kB budget is not met by the stock files (change request tajik-font-budget): the sum
  // is reported here, not asserted against the budget.
  const total = fonts.reduce((n, f) => n + f.bytes, 0)
  test.info().annotations.push({ type: 'tajik font bytes', description: String(total) })
  expect(
    await page.evaluate(() => getComputedStyle(document.body).fontFamily.startsWith('"Noto Sans"')),
  ).toBe(true)
})
