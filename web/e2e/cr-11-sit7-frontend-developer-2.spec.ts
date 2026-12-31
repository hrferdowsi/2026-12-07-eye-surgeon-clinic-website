// The bugs of sit round 7 given to frontend-developer-2, and M1's "Tehran, Iran", each with the test
// that would have caught it. The office number at 200% text is in reflow.spec.ts.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

for (const variant of ['sample', 'markoff'] as const)
  test(`cr-11-sit2-regression-1 (M1, BA-133): at 360 by 640 the English home page says "Tehran, Iran" and the booking button is on the first screen (${variant})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${baseUrl(variant)}/en/`)
    await page.evaluate(() => document.fonts.ready)
    const role = page.locator('.hero__role')
    await expect(role).toHaveText('Ophthalmic surgeon and oculoplastic specialist, Tehran, Iran')
    for (const part of [role, page.locator('.hero__actions .btn').first()]) {
      const box = await part.boundingBox()
      expect((box?.y ?? 641) + (box?.height ?? 0)).toBeLessThanOrEqual(640)
    }
  })

/** Gallery pages that answer a send, and what has the focus on them. */
const LANDS: [string, string][] = [
  ['portal-patient-book-done', 'h1'],
  ['portal-patient-cancel', 'h1'],
  ['portal-patient-cancel-late', 'h1'],
  ['portal-patient-change-refused', '.errsum'],
  ['portal-patient-change-phone-refused', '.errsum'],
  ['portal-patient-add-refused', '.errsum'],
  ['portal-patient-add-no-rel', '#a-rel'],
  ['portal-patient-book-refused', '.errsum'],
  ['portal-patient-book-time-refused', '.errsum'],
  ['portal-patient-book-time-limit', '.callus'],
  ['portal-patient-record-refused', '.errsum'],
  ['portal-signup-neither', '.errsum'],
  ['portal-signin-wrong', '[role=alert]'],
  ['invalid', '.errsum'],
  ['taken', '[role=alert]'],
  ['request-invalid', '.errsum'],
  ['abroad-invalid', '.errsum'],
  ['check-invalid', '.errsum'],
]

for (const lang of ['fa', 'en'] as const)
  test(`cr-11-sit7-accessibility-2, -2-2: without the script the answer to a send has the focus and is on the screen (${lang})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 360, height: 640 },
    })
    const page = await context.newPage()
    for (const [id, target] of LANDS)
      // The address of a sent form ends in #done, and a refused page has no such element.
      for (const hash of ['', '#done']) {
        await page.goto('about:blank')
        expect((await page.goto(gallery(lang, id) + hash))?.status(), id).toBe(200)
        await expect(page.locator(`main ${target}:focus`), `${id}${hash}`).toHaveCount(1)
        await expect(page.locator(`main ${target}:focus`), `${id}${hash}`).toBeInViewport()
      }
    await context.close()
  })

for (const lang of ['fa', 'en'] as const)
  test(`cr-11-sit7-accessibility-2, -2-2: with the script the same thing has the focus, given once (${lang})`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('focusin', () => {
        const root = document.documentElement
        root.dataset.focused = String(Number(root.dataset.focused ?? 0) + 1)
      })
    })
    for (const [id, target] of LANDS) {
      await page.goto('about:blank')
      expect((await page.goto(gallery(lang, id)))?.status(), id).toBe(200)
      await expect(page.locator(`main ${target}:focus`), id).toHaveCount(1)
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      expect(await page.locator('html').getAttribute('data-focused'), id).toBe('1')
    }
  })
