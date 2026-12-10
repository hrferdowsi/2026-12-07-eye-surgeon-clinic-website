// W7, R14: the office map in a browser at 320 px wide: every label at 12 px or more, inside the
// drawing and clear of every other label, in both languages.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

for (const prefix of ['/', '/en/'])
  test(`R14: at 320 px every map label is 12 px or more, inside the drawing, no two em boxes overlapping (${prefix})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } })
    const page = await context.newPage()
    await page.goto(`${baseUrl('sample')}${prefix}office/`)
    const labels = await page.locator('.map svg').evaluate((svg) => {
      const box = svg.getBoundingClientRect()
      return [...svg.querySelectorAll('text')].map((t) => {
        const r = t.getBoundingClientRect()
        // The em box, centred in the font's line box (which adds the font's ascent and
        // descent and so meets the line under it): the space the letters take.
        const size = parseFloat(getComputedStyle(t).fontSize) * (box.width / 360)
        const mid = (r.top + r.bottom) / 2
        return {
          text: t.textContent,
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
    // cr-1: seven labels since the station and its two lines went (Decisions cr-1 11)
    expect(labels.length).toBe(7)
    for (const l of labels) {
      expect(l.size, l.text).toBeGreaterThanOrEqual(12)
      expect(l.inside, l.text).toBe(true)
    }
    for (const [i, a] of labels.entries())
      for (const b of labels.slice(i + 1)) {
        const overlap = a.r.l < b.r.r && b.r.l < a.r.r && a.r.t < b.r.b && b.r.t < a.r.b
        expect(overlap, `${a.text} / ${b.text}`).toBe(false)
      }
    await context.close()
  })
