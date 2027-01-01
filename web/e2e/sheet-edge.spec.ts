// (cr-10-2) DS-95: the cream sheet meets the green first screen in one straight horizontal edge.
// No corner is rounded, the sheet starts where the hero (or page head) ends, and the pixels say
// the same: the first rows of the sheet are cream from edge to edge and the row above is not.
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { baseUrl } from './support/env.js'
import { settle } from './support/page-check.js'

const CREAM = [250, 244, 234]
const near = (px: readonly number[]) => CREAM.every((c, i) => Math.abs(c - (px[i] ?? 0)) <= 2)

for (const path of ['/fa/', '/en/', '/ar/', '/tg/', '/office/', '/en/office/', '/en/about/'])
  test(`DS-95: the sheet's top edge is straight at 320 to 1920 px (${path})`, async ({ page }) => {
    for (const width of [320, 375, 768, 1280, 1920]) {
      const at = `${String(width)} px`
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${baseUrl('sample')}${path}`)
      await page.evaluate(() => document.fonts.ready)
      await settle(page)
      const seen = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet')
        const above = sheet?.previousElementSibling
        if (!sheet || !above) throw new Error('no sheet or nothing above it')
        const y = scrollY + sheet.getBoundingClientRect().top
        scrollTo({ top: y - 400, behavior: 'instant' })
        const s = getComputedStyle(sheet)
        return {
          radii: [
            s.borderTopLeftRadius,
            s.borderTopRightRadius,
            s.borderBottomLeftRadius,
            s.borderBottomRightRadius,
          ],
          shadow: s.boxShadow,
          gap: sheet.getBoundingClientRect().top - above.getBoundingClientRect().bottom,
          top: sheet.getBoundingClientRect().top,
        }
      })
      expect(seen.radii, at).toEqual(['0px', '0px', '0px', '0px'])
      expect(seen.shadow, at).toBe('none')
      expect(Math.abs(seen.gap), at).toBeLessThan(0.1)
      const { data, info } = await sharp(await page.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const row = (y: number) =>
        Array.from({ length: info.width }, (_, x) => {
          const i = (y * info.width + x) * 3
          return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]
        })
      const first = Math.ceil(seen.top)
      for (const y of [first, first + 1, first + 27])
        expect(row(y).every(near), `${at}: row ${String(y)} is cream across`).toBe(true)
      expect(row(Math.floor(seen.top) - 1).some(near), `${at}: the row above has no cream`).toBe(
        false,
      )
    }
  })
