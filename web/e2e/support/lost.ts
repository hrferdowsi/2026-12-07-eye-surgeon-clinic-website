// (cr-11-T148, cr-11-T123) What the pages of a switched-off service may not do on a narrow screen.
import type { Page } from '@playwright/test'

/** What a reader would lose: sideways scroll, a part past the edge, a number on two lines. */
export const lost = (page: Page) =>
  page.evaluate(() => {
    const lines = (e: Element) => {
      const range = document.createRange()
      range.selectNodeContents(e)
      return new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
    }
    const shown = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.checkVisibility())
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      out: shown('main :is(h1, h2, p, a, bdi, .btn, .notice), footer :is(p, a, li)')
        .filter((e) => !e.closest('.trap') && !e.matches('.vh, .vh *'))
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1)
        })
        .map((e) => e.outerHTML.slice(0, 80)),
      split: shown('main a[href^="tel:"] bdi')
        .filter((e) => lines(e) > 1)
        .map((e) => e.textContent),
    }
  })
