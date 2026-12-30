// (cr-11, sit round 4) The patient's forms in a browser, from the gallery: where the focus lands after
// a form is accepted (accessibility-1, -2-8), the refusal of an unknown country code (-2-9) and the
// purpose of the birth fields on one's own record (-2-3).
import { expect, test, type Page } from '@playwright/test'
import { portalPaths } from '@clinic/shared'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const path = (lang: L, id: string) => `${lang === 'fa' ? '' : '/en'}/_gallery/portal-patient-${id}/`
const gallery = (lang: L, id: string) => `${baseUrl('sample')}${path(lang, id)}`

/** The server's answer to a send: 303 to `to`, as the Worker gives it, without a fragment. */
const answers = (page: Page, address: string, to: string) =>
  page.route(`**${address}`, (route) =>
    route.fulfill({ status: 303, headers: { location: to }, body: '' }),
  )

const { portal } = portalPaths
/** From, the form's address, what is pressed, and the page the server answers with. */
const SENDS = [
  ['details', portal.erase, '.erase form button[type=submit]', 'details-erase-sent'],
  ['change', portal.change, 'main form.form button[type=submit]', 'details-sent'],
  ['add', portal.addPerson, 'main form.form button[type=submit]', 'home-added'],
  ['home', portal.satisfaction, 'form[action*="satisfaction"] button[type=submit]', 'home-thanks'],
  ['cancel', portal.cancel, 'main form.stack button[type=submit]', 'visits-cancelled'],
] as const

for (const javaScriptEnabled of [true, false])
  test(`bugs cr-11-sit4-accessibility-1, -2-8: an accepted form of the patient lands on its message (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    test.slow()
    const context = await browser.newContext({
      javaScriptEnabled,
      viewport: { width: 360, height: 640 },
    })
    const page = await context.newPage()
    for (const lang of LANGS)
      for (const [from, address, press, to] of SENDS) {
        await answers(page, address(lang), path(lang, to))
        await page.goto(gallery(lang, from))
        const summary = page.locator('.erase details:not([open]) > summary')
        if (from === 'details') await summary.press('Enter')
        // The browser's own check of a question that must be answered.
        if (from === 'home') await page.locator('input[name="answer"]').first().press('Space')
        await page.locator(press).press('Enter')
        await page.waitForURL(`**${path(lang, to)}#done`)
        const done = page.locator('#done[role="status"]')
        await expect(done, `${lang} ${from}`).toBeFocused()
        await expect(done).toBeInViewport()
        await page.unrouteAll()
      }
    await context.close()
  })

test('a refused form sent to #done still has the focus on its summary', async ({ page }) => {
  for (const lang of LANGS)
    for (const id of ['change-refused', 'change-phone-refused', 'add-refused']) {
      await page.goto(`${gallery(lang, id)}#done`)
      await expect(page.locator('.errsum'), `${lang} ${id}`).toBeFocused()
    }
})

test('bug cr-11-sit4-accessibility-2-9, MK-91: an unknown country code is refused with the office number, a link beside the field', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'change-phone-refused'))
    const [before = ''] = (dict(lang).forms.phone.errors.tel_cc?.invalid ?? '').split('{phone}')
    expect(before).not.toBe('')
    const line = page.locator('#c-tel_cc-e')
    await expect(line).toContainText(before.trim())
    await expect(line.locator('a[href^="tel:+98"]')).toBeVisible()
    // One link in the summary's line, to the field, with the number in its words.
    const item = page.locator('.errsum li', { hasText: before.trim() })
    await expect(item.locator('a')).toHaveCount(1)
    await expect(item.locator('a')).toHaveAttribute('href', '#c-tel_cc')
    await expect(item.locator('bdi')).toBeVisible()
  }
})

test('bug cr-11-sit4-accessibility-2-3, WCAG 1.3.5: the birth fields say their purpose on one’s own record in English only', async ({
  page,
}) => {
  const purposes = async (lang: L, id: string) => {
    await page.goto(gallery(lang, id))
    return page
      .locator('.date3 :is(input, select)')
      .evaluateAll((all) => all.map((x) => x.getAttribute('autocomplete')))
  }
  expect(await purposes('en', 'change')).toEqual(['bday-day', 'bday-month', 'bday-year'])
  // A browser's saved birthday is Gregorian, and this page asks for the Persian date.
  expect(await purposes('fa', 'change')).toEqual(['off', 'off', 'off'])
  for (const lang of LANGS)
    for (const id of ['change-other', 'add'])
      expect(await purposes(lang, id), `${lang} ${id}`).toEqual(['off', 'off', 'off'])
})

for (const lang of LANGS)
  for (const id of [
    'change-phone-refused',
    'details-sent',
    'details-erase-sent',
    'visits-cancelled',
  ])
    test(`standards 13h: the page checks pass (${lang}, ${id})`, async ({ browser }) => {
      expect(await checkPage(browser, gallery(lang, id))).toEqual([])
    })
