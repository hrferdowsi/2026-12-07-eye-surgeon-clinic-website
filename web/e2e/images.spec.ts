// W2, cr-2-4c (DS-15): the office page's building photographs pass axe, in both languages; an
// unset one renders nothing (no placeholder, ever).
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BuildingShot } from '../dist/components/photo-slot.js'
import type { ImageSet } from '../dist/images/pipeline.js'
import { WCAG_TAGS } from './support/page-check.js'

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=='
const image = (name: string): ImageSet => ({
  name,
  width: 600,
  height: 440,
  sizes: '100vw',
  sources: [],
  src: PIXEL,
  srcset: `${PIXEL} 600w`,
  preload: { type: 'image/avif', imagesrcset: '', imagesizes: '' },
  files: [],
})

for (const lang of ['fa', 'en'] as const) {
  test(`DS-15: the building photographs pass axe; an unset one renders nothing (${lang})`, async ({
    page,
  }) => {
    const shots = [
      createElement(BuildingShot, { slot: 'slot_3', lang, name: 'X', image: image('a') }),
      createElement(BuildingShot, { slot: 'slot_4', lang, name: 'X', image: image('b') }),
      createElement(BuildingShot, { slot: 'slot_3', lang, name: 'X', image: undefined }),
    ]
      .map((el) => renderToStaticMarkup(el))
      .join('')
    await page.setContent(
      `<!doctype html><html lang="${lang}"><head><title>shots</title></head><body><main>${shots}</main></body></html>`,
    )
    await expect(page.locator('figure')).toHaveCount(2)
    await expect(page.getByRole('img')).toHaveCount(2)
    const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
    expect(result.violations).toEqual([])
  })
}
