// W7, R14: the office map in a browser: every label at 12 px or more at 320 px, inside the drawing
// and clear of every other label, a street, an arrow, an icon, the office's box and the north sign,
// in all four languages, plain and with the WCAG 1.4.12 text spacing (DS-14, DS-25). A label set on
// two lines (`tspan`) is measured line by line. (cr-11-T57; BA-134, MK-69, DS-109, DS-149) The
// drawing as the user corrected it, here, on the ticket and on paper.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

/** WCAG 1.4.12: the spacing a user's style sheet may set. */
const TEXT_SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`

const OFFICE = ['/', '/en/', '/ar/', '/tg/'] as const
const TICKET = ['/', '/en/'] as const
/** The number of label lines: Ziba St's name on two, the metro's too in English and Tajik, and the
 *  office's in Tajik. */
const LINES = { '/': 7, '/en/': 8, '/ar/': 7, '/tg/': 9 }
const CASES = [
  ...OFFICE.flatMap((prefix) => [
    ...[320, 375, 1280].map((width) => ({ prefix, path: 'office/', width, media: 'screen' })),
    { prefix, path: 'office/', width: 720, media: 'print' },
  ]),
  // The confirmation, in the languages it has; its map is drawn from 768 px (DS-165).
  ...TICKET.flatMap((prefix) =>
    [768, 1280].map((width) => ({
      prefix,
      path: '_gallery/ticket-details/',
      width,
      media: 'screen',
    })),
  ),
] as const

for (const spacing of ['normal', '1.4.12'] as const)
  for (const { prefix, path, width, media } of CASES)
    test(`BA-134, DS-149: ${prefix}${path} at ${String(width)} px (${media}), ${spacing} text spacing: every map label is 12 px or more, inside the drawing, clear of every other label, street, arrow and icon`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width, height: 800 },
        // The user style sheet stands in for a text-spacing extension, which the CSP does not stop.
        bypassCSP: spacing === '1.4.12',
      })
      const page = await context.newPage()
      await page.goto(`${baseUrl('sample')}${prefix}${path}`)
      if (spacing === '1.4.12') await page.addStyleTag({ content: TEXT_SPACING })
      await page.emulateMedia({ media: media === 'print' ? 'print' : 'screen' })
      await page.evaluate(() => document.fonts.ready)
      const { labels, shapes, streets } = await page
        .locator('.map svg')
        .filter({ visible: true })
        .evaluate((svg) => {
          const box = svg.getBoundingClientRect()
          const shapes = [...svg.querySelectorAll('path.ar, rect, path.pin, .north path')].map(
            (s) => {
              const r = s.getBoundingClientRect()
              return {
                what: s.getAttribute('d') ?? 'box',
                l: r.left,
                r: r.right,
                t: r.top,
                b: r.bottom,
              }
            },
          )
          const labels = [...svg.querySelectorAll('text')].flatMap((t) => {
            const lines = t.querySelectorAll('tspan[x]')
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
          // Each street with the width it is drawn with (its path has none of its own).
          const unit = box.width / 360
          const streets = [...svg.querySelectorAll('.st')].map((p) => {
            const r = p.getBoundingClientRect()
            const half = (parseFloat(getComputedStyle(p).strokeWidth) / 2) * unit
            const [cx, cy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2]
            return r.height > r.width
              ? { what: 'Shariati St', l: cx - half, r: cx + half, t: r.top, b: r.bottom }
              : { what: 'Ziba St', l: r.left, r: r.right, t: cy - half, b: cy + half }
          })
          return { labels, shapes, streets }
        })
      expect(labels.length).toBe(LINES[prefix])
      expect(shapes).toHaveLength(8)
      expect(streets).toHaveLength(2)
      for (const l of labels) {
        expect(l.size, l.text).toBeGreaterThanOrEqual(12)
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
      // The first label is Shariati St's name, on the street; no other meets a street.
      for (const a of labels.slice(1))
        for (const b of streets) {
          const overlap = a.r.l < b.r && b.l < a.r.r && a.r.t < b.b && b.t < a.r.b
          expect(overlap, `${a.text} / ${b.what}`).toBe(false)
        }
      // BA-134: not mirrored. The office is right of Shariati St, the metro left of it.
      const [ziba, main] = streets
      expect(ziba?.l ?? 0).toBeGreaterThan(main?.l ?? Infinity)
      await expect(page.locator('.map svg .north path').filter({ visible: true })).toHaveCount(2)
      await context.close()
    })
