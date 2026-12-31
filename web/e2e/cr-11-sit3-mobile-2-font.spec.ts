// (bug cr-11-sit3-mobile-2, the second time; standards 13h) The users page while its web font is on the
// way. On macOS the page's fallback faces are matched to the web font's width; CI's Linux has none for
// Persian (styles/fonts.ts), and there the page still moved. So the page is also opened with the faces'
// local() sources taken out, and with faces narrower and wider than the web font. The Mac's own Persian
// font is only 4 % wider than ours; faces a quarter wider move the old page as CI's Linux did (0.079 at
// 320 px, 0.115 at 360, 0.212 at 480; CI: 0.079, 0.113, 0.207).
import { expect, test, type Browser, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const users = (lang: L) => `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/admin-users/`

const scaled = (css: string, by: number) =>
  css.replace(/size-adjust:([\d.]+)%/g, (_, n: string) => `size-adjust:${String(Number(n) * by)}%`)
const FACES = {
  'as served': (css: string) => css,
  'no matched font': (css: string) => css.replace(/src:local\([^;]*;/g, 'src:local("none here");'),
  narrower: (css: string) => scaled(css, 0.85),
  wider: (css: string) => scaled(css, 1.25),
}

/** A page whose font files answer with `font`, and whose fallback faces are changed by `change`. */
async function openWith(
  browser: Browser,
  change: (css: string) => string,
  font: 'late' | 'never',
): Promise<Page> {
  // The page's own policy knows its style sheet by its hash.
  const page = await browser.newPage({ bypassCSP: true })
  await page.route(/\.woff2(\?|$)/, async (route) => {
    if (font === 'never') return route.abort()
    await new Promise((done) => setTimeout(done, 900))
    return route.continue()
  })
  await page.route(/\/_gallery\//, async (route) => {
    const answer = await route.fetch()
    const body = await answer.text()
    expect(body, 'the faces are in the page').toMatch(/src:local\(/)
    await route.fulfill({ response: answer, body: change(body) })
  })
  return page
}

const heading = (page: Page) =>
  page.evaluate(() => {
    const height = (s: string) => document.querySelector(s)?.getBoundingClientRect().height ?? -1
    return [height('.daybar'), height('.uhead')]
  })

test('bug cr-11-sit3-mobile-2: the heading of the users page has one height in any font', async ({
  browser,
  page,
}) => {
  test.slow()
  const widths = [320, 360, 390, 412, 430, 440, 479, 480, 540, 600, 639, 640, 700, 767, 768, 1024]
  const own = new Map<string, number[]>()
  for (const lang of LANGS) {
    await page.goto(users(lang))
    await page.evaluate(() => document.fonts.ready)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 740 })
      own.set(`${lang} ${String(width)}`, await heading(page))
    }
  }
  const other: string[] = []
  for (const [name, change] of Object.entries(FACES)) {
    const theirs = await openWith(browser, change, 'never')
    for (const lang of LANGS) {
      await theirs.goto(users(lang))
      for (const width of widths) {
        await theirs.setViewportSize({ width, height: 740 })
        const at = `${lang} ${String(width)}`
        const now = await heading(theirs)
        const web = own.get(at) ?? []
        // A button's edge falls on another part of a pixel in another font; a row is 40 px and more.
        if (now.length !== web.length || now.some((h, i) => Math.abs(h - (web[i] ?? -1)) > 1))
          other.push(`${at} ${name}: ${now.join(' ')}, not ${web.join(' ')}`)
      }
    }
    await theirs.close()
  }
  expect(other).toEqual([])
})

for (const [name, langs] of [
  ['as served', LANGS],
  // Linux has fonts of the English face's width, and none for Persian.
  ['no matched font', ['fa']],
  ['wider', ['fa']],
] as const)
  test(`bug cr-11-sit3-mobile-2: the users page does not move when the font comes late (${name})`, async ({
    browser,
  }) => {
    test.slow()
    const page = await openWith(browser, FACES[name], 'late')
    const moved: string[] = []
    for (const width of [320, 360, 390, 412, 430, 440, 479, 480, 600])
      for (const lang of langs) {
        await page.setViewportSize({ width, height: 740 })
        await page.goto(users(lang), { waitUntil: 'commit' })
        await page.waitForLoadState('load')
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(200)
        const shift = await page.evaluate(
          () =>
            new Promise<number>((done) => {
              let sum = 0
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) sum += Number(Reflect.get(e, 'value'))
              }).observe({ type: 'layout-shift', buffered: true })
              setTimeout(() => {
                done(sum)
              }, 100)
            }),
        )
        if (shift > 0.05) moved.push(`${lang} ${String(width)}: ${shift.toFixed(3)}`)
      }
    await page.close()
    expect(moved).toEqual([])
  })
