// cr-4-6 regression (the user's item: the office hours were hidden while scrolling): DS-38. On the home page, in
// four languages, at the widths the design names, scrolling from the top until the sheet's top reaches the header
// in 20 px steps, the cream sheet never covers the hours line or the buttons, and the gap between the lower of
// them and the sheet's top edge is the same at every scroll position. Motion allowed, and prefers-reduced-motion.
import { expect, test } from '@playwright/test'
import { CLANGS, lp, must } from './cr4-support.js'

const SIZES = [
  { width: 592, height: 470 },
  { width: 360, height: 640 },
  { width: 768, height: 600 },
  { width: 320, height: 568 },
  { width: 1024, height: 600 },
] as const

for (const lang of CLANGS) {
  for (const size of SIZES) {
    for (const motion of ['allowed', 'reduced'] as const) {
      test(`DS-38 ${lang} at ${String(size.width)} by ${String(size.height)} px, motion ${motion}: the sheet never covers the hours line or the buttons while scrolling`, async ({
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
          const result = await page.evaluate(async () => {
            const raf = () =>
              new Promise<void>((r) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => {
                    r()
                  }),
                ),
              )
            const q = (s: string): HTMLElement => {
              const e = document.querySelector<HTMLElement>(s)
              if (e === null) throw new Error(`no `)
              return e
            }
            const hours = q('.hero__office')
            const actions = q('.hero__actions')
            const sheet = q('.sheet')
            const header = q('header.top')
            const doc = document.documentElement
            // Wait for the entrance animations (time-based, not scroll-linked) to finish.
            await Promise.all(
              document
                .getAnimations()
                .filter((a) => a.timeline instanceof DocumentTimeline)
                .map((a) => a.finished),
            )
            await raf()
            const covered: string[] = []
            const gaps: number[] = []
            const maxY = doc.scrollHeight - innerHeight
            // Until the sheet's top has come up to the header (in page coordinates), in steps of 20 px.
            const stop = Math.min(
              maxY,
              sheet.getBoundingClientRect().top + scrollY - header.getBoundingClientRect().bottom,
            )
            for (let y = 0; y <= stop; y += 20) {
              scrollTo(0, y)
              await raf()
              const sTop = sheet.getBoundingClientRect().top
              const hb = hours.getBoundingClientRect()
              const ab = actions.getBoundingClientRect()
              gaps.push(Math.round((sTop - Math.max(hb.bottom, ab.bottom)) * 10) / 10)
              for (const [name, el, r] of [
                ['hours', hours, hb],
                ['buttons', actions, ab],
              ] as const) {
                // Look at a point inside the element, below the header, if any part of it is on screen below it.
                const headerBottom = header.getBoundingClientRect().bottom
                const top = Math.max(r.top, headerBottom + 1)
                const bottom = Math.min(r.bottom, innerHeight - 1)
                if (bottom - top < 4) continue
                const x = r.left + Math.min(r.width / 2, 40)
                const hit = document.elementFromPoint(x, (top + bottom) / 2)
                if (hit && sheet.contains(hit) && !el.contains(hit))
                  covered.push(`${name} at scroll ${String(y)}`)
              }
            }
            return { covered, gaps, steps: gaps.length }
          })
          expect(result.steps, 'the page scrolls far enough to test').toBeGreaterThan(2)
          expect(result.covered, 'the sheet covers nothing').toEqual([])
          const spread = Math.max(...result.gaps) - Math.min(...result.gaps)
          expect(
            spread,
            `the gap to the sheet is constant (saw ${[...new Set(result.gaps)].join(', ')})`,
          ).toBeLessThanOrEqual(2)
        } finally {
          await ctx.close()
        }
      })
    }
  }
}
