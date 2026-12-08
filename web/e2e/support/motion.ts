// R9a: scroll-linked animations that are short of their end once the page is scrolled to its end.
import type { Page } from '@playwright/test'
import { scrollToEnd } from './page-check.js'

export interface ShortAnimation {
  name: string
  target: string
  progress: number | null
}

export async function shortAtEnd(page: Page): Promise<ShortAnimation[]> {
  await scrollToEnd(page)
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.timeline !== document.timeline)
      .map((a) => ({
        name: a instanceof CSSAnimation ? a.animationName : 'other',
        target:
          a.effect instanceof KeyframeEffect && a.effect.target !== null
            ? (a.effect.target.getAttribute('class') ?? a.effect.target.tagName)
            : '',
        progress: a.effect?.getComputedTiming().progress ?? null,
      }))
      .filter((a) => a.progress !== null && a.progress < 0.999),
  )
}
