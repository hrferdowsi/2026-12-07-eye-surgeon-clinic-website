// (cr-11-T125; brand.md 6, MK-83, architecture D63) What the decorative drawings weigh: every
// `data-decor` of a page after compression, each on its own, as the design's own build counts them.
import { brotliSize } from './assets.js'

export const DECOR_LIMITS = { drawing: 400, page: 900 }

/** One line for each page that is over, naming it. */
export function checkDecor(
  pages: readonly { path: string; html: string }[],
  limits = DECOR_LIMITS,
): string[] {
  return pages.flatMap(({ path, html }) => {
    const sizes = [...html.matchAll(/<svg\b[^>]*\sdata-decor\b[\s\S]*?<\/svg>/g)].map(([svg]) =>
      brotliSize(svg),
    )
    const sum = sizes.reduce((a, b) => a + b, 0)
    return sum > limits.page || sizes.some((n) => n > limits.drawing)
      ? [
          `${path}: drawings ${sizes.join(' + ')} = ${String(sum)} bytes (${String(limits.drawing)} each, ${String(limits.page)} a page)`,
        ]
      : []
  })
}
