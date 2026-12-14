// Regression for the three cr-4 SIT round 1 bugs fixed in cr-4-T9 to cr-4-T11 and #30:
//  - cr-4-sit1-functional-1 and cr-4-sit1-accessibility-1 (cr-4-6, DS-38, cr-4-T5 criterion 1): the phone's fixed
//    call and book bar never covers the home page's office-hours line, with motion allowed or reduced;
//  - cr-4-sit1-pen-01 (contracts/openapi.yaml `/sw.js`, standards 13c): `/sw.js` is `text/javascript; charset=utf-8`
//    with `Cache-Control: no-cache` whether the plain file or its Brotli or gzip copy is served.
import { expect, test } from '@playwright/test'
import { CLANGS, lp, must } from './cr4-support.js'

const SIZES = [
  { width: 360, height: 640 },
  { width: 320, height: 568 },
  { width: 592, height: 470 },
] as const

for (const lang of CLANGS) {
  for (const size of SIZES) {
    for (const motion of ['allowed', 'reduced'] as const) {
      test(`cr-4-6, DS-38 (cr-4-sit1-functional-1, cr-4-sit1-accessibility-1) ${lang} at ${String(size.width)} by ${String(size.height)} px, motion ${motion}: the fixed bar never covers the hours line while the page scrolls from the top`, async ({
        browser,
        baseURL,
      }) => {
        const ctx = await browser.newContext({
          baseURL: must(baseURL, 'baseURL'),
          viewport: size,
          reducedMotion: motion === 'reduced' ? 'reduce' : 'no-preference',
        })
        try {
          const page = await ctx.newPage()
          await page.goto(`${lp(lang)}/`)
          await expect(page.locator('.hero__office')).toBeVisible()
          const covered: string[] = []
          for (let y = 0; y <= 320; y += 20) {
            await page.evaluate((top) => {
              window.scrollTo(0, top)
            }, y)
            const hit = await page.evaluate(
              () =>
                new Promise<string | null>((resolve) => {
                  requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                      const hours = document.querySelector('.hero__office')
                      if (hours === null) {
                        resolve('no hours line')
                        return
                      }
                      const r = hours.getBoundingClientRect()
                      const top = Math.max(r.top, 0)
                      const bottom = Math.min(r.bottom, innerHeight)
                      if (bottom - top < 4) {
                        resolve(null)
                        return
                      }
                      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2))
                      const el = document.elementFromPoint(x, (top + bottom) / 2)
                      resolve(el !== null && hours.contains(el) ? null : (el?.tagName ?? 'nothing'))
                    })
                  })
                }),
            )
            if (hit !== null) covered.push(`scroll ${String(y)}: ${hit}`)
          }
          expect(covered).toEqual([])
        } finally {
          await ctx.close()
        }
      })
    }
  }
}

for (const [label, accept] of [
  ['plain', 'identity'],
  ['Brotli', 'br'],
  ['gzip', 'gzip'],
  ['a browser`s usual list', 'gzip, deflate, br, zstd'],
] as const) {
  test(`cr-4-sit1-pen-01, contract /sw.js (${label}): 200 text/javascript with no-cache, nosniff and an ETag`, async ({
    request,
  }) => {
    const res = await request.get('/sw.js', { headers: { 'accept-encoding': accept } })
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('text/javascript; charset=utf-8')
    expect(res.headers()['cache-control']).toBe('no-cache')
    expect(res.headers()['x-content-type-options']).toBe('nosniff')
    expect(res.headers().etag ?? '').not.toBe('')
    expect(await res.text()).toContain('/*settings*/')
  })
}
