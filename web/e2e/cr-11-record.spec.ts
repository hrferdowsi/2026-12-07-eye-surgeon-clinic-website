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
]

const LIMIT = 0.1

/** The page's own web font under another name, wider, and in the page so that it is never late. */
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
  test(`cr-11-T49 (${lang}): the web font moves the record's page by at most 0.1, at 320 to 1280 px`, async ({
    browser,
  }) => {
    test.setTimeout(120_000)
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
          await new Promise((r) => setTimeout(r, 300))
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
          Reflect.set(window, '__cls', 0)
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              Reflect.set(
                window,
                '__cls',
                Number(Reflect.get(window, '__cls')) + Number(Reflect.get(e, 'value')),
              )
          }).observe({ type: 'layout-shift', buffered: true })
        })
        await page.goto(url)
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(100)
        const cls = await page.evaluate(() => Number(Reflect.get(window, '__cls')))
        if (cls > LIMIT) moved.push(`${id} ${String(width)}: ${cls.toFixed(3)}`)
        await context.close()
      }
    expect(moved).toEqual([])
  })
