// (bugs cr-11-sit1-accessibility-3 and -4; WCAG 2.2 1.4.4, 1.4.10; design-spec "Accessibility",
// "Structure") The head of every portal and account page of the gallery: no heading passes the edge
// at 320 px with text at 200%, and the line that marks a test portal stands inside a landmark.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { baseUrl, galleryPaths, outDir, readManifest } from './support/env.js'

const LANGS = ['fa', 'en'] as const
const html = (path: string) =>
  readFileSync(
    join(outDir('sample'), readManifest(outDir('sample')).publicDir, path, 'index.html'),
    'utf8',
  )
/** The pages with the portal's own head, signed in or not; not cr-7's staff frame, which the server
 *  no longer sends. */
const portalPages = (lang: string) =>
  galleryPaths('sample', [lang]).filter((path) => {
    const page = html(path)
    return /class="(?:ptop|staff-top) /.test(page) && !page.includes('class="staff-who"')
  })

for (const lang of LANGS) {
  test(`cr-11-sit1-accessibility-3 (${lang}): no portal page scrolls sideways, and no heading passes the edge, at 320 px and 200% text`, async ({
    page,
  }) => {
    test.setTimeout(400_000)
    const pages = portalPages(lang)
    expect(pages.length).toBeGreaterThan(100)
    await page.setViewportSize({ width: 320, height: 640 })
    const past: string[] = []
    for (const path of pages) {
      await page.goto(baseUrl('sample') + path)
      past.push(
        ...(
          await page.evaluate(async () => {
            document.documentElement.style.fontSize = '200%'
            await document.fonts.ready
            const wide = document.documentElement.scrollWidth
            const page = wide > 321 ? [`the page is ${String(wide)} px wide`] : []
            const heads = [...document.querySelectorAll('main h1')].flatMap((h) => {
              const range = document.createRange()
              range.selectNodeContents(h)
              const { left, right } = range.getBoundingClientRect()
              return left < -1 || right > 321
                ? [`${h.textContent.trim()}: ${left.toFixed(0)} to ${right.toFixed(0)}`]
                : []
            })
            return [...page, ...heads]
          })
        ).map((h) => `${path} ${h}`),
      )
    }
    expect(past).toEqual([])
  })

  test(`cr-11-sit1-accessibility-4 (${lang}): the test portal's line is inside the page's one banner`, async ({
    page,
  }) => {
    const marked = portalPages(lang).filter((path) => html(path).includes('class="testline"'))
    expect(marked.length).toBeGreaterThan(100)
    // The first element that closes after the line opens is the line itself, then its landmark.
    expect(
      marked.filter(
        (path) =>
          !/<header>(?:(?!<\/header>).)*<p class="testline">[^<]*<\/p><\/header>/s.test(html(path)),
      ),
    ).toEqual([])
    for (const id of [
      'assistant-home',
      'own-requests',
      'record-details',
      'portal-signin',
      'portal-staff-day',
    ]) {
      await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`)
      await expect(page.locator('.testline')).toBeVisible()
      const { violations } = await new AxeBuilder({ page })
        .withRules(['region', 'landmark-no-duplicate-banner', 'landmark-banner-is-top-level'])
        .analyze()
      expect(
        violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`),
        id,
      ).toEqual([])
    }
  })
}
