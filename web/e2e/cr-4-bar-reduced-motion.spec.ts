// Bug cr-4-sit1-functional-1 (DS-17, DS-38's intent): with reduced motion the phone's action bar
// was on screen from the start and covered the home hero's office-hours line for the first 40 to
// 140 px of scroll. It now waits on the same scroll range as Motion 7 and steps in (no slide).
// Chromium, reduced motion, the four home pages at 360 by 640 and 320 by 568: at scroll 0 and
// 20 px the centre of every line of `.hero__office` is that line, not the bar; once the hero's own
// buttons have scrolled out, the bar is visible and takes the tap at its own centre.
import { paths } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { settle } from './support/page-check.js'

const SIZES = [
  { width: 360, height: 640 },
  { width: 320, height: 568 },
] as const

for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`cr-4-sit1-functional-1 DS-17 ${lang}, reduced motion: the action bar never covers the hero's office lines and arrives once the hero's buttons have left`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await context.newPage()
    try {
      for (const size of SIZES) {
        const at = `${paths.home(lang)} at ${String(size.width)} by ${String(size.height)}`
        await page.setViewportSize(size)
        await page.goto(`${baseUrl('sample')}${paths.home(lang)}`)
        await page.evaluate(() => document.fonts.ready)
        await settle(page)
        for (const y of [0, 20]) {
          const hits = await page.evaluate(async (top) => {
            window.scrollTo({ top, behavior: 'instant' })
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
            return [...document.querySelectorAll('.hero__office li')].map((li) => {
              const r = li.getBoundingClientRect()
              const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
              return {
                onScreen: r.top + r.height / 2 < innerHeight,
                line: el !== null && li.contains(el),
                el: el === null ? 'nothing' : `${el.tagName}.${el.className.toString()}`,
              }
            })
          }, y)
          expect(hits.length, at).toBeGreaterThan(0)
          for (const [i, hit] of hits.entries())
            if (hit.onScreen)
              expect(
                hit.line,
                `${at}, scroll ${String(y)}: line ${String(i + 1)} under ${hit.el}`,
              ).toBe(true)
        }
        // Scroll until the hero's buttons are above the screen's top: the bar is there.
        const shown = await page.evaluate(async () => {
          const actions = document.querySelector('.hero__actions')
          const bar = document.querySelector('nav.bar')
          if (actions === null || bar === null) throw new Error('no hero buttons or bar')
          const bottom = actions.getBoundingClientRect().bottom + scrollY
          window.scrollTo({ top: Math.ceil(bottom) + 1, behavior: 'instant' })
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          const r = bar.getBoundingClientRect()
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return {
            visibility: getComputedStyle(bar).visibility,
            inView: r.top < innerHeight && r.bottom <= innerHeight + 1,
            takesTap: el !== null && bar.contains(el),
          }
        })
        expect(shown, `${at}: the bar after the hero's buttons`).toEqual({
          visibility: 'visible',
          inView: true,
          takesTap: true,
        })
      }
    } finally {
      await context.close()
    }
  })
