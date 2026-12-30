// (cr-11-T49, standards 13h) The record's page while the web font is on its way, on a machine with
// none of the fonts we match and a wide system font: the page stays within the standard's 0.1 when
// the font comes. The wide font is the page's own at 115 %, the widest `npm run test:perf` judges,
// so that every machine measures the same: the Linux runner's Verdana drew Persian about 1.45 as
// wide, which no phone does.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { baseUrl, readManifest, outDir } from './support/env.js'

const STATES = [
  'record-details',
  'record-details-account-email',
  'record-details-admin-archived',
  'record-links',
  // (cr-11-T130) The months wrap by the width of their names.
  'record-emails-settle',
  'record-emails-taken',
  'record-similar',
  'portal-staff-patients',
  'portal-staff-booking-month',
  'portal-staff-booking-month-chosen',
]

const LIMIT = 0.1

/** The page's own web font under another name, wider, and in the page. Even so it is drawn a moment
 *  after the first paint, which a visitor's own font is not: the count starts once it is there. */
function wideFace(lang: 'fa' | 'en'): string {
  const { publicDir } = readManifest(outDir('sample'))
  const dir = join(outDir('sample'), publicDir, 'assets')
  const start = lang === 'fa' ? 'vazirmatn' : 'atkinson'
  const file = readdirSync(dir).find((f) => f.startsWith(start) && f.endsWith('.woff2'))
  if (file === undefined) throw new Error(`no ${start} font in ${dir}`)
  const data = readFileSync(join(dir, file)).toString('base64')
  return `@font-face{font-family:"wide stand-in";src:url(data:font/woff2;base64,${data});font-weight:400 800;size-adjust:115%}`
}

for (const lang of ['fa', 'en'] as const)
  test(`cr-11-T49 (${lang}): the web font moves the record's and the phone booking's pages by at most 0.1, at 320 to 1280 px`, async ({
    browser,
  }) => {
    test.setTimeout(240_000)
    const moved: string[] = []
    const face = wideFace(lang)
    for (const id of STATES)
      for (const width of [320, 360, 412, 768, 1280]) {
        // Renaming a font changes the inlined stylesheet, which the policy's hash would refuse.
        const context = await browser.newContext({
          viewport: { width, height: 823 },
          bypassCSP: true,
        })
        const page = await context.newPage()
        const url = `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
        await page.route(/\.(js|woff2)$/, async (route) => {
          await new Promise((r) => setTimeout(r, 800))
          await route.continue()
        })
        await page.route(url, async (route) => {
          const response = await route.fetch()
          const html = await response.text()
          expect(html).toContain('local("Liberation Sans")')
          await route.fulfill({
            response,
            body: html
              .replace(/local\("[^"]*"\)/g, 'local("none")')
              .replaceAll('system-ui', '"wide stand-in"')
              // The test portal's line is every page's and goes when the portal is live. It wraps
              // by the font too (0.057 in English at 412 px): reported, not judged here.
              .replace('</head>', `<style>${face}.testline{white-space:nowrap}</style></head>`),
          })
        })
        await page.addInitScript(() => {
          const shifts: { at: number; value: number }[] = []
          Reflect.set(window, '__shifts', shifts)
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              shifts.push({ at: e.startTime, value: Number(Reflect.get(e, 'value')) })
          }).observe({ type: 'layout-shift', buffered: true })
          const drawn = () => new Promise((done) => requestAnimationFrame(done))
          // `interactive` comes before the late scripts, DOMContentLoaded after them.
          document.addEventListener('readystatechange', () => {
            if (document.readyState !== 'interactive') return
            void document.fonts.load('16px "wide stand-in"').then(async () => {
              await drawn()
              await drawn()
              Reflect.set(window, '__from', performance.now())
              const web = [...document.fonts].filter((f) => !/stand-in|fallback/.test(f.family))
              Reflect.set(
                window,
                '__early',
                web.length > 0 && web.every((f) => f.status !== 'loaded'),
              )
            })
          })
        })
        await page.goto(url)
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(100)
        const seen = await page.evaluate(() => ({
          from: Number(Reflect.get(window, '__from')),
          early: Reflect.get(window, '__early') === true,
          shifts: Reflect.get(window, '__shifts') as { at: number; value: number }[],
        }))
        expect(seen.early, `${id} ${String(width)}: the stand-in was drawn first`).toBe(true)
        const cls = seen.shifts.filter((x) => x.at > seen.from).reduce((sum, x) => sum + x.value, 0)
        if (cls > LIMIT) moved.push(`${id} ${String(width)}: ${cls.toFixed(3)}`)
        await context.close()
      }
    expect(moved).toEqual([])
  })
