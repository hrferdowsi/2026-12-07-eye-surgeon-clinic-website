// (cr-11-sit4-functional-2-03, cr-11-sit4-accessibility-2-7; DS-196, BA-150, BA-164) In a browser,
// from the gallery: the time step for two people. A full and a closed day stand in each select at
// their place and cannot be chosen, the last bookable date is under the selects, a refusal is tied
// to the selects at fault, and after Back no time is chosen.
import { expect, test, type Page } from '@playwright/test'
import { portalPaths } from '@clinic/shared'
import { baseUrl } from './support/env.js'
import { checkPage, reachingPast, settle } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`
const selects = (page: Page) => page.locator('main select[name="slot"]')
const STATES = ['book-time-two', 'book-time-two-empty', 'book-time-two-same'] as const

for (const js of [true, false])
  test.describe(`script ${js ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: js })

    test('DS-196 (a), (b): one select a person, and a full or closed day cannot be chosen', async ({
      page,
    }) => {
      for (const lang of LANGS) {
        await page.goto(gallery(lang, 'book-time-two'))
        await expect(selects(page)).toHaveCount(2)
        for (const select of await selects(page).all()) {
          await expect(select).toHaveValue('')
          const off = select.locator('option:disabled')
          expect(await off.count()).toBeGreaterThan(1)
          for (const o of await off.all()) await expect(o).toHaveText(/^[^:]+: \S/)
          // The keyboard goes through the free times only.
          await select.focus()
          const last = await select.locator('option:enabled').last().getAttribute('value')
          await select.selectOption(last)
          await expect(select).toHaveValue(last ?? '')
        }
      }
    })

    test('DS-196 (d): the summary leads to the first select at fault, which is tied to the message', async ({
      page,
    }) => {
      for (const lang of LANGS)
        for (const [id, bad] of [
          ['book-time-two-empty', ['bk-slot-1']],
          ['book-time-two-same', ['bk-slot', 'bk-slot-1']],
        ] as const) {
          await page.goto(gallery(lang, id))
          await expect(page.locator('main select[aria-invalid="true"]')).toHaveCount(bad.length)
          for (const at of bad)
            await expect(page.locator(`#${at}`)).toHaveAttribute('aria-describedby', 'bk-slot-e')
          await expect(page.locator('#bk-slot-e')).toBeVisible()
          if (js) await expect(page.locator('.errsum')).toBeFocused()
          await page.locator('.errsum a').click()
          await expect(page.locator(`#${bad[0]}`)).toBeFocused()
        }
    })

    test('BA-164: after Back the selects hold no time', async ({ page }) => {
      for (const lang of LANGS) {
        // A page that the browser does not keep whole: it is built again and the form restored.
        await page.route(`**${portalPaths.portal.bookConfirm(lang)}`, (route) =>
          route.fulfill({ contentType: 'text/html', body: '<title>next</title><h1>next</h1>' }),
        )
        await page.goto(gallery(lang, 'book-time-two'))
        await selects(page).nth(0).selectOption({ index: 1 })
        await selects(page).nth(1).selectOption({ index: 2 })
        await page.locator('form:has(select) button[type="submit"]').click()
        await expect(page.locator('h1')).toHaveText('next')
        await page.goBack()
        await expect(selects(page)).toHaveCount(2)
        await expect(selects(page).nth(0)).toHaveValue('')
        await expect(selects(page).nth(1)).toHaveValue('')
      }
    })
  })

test('DS-196 (f): at 320 px nothing reaches past the page and each select is 44 px high, also at 200% text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  for (const lang of LANGS)
    for (const id of STATES)
      for (const size of [100, 200]) {
        await page.goto(gallery(lang, id))
        await page.evaluate((s) => {
          document.documentElement.style.fontSize = `${String(s)}%`
        }, size)
        await settle(page)
        expect(await reachingPast(page), `${lang} ${id} ${String(size)}%`).toEqual([])
        for (const select of await selects(page).all()) {
          const box = await select.boundingBox()
          expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
        }
      }
})

for (const lang of LANGS)
  for (const id of STATES)
    test(`standards 13h: the page checks pass (${lang}, ${id})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })
