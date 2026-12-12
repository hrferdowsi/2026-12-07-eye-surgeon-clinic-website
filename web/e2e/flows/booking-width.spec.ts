// Bug cr-2-sit1-mobile-1 (01-scope.md success criterion 2; DS-7): the booking page must not scroll
// sideways at any phone width. The request form's day row (`.choices--row`) was wider than its
// box at 390 and 393 px. Measured strictly (no 1 px allowance: the bug was 1 px at 393), on the
// page and on every row of choices, at the widths of the phones the testers use.
import { paths } from '@clinic/shared'
import { expect, test } from './product.js'

const WIDTHS = [320, 360, 375, 390, 393, 412] as const

for (const lang of ['fa', 'en'] as const)
  test(`cr-2-sit1-mobile-1: ${paths.booking(lang)} does not scroll sideways and no row of choices is wider than its box at ${WIDTHS.join(', ')} px`, async ({
    page,
    product,
  }) => {
    await page.goto(`${product.url}${paths.booking(lang)}`)
    await page.evaluate(() => document.fonts.ready)
    // The request form's rows are on the page (the bug was in its day row).
    await expect(page.locator('#request .choices--row')).not.toHaveCount(0)
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 })
      const found = await page.evaluate(() => {
        const out: string[] = []
        const root = document.documentElement
        if (root.scrollWidth > root.clientWidth)
          out.push(`page ${String(root.scrollWidth)} > ${String(root.clientWidth)}`)
        for (const row of document.querySelectorAll('.choices')) {
          if (!(row instanceof HTMLElement) || !row.checkVisibility()) continue
          if (row.scrollWidth > row.clientWidth)
            out.push(`row ${String(row.scrollWidth)} > ${String(row.clientWidth)}`)
          const box = row.getBoundingClientRect()
          for (const c of row.children) {
            const r = c.getBoundingClientRect()
            if (r.right > box.right + 0.5 || r.left < box.left - 0.5)
              out.push(`${c.textContent.trim()} ${String(r.left)} to ${String(r.right)}`)
            if (r.height < 44) out.push(`${c.textContent.trim()} is ${String(r.height)} px high`)
          }
        }
        return out
      })
      expect(found, `${String(width)} px`).toEqual([])
    }
  })
