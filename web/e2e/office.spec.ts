// W7, R14: the office map in a browser: every label at 12 px or more at 320 px, inside the drawing
// and clear of every other label. (cr-2-T7, DS-14) In all four languages and at 320, 360 and
// 1280 px: the Tajik street name ran past the drawing's right edge at 360 and 1280 px. A label set
// on two lines (`tspan`) is measured line by line. (cr-2 test pass 1, DS-25,
// cr-2-sit2-accessibility-1) The same with the WCAG 1.4.12 text spacing, and no label over an
// arrow or the office's box either: the English street name ran past the edge, the English and
// Arabic second office lines met the box, the Tajik street labels met their arrows.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

/** WCAG 1.4.12: the spacing a user's style sheet may set. */
const TEXT_SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`

const MIRDAMAD: Record<string, readonly string[]> = {
  '/': ['به سوی', 'میرداماد'],
  '/en/': ['to', 'Mirdamad'],
  '/ar/': ['إلى', 'م\u064Aرداماد'],
  '/tg/': ['ба', 'Мирдомод'],
}

for (const spacing of ['normal', '1.4.12'] as const)
  for (const prefix of ['/', '/en/', '/ar/', '/tg/'])
    for (const width of [320, 360, 1280])
      test(`R14, DS-14, DS-25: at ${String(width)} px, ${spacing} text spacing, every map label is 12 px or more, inside the drawing, clear of every other label, arrow and the box (${prefix})`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          viewport: { width, height: 800 },
          // The user style sheet stands in for a text-spacing extension, which the CSP does not stop.
          bypassCSP: spacing === '1.4.12',
        })
        const page = await context.newPage()
        await page.goto(`${baseUrl('sample')}${prefix}office/`)
        if (spacing === '1.4.12') await page.addStyleTag({ content: TEXT_SPACING })
        await page.evaluate(() => document.fonts.ready)
        const { labels, shapes, streetX, unit, boxLeft } = await page
          .locator('.map svg')
          .evaluate((svg) => {
            const box = svg.getBoundingClientRect()
            const shapes = [...svg.querySelectorAll('path.ar, rect.bldg, .north path')].map((s) => {
              const r = s.getBoundingClientRect()
              return {
                what: s.getAttribute('d') ?? 'box',
                l: r.left,
                r: r.right,
                t: r.top,
                b: r.bottom,
              }
            })
            const labels = [...svg.querySelectorAll('text')].flatMap((t) => {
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
            const street = svg.querySelector('.st--main')?.getBoundingClientRect()
            const unit = box.width / 360
            return {
              labels,
              shapes,
              streetX: ((street?.left ?? 0) - box.left) / unit,
              unit,
              boxLeft: box.left,
            }
          })
        // cr-1: seven labels since the station and its two lines went (Decisions cr-1 11); the
        // Tajik and (DS-25) English street names are two lines.
        expect(labels.length).toBe(prefix === '/tg/' || prefix === '/en/' ? 8 : 7)
        for (const l of labels) {
          if (width === 320) expect(l.size, l.text).toBeGreaterThanOrEqual(12)
          expect(l.inside, l.text).toBe(true)
        }
        for (const [i, a] of labels.entries())
          for (const b of labels.slice(i + 1)) {
            const overlap = a.r.l < b.r.r && b.r.l < a.r.r && a.r.t < b.r.b && b.r.t < a.r.b
            expect(overlap, `${a.text} / ${b.text}`).toBe(false)
          }
        for (const a of labels)
          for (const b of shapes) {
            const overlap = a.r.l < b.r && b.l < a.r.r && a.r.t < b.b && b.t < a.r.b
            expect(overlap, `${a.text} / ${b.what}`).toBe(false)
          }
        // (cr-10-7, DS-96) "to Mirdamad", its two lines and its arrow, left of Shariati street (its
        // 22-unit stroke starts at x = 109) and under "to Zafar", the arrows on one line.
        expect(streetX, 'the middle of the street').toBeCloseTo(120, 0)
        const [up, down] = shapes.filter((s) => s.what.startsWith('M102,'))
        expect(shapes.filter((s) => s.what.includes('m-5,')).length).toBe(2)
        expect(Math.abs((up?.l ?? 0) - (down?.l ?? 99))).toBeLessThan(0.5)
        const mirdamad = labels.filter((l) => MIRDAMAD[prefix]?.includes(l.text))
        expect(mirdamad.map((l) => l.text)).toEqual(MIRDAMAD[prefix])
        for (const l of [...mirdamad, { text: 'the arrow', r: { r: down?.r ?? Infinity } }])
          expect((l.r.r - boxLeft) / unit, l.text).toBeLessThan(109)
        for (const l of mirdamad) expect(l.r.t).toBeGreaterThan(up?.b ?? Infinity)
        await expect(page.locator('.map svg .north path')).toHaveCount(2)
        await context.close()
      })
