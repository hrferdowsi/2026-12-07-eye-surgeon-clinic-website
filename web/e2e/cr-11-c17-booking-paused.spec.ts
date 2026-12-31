// (BA-168, R26a; bugs cr-11-sit10-functional-2-01, cr-11-sit10-accessibility-3-1, -3-2, -3-3) A
// booking form sent after the day's ceiling was reached, with the script and without it; the name of
// the region of times; the h1 around the form for patients abroad. The server's 429 is drawn here by
// the site's own renderer.
import AxeBuilder from '@axe-core/playwright'
import { BODIES, testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { galleryStates, PERSON } from '../dist/fixtures/states.js'
import { createRenderer } from '../dist/renderer.js'
import { baseUrl, outDir } from './support/env.js'
import * as fill from './support/fill.js'
import { lost } from './support/lost.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
type L = (typeof LANGS)[number]
const config = testConfig('sample')
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`

function paused(lang: L): string {
  const r = createRenderer(outDir('sample'))
  const state = galleryStates(config).find((s) => s.id === 'paused')
  if (state === undefined) throw new Error('paused')
  return state.render(
    {
      ...r,
      booking: (vm, l) => r.booking({ ...vm, booking: { ...vm.booking, problem: 'paused' } }, l),
    },
    lang,
  )
}

async function answer(page: Page, path: RegExp, status: number, body: string): Promise<void> {
  await page.route(
    (url) => path.test(url.pathname),
    (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status, contentType: 'text/html; charset=utf-8', body })
        : route.continue(),
  )
}

for (const lang of LANGS)
  for (const script of [true, false])
    test(`BA-168 ${lang}, script ${script ? 'on' : 'off'}: the pause has the focus, and no old time is left`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: script,
        reducedMotion: 'reduce',
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      await answer(page, /\/booking\/$/, 429, paused(lang))
      await page.goto(gallery(lang, 'booking'))
      await page.locator('label.slot').nth(1).click()
      if (script) await page.locator('[data-continue]').click()
      await fill.fillBooking(page, { ...PERSON.en, tel: BODIES.booking.tel })
      await fill.send(page, 'booking')

      const region = page.locator('[data-form-region="booking"]')
      const message = region.locator('.notice[role="alert"]')
      await expect(message).toBeFocused()
      await expect(message).toBeInViewport({ ratio: 1 })
      await expect(message).toContainText(config.booking.paused_line[lang])
      await expect(region.locator('a[href^="tel:"]')).toBeVisible()
      await expect(region.locator('a[href$="/request/"]')).toHaveCount(
        lang === 'fa' || lang === 'en' ? 1 : 0,
      )
      await expect(
        page
          .locator('main :is(input[name="slot"], .next-free, #time, form, [data-offer])')
          .filter({ visible: true }),
      ).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(region.locator('a[href^="tel:"]')).toBeFocused()
      for (const width of [320, 360, 1280]) {
        await page.setViewportSize({ width, height: 640 })
        expect(await lost(page), String(width)).toEqual({ over: 0, out: [], split: [] })
      }
      if (script)
        expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
      await context.close()
    })

for (const lang of LANGS) {
  test(`BA-168 ${lang}: the paused page opened by its address takes no focus`, async ({ page }) => {
    await page.goto(gallery(lang, 'paused'))
    await page.waitForLoadState('load')
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
    await expect(page.locator('main [role="alert"]').filter({ visible: true })).toHaveCount(0)
  })

  test(`cr-11-sit10-accessibility-3-1 ${lang}: the region of times keeps a name without a week`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'booking'))
    const step = (await page.locator('#step-1').innerText()).trim()
    const region = page.getByRole('region', { name: step, exact: true })
    await expect(region).toHaveCount(1)
    await page.locator('[data-week]:not([hidden]) [data-pager="next"]').click()
    await expect(page.locator('#week-2-h')).toBeFocused()
    await expect(region).toHaveCount(1)
  })

  test(`cr-11-sit10-accessibility-3-3 ${lang}: one h1 on the refused form's page, and on /abroad/ after the script`, async ({
    page,
  }) => {
    for (const id of ['abroad-invalid', 'abroad-refused']) {
      await page.goto(gallery(lang, id))
      await expect(page.locator('h1')).toHaveCount(1)
      expect(
        (
          await new AxeBuilder({ page })
            .withRules(['page-has-heading-one', 'heading-order'])
            .analyze()
        ).violations,
      ).toEqual([])
      const body = await (await page.request.get(gallery(lang, id))).text()
      await answer(page, /\/abroad\/request\/$/, id === 'abroad-invalid' ? 422 : 409, body)
      await page.goto(`${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/abroad/`)
      await fill.fillAbroad(page, { ...PERSON.en, tel: BODIES.abroad.tel })
      // Arabic and Tajik have no "Sending" word, by which fill.send finds the button.
      await page.locator('[data-form-region="abroad"] button[type="submit"]').click()
      await expect(page.locator('[data-form-region="abroad"] [data-focus]')).toBeFocused()
      await expect(page.locator('h1')).toHaveCount(1)
      await page.unrouteAll()
    }
  })
}
