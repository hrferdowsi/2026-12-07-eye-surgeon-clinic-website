// (cr-8 cycle 15) The web bugs of SIT round 9 in a browser, from the gallery, each a check that
// fails on the old code: focus kept on a record entry after "Stop showing" (cr-8-sit9-accessibility-5),
// the one-person time step's summary link (cr-8-sit9-accessibility-3), focus on the time step's
// heading (cr-8-sit9-accessibility-4, -mobile-3), a refused edit opened on its entry and a refused
// message kept, with script on and off (cr-8-sit9-accessibility-1, -2, -mobile-1).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('bug cr-8-sit9-accessibility-5: after "Stop showing" on a record entry, focus stays on that entry', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const here = gallery(lang, 'record-care-doctor')
    await page.route('**/staff/notes/*/*/', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 303, headers: { location: here } })
        : route.continue(),
    )
    await page.goto(here)
    const entry = page.locator('li.entry').first()
    const button = entry.locator('form[data-staff-action] button[type=submit]').first()
    // A mark on this document: the answer is swapped in, not loaded as a new page.
    await page.evaluate(() => {
      document.documentElement.dataset.mark = 'kept'
    })
    let posts = 0
    page.on('request', (r) => {
      if (r.method() === 'POST') posts += 1
    })
    await button.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => posts).toBe(1)
    await expect(page.locator('html[data-mark="kept"]')).toHaveCount(1)
    // The same control of the same entry holds focus; the next Tab does not restart at the top.
    await expect(
      page
        .locator('li.entry')
        .first()
        .locator('form[data-staff-action] button[type=submit]')
        .first(),
    ).toBeFocused()
    await page.unrouteAll()
  }
})

test('bug cr-8-sit9-accessibility-3: the one-person summary link moves focus to the group of times', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-patient-book-time-refused'))
    await expect(page.locator('[data-focus="summary"]')).toBeFocused()
    await page.locator('.errsum a[href="#bk-slot"]').click()
    await expect(page.locator('#bk-slot')).toBeFocused()
    await expect(page.locator('#bk-slot')).toHaveAttribute('aria-describedby', 'bk-slot-e')
  }
})

test('bugs cr-8-sit9-accessibility-4, -mobile-3: the time step opens with focus on its heading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  for (const lang of LANGS)
    for (const id of ['portal-patient-book-time', 'portal-patient-book-time-two']) {
      await page.goto(gallery(lang, id))
      const h1 = page.locator('main h1')
      await expect(h1).toBeFocused()
      await expect(h1).toBeInViewport()
    }
})

for (const js of [false, true])
  test.describe(`script ${js ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: js })
    test('bugs cr-8-sit9-accessibility-1, -2, -mobile-1: refused sends keep the text and lead to the field in error', async ({
      page,
    }) => {
      for (const lang of LANGS) {
        await page.goto(gallery(lang, 'record-messages-refused-typed'))
        await expect(page.locator('#sm-text')).toHaveValue(
          lang === 'fa' ? 'لطفاً با بیمار تماس بگیرید.' : 'Please phone the patient.',
        )
        await page.locator('.errsum a[href="#sm-to"]').click()
        await expect(page.locator('#sm-to')).toBeFocused()

        await page.goto(gallery(lang, 'record-care-edit-refused'))
        await expect(page.locator('#cn-302-text')).toBeVisible()
        await page.locator('.errsum a[href="#cn-302-text"]').click()
        await expect(page.locator('#cn-302-text')).toBeFocused()
        await expect(page.locator('#cn-text')).not.toHaveAttribute('aria-invalid', 'true')
      }
    })
  })
