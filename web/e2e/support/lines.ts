// How many lines an element's text takes. The element's own boxes do not tell: a block or an
// inline-block has one box however many lines are in it (bug cr-11-sit7-mobile-2-1).
import type { Locator } from '@playwright/test'

/** For each element found, the number of lines its text stands on. */
export function linesOf(found: Locator): Promise<number[]> {
  return found.evaluateAll((els) =>
    els.map((el) => {
      // The text alone: an inline-block inside gives its own box as well.
      const rects: DOMRect[] = []
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      while (texts.nextNode()) {
        const text = document.createRange()
        text.selectNodeContents(texts.currentNode)
        rects.push(...text.getClientRects())
      }
      const middles = rects
        .filter((r) => r.width > 0)
        .map((r) => (r.top + r.bottom) / 2)
        .sort((a, b) => a - b)
      return middles.filter((y, i) => i === 0 || y - (middles[i - 1] ?? y) > 4).length
    }),
  )
}
