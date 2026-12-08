// W2: the photograph slot's placeholder and hidden states pass axe, in both languages.
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PhotoSlot } from '../dist/components/photo-slot.js'
import { WCAG_TAGS } from './support/page-check.js'

for (const lang of ['fa', 'en'] as const) {
  test(`R8: placeholder and hidden slots pass axe (${lang})`, async ({ page }) => {
    const slots = (['placeholder', 'hidden'] as const)
      .map((state) =>
        renderToStaticMarkup(
          createElement(PhotoSlot, { slot: 'slot_3', state, lang, image: undefined }),
        ),
      )
      .join('')
    await page.setContent(
      `<!doctype html><html lang="${lang}"><head><title>slots</title></head><body><main>${slots}</main></body></html>`,
    )
    await expect(page.getByRole('img')).toHaveCount(1)
    const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
    expect(result.violations).toEqual([])
  })
}
