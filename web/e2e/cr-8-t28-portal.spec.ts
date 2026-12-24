// (cr-8-T28) Booking from the patient page and the record page in a browser, from the gallery: no
// sideways scroll at 320 and 360 px with 200% text (DS-52), the forms work with script off (each a
// native POST with its own submit button), and the keyboard reaches the choices in order.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`
const IDS = [
  'book',
  'book-refused',
  'book-routine-phone',
  'book-time',
  'book-time-two',
  'book-time-limit',
  'book-time-failed',
  'book-done',
  'record',
  'record-empty',
  'record-refused',
]

for (const width of [320, 360])
  test(`cr-8-T28, DS-52: no sideways scroll at ${String(width)} px with 200% text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 })
    const wide: string[] = []
    for (const lang of LANGS)
      for (const id of IDS) {
        await page.goto(gallery(lang, id))
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
          return document.fonts.ready
        })
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        if (over > 0) wide.push(`${lang}/${id}: ${String(over)} px`)
      }
    expect(wide).toEqual([])
  })

test('cr-8-T28: with script off every step is a form POST with its own submit button', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const lang of LANGS)
    for (const id of ['book', 'book-time', 'book-time-two', 'record']) {
      await page.goto(gallery(lang, id))
      const forms = page.locator('main form:not([action*="/portal/switch/"])')
      const n = await forms.count()
      expect(n).toBeGreaterThan(0)
      for (let i = 0; i < n; i++) {
        const f = forms.nth(i)
        await expect(f).toHaveAttribute('method', 'post')
        await expect(f.locator('button[type=submit]')).toHaveCount(1)
      }
    }
  await context.close()
})

test('cr-8-T28: the keyboard ticks a person and chooses a reason on step 1', async ({ page }) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'book'))
    const son = page.locator('input[name=who][value="12"]')
    await son.focus()
    await page.keyboard.press('Space')
    await expect(son).toBeChecked()
    const first = page.locator('input[name=reason]').first()
    await first.focus()
    await page.keyboard.press('Space')
    await expect(first).toBeChecked()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('input[name=reason]').nth(1)).toBeChecked()
  }
})
