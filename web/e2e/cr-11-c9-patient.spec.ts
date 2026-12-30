// (cr-11-T56; BA-148, BA-150, BA-159, DS-100, DS-106, DS-158, DS-162, DS-192; bug
// cr-11-sit2-functional-3-03) The patient's own pages in a browser, from the gallery: any week in two
// presses with the script and without it, whom to see and what it hides, booking off, and where
// focus lands when a form was drawn for another record.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { axe, reachingPast, settle, type Problems } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const at = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`
const STATES = [
  'book',
  'book-one',
  'book-refused',
  'book-time',
  'book-time-optometrist',
  'book-off',
  'book-off-sent',
  'visits-off',
  'book-done-must-change',
  'details-erase-other',
  'home-off',
  'change',
  'change-phone-refused',
  'change-other',
  'record-other',
]
const focused = (page: Page) => page.evaluate(() => document.activeElement?.className ?? '')

for (const script of [true, false])
  for (const lang of LANGS)
    test(`BA-150: two presses to the last week of the patient page's booking, by keyboard (${lang}, script ${script ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: script,
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      await page.goto(at(lang, 'book-time'))
      const button = page.locator('.weeks > summary')
      expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await button.focus()
      await page.keyboard.press('Enter')
      const last = page.locator('.weeks__days a').last()
      const id = ((await last.getAttribute('href')) ?? '').slice(1)
      await last.focus()
      await page.keyboard.press('Enter')
      const heading = page.locator(`#${id}`)
      await expect(heading).toBeFocused()
      await expect(heading).toBeInViewport()
      const block = page.locator('.week-block').filter({ has: heading })
      await expect(block.locator('input[name=slot]').first()).toBeVisible()
      if (script) {
        await expect(page.locator('.week-block:visible')).toHaveCount(1)
        await expect(block.locator('.weeks')).not.toHaveAttribute('open')
        await block.locator('.weeks > summary').click()
        await expect(page.locator('.weeks__wk').last()).toHaveAttribute('aria-current', 'true')
        // Escape closes the list and gives focus back to its button.
        await page.locator('.weeks__days a').last().focus()
        await page.keyboard.press('Escape')
        await expect(block.locator('.weeks')).not.toHaveAttribute('open')
        await expect(block.locator('.weeks > summary')).toBeFocused()
        // WCAG 2.1.1: from the heading, Tab reaches a time of the week on screen.
        await heading.focus()
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Tab')
          if (await page.evaluate(() => document.activeElement?.getAttribute('name') === 'slot'))
            break
        }
        await expect(block.locator('input[name=slot]:focus')).toHaveCount(1)
      }
      await context.close()
    })

for (const script of [true, false])
  test(`DS-106: the optometrist takes the reasons away, and the doctor brings them back (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script })
    const page = await context.newPage()
    for (const lang of LANGS) {
      await page.goto(at(lang, 'book'))
      const reasons = page.locator('#bk-reason')
      await expect(reasons).toBeVisible()
      const doctor = page.locator('input[name=whom][value=doctor]')
      await doctor.focus()
      await page.keyboard.press('ArrowDown')
      await expect(page.locator('input[name=whom][value=optometrist]')).toBeChecked()
      await expect(reasons).toBeHidden()
      await page.keyboard.press('ArrowUp')
      await expect(reasons).toBeVisible()
    }
    await context.close()
  })

test('BA-159, openapi 1.27.9: what was not sent takes focus on load', async ({ page }) => {
  for (const lang of LANGS)
    for (const id of ['book-off-sent', 'record-other', 'change-other', 'details-erase-other']) {
      await page.goto(at(lang, id))
      await expect.poll(() => focused(page), id).toContain('notice')
    }
})

test('BA-148: with booking off, the office number is a link of the home card, and nothing leads to booking', async ({
  page,
}) => {
  for (const lang of LANGS) {
    // (openapi 1.27.10) and of the visits page
    await page.goto(at(lang, 'visits-off'))
    await expect(
      page.locator('section[aria-labelledby="v-up"] .notice a[href^="tel:"]'),
    ).toBeVisible()
    await expect(page.locator('main a[href$="/portal/book/"]')).toHaveCount(0)
    await page.goto(at(lang, 'home-off'))
    await expect(page.locator('.card--still a[href^="tel:"]')).toBeVisible()
    await expect(
      page.locator('main a[href$="/portal/book/"], main form[action$="/book/"]'),
    ).toHaveCount(0)
  }
})

for (const lang of LANGS)
  for (const [width, size] of [
    [320, 100],
    [360, 200],
    [1280, 100],
  ] as const)
    test(`axe and nothing past the page's side (${lang}, ${String(width)} px, text ${String(size)}%)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      for (const id of STATES) {
        await page.goto(at(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${String(s)}%`
          document.querySelectorAll('details').forEach((d) => {
            if (!d.closest('header')) d.open = true
          })
        }, size)
        await settle(page)
        const problems: Problems = []
        await axe(page, id, problems)
        expect(problems, id).toEqual([])
        expect(await reachingPast(page), id).toEqual([])
      }
    })
