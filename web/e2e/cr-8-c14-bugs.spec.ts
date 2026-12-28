// (cr-8 cycle 14) The web bugs of SIT round 8 in a browser, from the gallery, each a check that
// fails on the old code: a row action on "Today"'s address (cr-8-sit5-accessibility-3,
// -mobile-3), state 17 without script (cr-8-sit8-accessibility-1), the routine notice after Back
// (cr-8-sit8-mobile-2), what was typed carried to the optometrist's times (cr-8-sit8-mobile-1)
// and step 2 without step 1's lines (cr-8-sit8-mobile-3).
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('bugs cr-8-sit5-accessibility-3, -mobile-3: on "Today"’s address a redirect to the dated day is the same page: "Saved." shows and the place is kept', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    // The list is opened at one address and names another as its dated one, as /staff/day/ and
    // /staff/day/{today}/ are; the 303 goes to the dated one, whose page holds the notice.
    const target = gallery(lang, 'portal-staff-visits-saved')
    await page.route('**/staff/bookings/*/state/', (route) =>
      route.fulfill({ status: 303, headers: { location: target } }),
    )
    await page.goto(gallery(lang, 'portal-staff-visits'))
    await expect(page.locator('main [role=status]')).toHaveCount(0)
    const dated = new URL(target).pathname
    await page.locator('[data-page-path]').evaluate((el, path) => {
      el.setAttribute('data-page-path', path)
    }, dated)
    let gets = 0
    page.on('request', (r) => {
      if (r.method() === 'GET' && new URL(r.url()).pathname === dated) gets += 1
    })
    const button = page.locator('li.row').nth(2).locator('button[type=submit]').first()
    await button.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => scrollY)
    expect(before).toBeGreaterThan(0)
    await button.click()
    await expect(page.locator('main [role=status]')).toHaveText(
      lang === 'fa' ? 'انجام شد: ثبت شد.' : 'Done: Saved.',
    )
    // One fetch of the answer and no second load, which would lose a one-shot notice.
    expect(gets).toBe(1)
    expect(new URL(page.url()).pathname).toBe(dated)
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(80)
    await expect(page.locator('li.row').nth(2).locator('button[type=submit]').first()).toBeFocused()
    await page.unrouteAll()
  }
})

for (const js of [false, true])
  test.describe(`script ${js ? 'on' : 'off'}`, () => {
    test.use({ javaScriptEnabled: js })
    test('bug cr-8-sit8-accessibility-1 (WCAG 3.3.1): a refused routine booking has an alert summary at the top of the form that leads to the notice', async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 })
      for (const lang of LANGS)
        for (const id of ['booking-routine-refused', 'booking-routine-refused-phone']) {
          const refused = await (await request.get(gallery(lang, id))).text()
          if (js) {
            // With script the form is sent with fetch, and the 422 page's form is swapped in.
            await page.route('**/booking/', (route) =>
              route.request().method() === 'POST'
                ? route.fulfill({ status: 422, contentType: 'text/html', body: refused })
                : route.continue(),
            )
            await page.goto(gallery(lang, 'booking-chosen'))
            await page.locator('form.booking').evaluate((f) => {
              ;(f as HTMLFormElement).requestSubmit()
            })
          } else await page.goto(gallery(lang, id))
          const summary = page.locator('form.booking .errsum[role=alert]')
          await expect(summary).toHaveCount(1)
          if (js) await expect(summary).toBeFocused()
          // Before the times: the first thing a reader meets in the form.
          const first = await page
            .locator('form.booking > :not(input[type=hidden])')
            .first()
            .getAttribute('class')
          expect(first).toContain('errsum')
          await summary.locator('a[href="#routine-notice"]').click()
          const notice = page.locator('#routine-notice')
          await expect(notice).toBeVisible()
          await expect(notice).toBeInViewport()
          await expect(notice.locator('.routine')).toBeVisible()
          await page.unrouteAll()
        }
    })
  })

test('bug cr-8-sit8-mobile-2 (DS-71): answers the browser puts back after the script ran show the routine notice, not the button', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    await page.locator('.next-free .btn').click()
    await expect(page.locator('[data-submit]')).toBeVisible()
    // As Android Chromium does after Back: the radio is set again, with no change event.
    await page.evaluate(() => {
      const r = document.querySelector<HTMLInputElement>('input[name=reason][value=routine]')
      if (r) r.checked = true
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
    })
    await expect(page.locator('[data-routine]')).toBeVisible()
    await expect(page.locator('[data-submit]')).toBeHidden()
  }
})

test('bug cr-8-sit8-mobile-1 (DS-71): with script, the name, mobile and patient number reach the optometrist’s times, and are then removed', async ({
  page,
  request,
}) => {
  for (const lang of LANGS) {
    const routine = await (await request.get(gallery(lang, 'booking-routine'))).text()
    await page.route('**/booking/routine/', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: routine }),
    )
    await page.goto(gallery(lang, 'booking-routine-refused'))
    await page.locator('form.booking input[name=first]').fill('Test')
    await page.locator('form.booking input[name=last]').fill('Patient')
    await page.locator('form.booking input[name=tel]').fill('09120001234')
    await page.locator('form.booking input[name=patient_no]').fill('1234567')
    await page.locator('#routine-notice a[data-carry]').click()
    await page.waitForURL('**/booking/routine/')
    await expect(page.locator('form.booking input[name=calendar]')).toHaveValue('routine')
    await expect(page.locator('form.booking input[name=first]')).toHaveValue('Test')
    await expect(page.locator('form.booking input[name=last]')).toHaveValue('Patient')
    await expect(page.locator('form.booking input[name=tel]')).toHaveValue('09120001234')
    await expect(page.locator('form.booking input[name=patient_no]')).toHaveValue('1234567')
    expect(await page.evaluate(() => sessionStorage.getItem('booking-carry'))).toBeNull()
    // Opened again, the page is empty: nothing is kept after use.
    await page.reload()
    await expect(page.locator('form.booking input[name=first]')).toHaveValue('')
    await page.unrouteAll()
  }
})

test('bug cr-8-sit8-mobile-3: step 2 hides the sign-in lines and the next free time; the new-patient line has space under it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    const space = await page
      .locator('.known--new')
      .evaluate((el) => parseFloat(getComputedStyle(el).marginBlockEnd))
    expect(space).toBeGreaterThanOrEqual(12)
    await page.locator('.next-free .btn').click()
    await expect(page.locator('#details-h')).toBeFocused()
    await expect(page.locator('.known').first()).toBeHidden()
    await expect(page.locator('.known--new')).toBeHidden()
    await expect(page.locator('.next-free')).toBeHidden()
    await page.locator('[data-change]').click()
    await expect(page.locator('.known').first()).toBeVisible()
    await expect(page.locator('.next-free')).toBeVisible()
  }
})

test('cr-8 cycle 14, DS-52: no sideways scroll at 360 px with 200% text on the changed booking states and the day list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'booking-routine-none',
      'booking-routine-refused',
      'booking-routine-refused-phone',
      'portal-staff-visits-saved',
    ]) {
      await page.goto(gallery(lang, id))
      const px = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      if (px > 0) wide.push(`${lang}/${id}: ${String(px)} px`)
    }
  expect(wide).toEqual([])
})
