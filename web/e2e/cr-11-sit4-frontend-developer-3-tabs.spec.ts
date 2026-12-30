// (bug cr-11-sit4-accessibility-2-6; WCAG 2.4.7) A row of tabs that is wider than the screen:
// the tab that has the keyboard's focus comes wholly on the screen, with its ring.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
const gallery = (lang: (typeof LANGS)[number], id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

/** Presses `key` until every tab of the first row had the focus; what was cut off, by tab. */
async function cut(page: Page, key: 'Tab' | 'Shift+Tab', row: string): Promise<string[]> {
  const tabs = page.locator(`${row} a`)
  const count = await tabs.count()
  expect(count).toBeGreaterThan(2)
  const out: string[] = []
  const order = [...Array(count).keys()]
  if (key === 'Shift+Tab') order.reverse()
  // A real key first, so that the browser shows the focus as the keyboard's.
  await tabs.nth(order[0] ?? 0).focus()
  await page.keyboard.press(key)
  await page.keyboard.press(key === 'Tab' ? 'Shift+Tab' : 'Tab')
  for (const i of order) {
    const tab = tabs.nth(i)
    await expect(tab).toBeFocused()
    const said = await tab.evaluate(async (el) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const r = el.getBoundingClientRect()
      const box = (el.closest('.tabs') ?? el).getBoundingClientRect()
      const style = getComputedStyle(el)
      const ring = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
      // half a pixel for rounding
      const seen =
        r.left - ring >= Math.max(0, box.left) - 0.5 &&
        r.right + ring <= Math.min(document.documentElement.clientWidth, box.right) + 0.5 &&
        r.top - ring >= box.top - 0.5 &&
        r.bottom + ring <= box.bottom + 0.5
      return seen && style.outlineStyle === 'solid'
        ? null
        : `${el.textContent.trim()}: ${String(r.left)} to ${String(r.right)}`
    })
    if (said !== null) out.push(`${key} ${said}`)
    await page.keyboard.press(key)
  }
  return out
}

for (const lang of LANGS)
  test(`the focused tab is wholly on the screen, forwards and backwards (${lang})`, async ({
    page,
  }) => {
    for (const [id, row] of [
      ['portal-patient-home', '.tabs'],
      ['admin-audit', '.tabs:not(.tabs--sub)'],
      ['admin-audit', '.tabs--sub'],
    ] as const)
      for (const width of [320, 340, 360, 390]) {
        await page.setViewportSize({ width, height: 640 })
        for (const key of ['Tab', 'Shift+Tab'] as const) {
          await page.goto(gallery(lang, id))
          expect(await cut(page, key, row), `${id} ${String(width)}`).toEqual([])
        }
      }
  })

test('nothing holds the row once the focus has left it, and the page itself never moves sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(gallery('fa', 'portal-patient-home'))
  const row = page.locator('.tabs').first()
  await row.locator('a').last().focus()
  await page.keyboard.press('Tab')
  await row.evaluate((el) => {
    el.scrollLeft = 0
  })
  expect(await row.evaluate((el) => el.scrollLeft)).toBe(0)
  expect(await page.evaluate(() => window.scrollX)).toBe(0)
})
