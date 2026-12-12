// W7, R14: the office map in a browser: every label at 12 px or more at 320 px, inside the drawing
// and clear of every other label. (cr-2-T7, DS-14) In all four languages and at 320, 360 and
// 1280 px: the Tajik street name ran past the drawing's right edge at 360 and 1280 px. A label set
// on two lines (`tspan`) is measured line by line.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

for (const prefix of ['/', '/en/', '/ar/', '/tg/'])
  for (const width of [320, 360, 1280])
    test(`R14, DS-14: at ${String(width)} px every map label is 12 px or more, inside the drawing, no two em boxes overlapping (${prefix})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ viewport: { width, height: 800 } })
      const page = await context.newPage()
      await page.goto(`${baseUrl('sample')}${prefix}office/`)
      await page.evaluate(() => document.fonts.ready)
      const labels = await page.locator('.map svg').evaluate((svg) => {
        const box = svg.getBoundingClientRect()
        return [...svg.querySelectorAll('text')].flatMap((t) => {
          const lines = t.querySelectorAll('tspan')
          return [...(lines.length > 0 ? lines : [t])].map((line) => {
            const r = line.getBoundingClientRect()
            // The em box, centred in the font's line box (which adds the font's ascent and
            // descent and so meets the line under it): the space the letters take.
            const size = parseFloat(getComputedStyle(t).fontSize) * (box.width / 360)
            const mid = (r.top + r.bottom) / 2
            return {
              text: line.textContent,
              size,
              inside:
                r.left >= box.left - 0.5 &&
                r.right <= box.right + 0.5 &&
                r.top >= box.top - 0.5 &&
                r.bottom <= box.bottom + 0.5,
              r: { l: r.left, r: r.right, t: mid - size / 2, b: mid + size / 2 },
            }
          })
        })
      })
      // cr-1: seven labels since the station and its two lines went (Decisions cr-1 11); the
      // Tajik street name is two lines.
      expect(labels.length).toBe(prefix === '/tg/' ? 8 : 7)
      for (const l of labels) {
        if (width === 320) expect(l.size, l.text).toBeGreaterThanOrEqual(12)
        expect(l.inside, l.text).toBe(true)
      }
      for (const [i, a] of labels.entries())
        for (const b of labels.slice(i + 1)) {
          const overlap = a.r.l < b.r.r && b.r.l < a.r.r && a.r.t < b.r.b && b.r.t < a.r.b
          expect(overlap, `${a.text} / ${b.text}`).toBe(false)
        }
      await context.close()
    })
