// (cr-8 cycle 16) The web bugs of SIT round 10 and cr-8-T43 in a browser, from the gallery, each
// a check that fails on the old code: closing an account keeps the place and says "Saved." with
// script on and off (cr-8-sit10-accessibility-1, -mobile-4, -regression-1); "New password" on a
// users row by keyboard (cr-8-sit10-mobile-3); after a payment or a next step the place is kept,
// a refused one shows its summary, a new message focuses its heading (cr-8-sit10-accessibility-2);
// the users filter's dates at 360 to 412 px (cr-8-sit10-mobile-6); a Wednesday next free time in
// the first screen (cr-8-sit10-regression-2); the raise form and the thread edit by keyboard
// (cr-8-T43, cr-8-sit10-functional-3). The portal routes are not on the static server, so POSTs
// are answered with page.route.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

/** Answers the POSTs to `pattern` with the gallery state `id`, as the page the server sends. */
async function answer(page: Page, pattern: string, lang: L, id: string, status = 200) {
  const body = await (await page.request.get(gallery(lang, id))).text()
  await page.route(pattern, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status, contentType: 'text/html; charset=utf-8', body })
      : route.continue(),
  )
}
const mark = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.dataset.mark = 'kept'
  })

test('bugs cr-8-sit10-accessibility-1, -mobile-4, -regression-1: with script, closing an account keeps the row and announces "Saved."', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-users'))
    await answer(page, '**/staff/admin/users/*/disable/', lang, 'admin-users-saved')
    await mark(page)
    await page.locator('tr[data-row="5"] form[data-staff-action] button').focus()
    await page.keyboard.press('Enter')
    // swapped in place: the same document, focus on the same row's next control, the notice said
    await expect(page.locator('tr[data-row="5"] form[data-staff-action] button')).toBeFocused()
    await expect(page.locator('html[data-mark="kept"]')).toHaveCount(1)
    await expect(page.locator('main [role=status]')).not.toBeEmpty()
    await page.unrouteAll()
  }
})

test.describe('script off', () => {
  test.use({ javaScriptEnabled: false })
  test('bugs cr-8-sit10-accessibility-1, -regression-1: without script, closing an account answers the users page with "Saved."', async ({
    page,
  }) => {
    for (const lang of LANGS) {
      const saved = gallery(lang, 'admin-users-saved')
      await page.route('**/staff/admin/users/*/disable/', (route) =>
        route.fulfill({ status: 303, headers: { location: saved } }),
      )
      await page.goto(gallery(lang, 'admin-users'))
      await page.locator('tr[data-row="5"] form.act button').click()
      await expect(page).toHaveURL(saved)
      await expect(page.locator('main [role=status]')).toBeVisible()
      await expect(page.locator('tr[data-row="1"] form')).toHaveCount(0)
      await page.unrouteAll()
    }
  })
  test('bug cr-8-sit10-functional-3: a refused staff message edit leads to its own box (script off)', async ({
    page,
  }) => {
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'staff-thread-edit-refused'))
      await page.locator('.errsum a[href="#th-321-text"]').click()
      await expect(page.locator('#th-321-text')).toBeFocused()
    }
  })
})

test('bug cr-8-sit10-mobile-3: "New password" on a users row opens by keyboard; a refused one leads to its tick', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-users'))
    const summary = page.locator('tr[data-row="5"] details.issue > summary')
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#pw-5-checked')).toBeVisible()
    await page.goto(gallery(lang, 'admin-users-password-refused'))
    await expect(page.locator('tr[data-row="5"] .errsum')).toBeFocused()
    await page.locator('.errsum a[href="#pw-5-checked"]').click()
    await expect(page.locator('#pw-5-checked')).toBeFocused()
  }
})

test('bug cr-8-sit10-functional-3: a refused staff message edit leads to its own box (script on)', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-thread-edit-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a[href="#th-321-text"]').click()
    await expect(page.locator('#th-321-text')).toBeFocused()
  }
})

test('bug cr-8-sit10-accessibility-2: after a payment or a next step the place is kept; a refused payment shows its summary', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-visits'))
    await answer(page, '**/staff/bookings/*/payment/', lang, 'record-visits')
    const row = page.locator('li.row', { has: page.locator('form[action$="/payment/"]') }).first()
    const at = await page
      .locator('li.row')
      .evaluateAll((rows) =>
        rows.findIndex((r) => r.querySelector('form[action$="/payment/"]') !== null),
      )
    await row.locator('details > summary').first().click()
    await row.locator('form[action$="/payment/"] button[type=submit]').focus()
    const before = await page.evaluate(() => scrollY)
    expect(before).toBeGreaterThan(0)
    await mark(page)
    await page.keyboard.press('Enter')
    // the same visit's control holds focus, the page did not go back to the top
    await expect(page.locator('li.row').nth(at).locator('summary').first()).toBeFocused()
    await expect(page.locator('html[data-mark="kept"]')).toHaveCount(1)
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(80)
    await page.unrouteAll()

    // a 422 is shown in place, its summary focused
    await page.goto(gallery(lang, 'record-visits'))
    await answer(page, '**/staff/bookings/*/payment/', lang, 'record-visits-refused', 422)
    const again = page.locator('li.row', { has: page.locator('form[action$="/payment/"]') }).first()
    await again.locator('details > summary').first().click()
    await again.locator('form[action$="/payment/"] button[type=submit]').click()
    await expect(page.locator('main .errsum')).toBeFocused()
    await page.unrouteAll()

    // the next step: focus back on its button
    await page.goto(gallery(lang, 'record-path'))
    await answer(page, '**/path/next-step/', lang, 'record-path')
    const set = page
      .locator('[data-row="next"] form[data-staff-action] button[type=submit]')
      .first()
    await set.focus()
    const y = await page.evaluate(() => scrollY)
    await page.keyboard.press('Enter')
    await expect(
      page.locator('[data-row="next"] form[data-staff-action] button[type=submit]').first(),
    ).toBeFocused()
    expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(80)
    await page.unrouteAll()
  }
})

test('bug cr-8-sit10-accessibility-2: a new message opens its conversation with focus on its heading', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-thread-sent'))
    await expect(page.locator('#th-h')).toBeFocused()
    await page.goto(gallery(lang, 'staff-thread'))
    await expect(page.locator('#th-h')).not.toBeFocused()
  }
})

test('bug cr-8-sit10-mobile-6: in the users filter each date stays together from 360 to 412 px, with space after the export', async ({
  page,
}) => {
  for (const width of [360, 375, 412]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'admin-users'))
      await page.evaluate(() => document.fonts.ready)
      const tops = await page
        .locator('form.filters fieldset')
        .evaluateAll((sets) =>
          sets.map((f) =>
            [...f.querySelectorAll('input')].map((i) => Math.round(i.getBoundingClientRect().top)),
          ),
        )
      expect(tops.length).toBe(2)
      for (const t of tops) expect(new Set(t).size).toBe(1)
      const gap = await page.evaluate(() => {
        // The export stands above the filter (cr-11-T54).
        const show = document.querySelector('form.filters')
        const exp = document.querySelector('form.export')
        return show && exp
          ? show.getBoundingClientRect().top - exp.getBoundingClientRect().bottom
          : -1
      })
      expect(gap).toBeGreaterThanOrEqual(8)
    }
  }
})

test('bug cr-8-sit10-regression-2, DS-70: a Wednesday next free time takes two lines at most at 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking-next-wednesday'))
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => {
      document.getAnimations().forEach((a) => {
        a.finish()
      })
    })
    if (lang === 'en') await expect(page.locator('.next-free b')).toContainText('Wednesday')
    // (cr-11-T18, DS-106) Whom to see stands above the panel now, so the button is no longer in the
    // first screen; what these bugs were about stays: the longest date takes two lines, not three.
    const lines = await page.locator('.next-free b').evaluate((el) => {
      const height = parseFloat(getComputedStyle(el).lineHeight)
      return Math.round(el.getBoundingClientRect().height / height)
    })
    expect(lines).toBeLessThanOrEqual(2)
  }
})

test('cr-8-T43: the requests to the admin open by keyboard; a refused one leads to its fields', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-details'))
    const del = page.locator('details.raise').first()
    await del.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(del.locator('textarea[name=reason]')).toBeVisible()
    await page.goto(gallery(lang, 'own-requests-raise-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.locator('.errsum a[href="#rq-new-reason"]').click()
    await expect(page.locator('#rq-new-reason')).toBeFocused()
  }
})
