// (cr-11-T131; R33b, BA-146, MK-93) A visit whose time must change, in a browser: the number is in
// reach, on paper the sentence is on the slip, axe and reflow.
import { expect, test } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { axe, reachingPast, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const at = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`
const PUBLIC = ['check-must-change', 'ticket-must-change']
const PORTAL = ['portal-patient-home-must-change', 'portal-patient-visits-must-change']

for (const lang of LANGS)
  for (const [width, size] of [
    [320, 100],
    [360, 200],
    [1280, 100],
  ] as const)
    test(`the sentence with the number, axe, nothing past the side (${lang}, ${String(width)} px, text ${String(size)}%)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      for (const id of lang === 'fa' || lang === 'en' ? [...PUBLIC, ...PORTAL] : PUBLIC) {
        await page.goto(at(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${String(s)}%`
        }, size)
        await settle(page)
        const notice = page.locator('.notice--warn')
        await expect(notice).toHaveCount(1)
        await expect(notice).toContainText(dict(lang).forms.done.mustChange)
        await expect(notice.locator('a[href^="tel:"]')).toBeVisible()
        const problems: Problems = []
        await axe(page, id, problems)
        expect(problems).toEqual([])
        expect(await reachingPast(page), id).toEqual([])
      }
    })

test('R22b: on paper the slip carries the sentence, in one page', async ({ page }) => {
  for (const lang of LANGS) {
    await page.goto(at(lang, 'ticket-must-change'))
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.slip__must')).toBeVisible()
    await expect(page.locator('.notice--warn')).toBeHidden()
    await page.emulateMedia({ media: 'screen' })
    await expect(page.locator('.slip__must')).toBeHidden()
    await page.emulateMedia({ media: null })
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page\b/g) ?? []).toHaveLength(1)
  }
})
