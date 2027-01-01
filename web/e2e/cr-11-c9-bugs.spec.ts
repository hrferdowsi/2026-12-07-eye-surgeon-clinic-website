// (cr-11, cycle 9; bugs cr-11-sit2-functional-2-01, -2-02, accessibility-2-3, -2-5) Where the focus is
// once a page answers, in a browser. The gallery's pages stand for the server's answers.
import { expect, test, type Page } from '@playwright/test'
import { suggestStates } from '../dist/fixtures/combo.js'
import { portalDict } from '../dist/i18n/portal.js'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { baseUrl } from './support/env.js'
import { LANGS, openLookUp, plang, suggests, type L } from './support/look-up.js'
import { axe, type Problems } from './support/page-check.js'

const at = (lang: L, id: string) => `${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`

/** Answers the next POST to `path` with a page of the gallery, and gives what was sent. */
async function answers(page: Page, path: string, lang: L, id: string) {
  const sent: URLSearchParams[] = []
  const body = await (await page.request.get(at(lang, id))).text()
  await page.route(path, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body })
  })
  return sent
}

for (const lang of LANGS) {
  const t = lang === 'fa' ? staffFa : staffEn
  const w = portalDict(lang).combo

  test(`functional-2-01 (${lang}): "continue without a record", by keyboard, lands on the first name`, async ({
    page,
  }) => {
    const vm = suggestStates(lang).continue
    if (vm === undefined) throw new Error('no "continue" state')
    await suggests(page, vm)
    const sent = await answers(page, '**/staff/bookings/', lang, 'portal-staff-booking-new')
    await openLookUp(page, lang, 'portal-staff-booking-new')
    const field = page.locator('#n-patient')
    await field.fill('کاوه نیست')
    await expect(page.getByRole('option', { name: w.offer.continue })).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForURL(/#n-first$/)
    expect(sent[0]?.get('clear')).toBe('patient')
    expect(sent[0]?.get('patient_q')).toBe('کاوه نیست')
    await expect(page.locator('#n-first')).toBeFocused()
    await expect(page.locator('#n-first')).toBeInViewport()
  })

  test(`functional-2-01 (${lang}): "change" without script opens the page at the field`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    await answers(page, '**/staff/bookings/', lang, 'portal-staff-booking-new')
    await page.goto(at(lang, 'portal-staff-booking-chosen'))
    await page.getByRole('button', { name: w.changeName }).click()
    await page.waitForURL(/#n-patient$/)
    await expect(page.locator('#n-patient')).toBeFocused()
    await context.close()
  })

  test(`accessibility-2-3 (${lang}): after the plain search the focus is on the first patient found, or on "nobody"`, async ({
    page,
  }) => {
    for (const id of ['message-new-found', 'portal-staff-booking-search']) {
      await page.goto(at(lang, id))
      const first = page.getByRole('radio').first()
      await expect(first, id).toBeFocused()
      await expect(first, id).not.toBeChecked()
    }
    await page.goto(at(lang, 'portal-staff-booking-nobody'))
    await expect(page.locator('[data-focus="results"]')).toBeFocused()
    // a refused form keeps its own order: its summary first
    await page.goto(at(lang, 'portal-staff-booking-found'))
    await expect(page.locator('.errsum')).toBeFocused()
  })

  test(`functional-2-02, accessibility-2-3 (${lang}): "too many searches" and a refused account take the focus as alerts`, async ({
    page,
  }) => {
    for (const id of [
      'portal-staff-patients-limited',
      'portal-staff-booking-limited',
      'link-limited',
    ]) {
      await page.goto(at(lang, id))
      const alert = page.getByRole('alert').filter({ hasText: t.patients.limited })
      await expect(alert, id).toBeFocused()
      await expect(alert, id).toHaveClass(/notice--danger/)
    }
    await page.goto(at(lang, 'record-links-problem'))
    await expect(page.getByRole('alert')).toBeFocused()
  })

  test(`accessibility-2-5 (${lang}): the results of the check-in search are a heading with the focus; axe finds nothing`, async ({
    page,
  }) => {
    await page.goto(at(lang, 'link-results'))
    await expect(page.getByRole('heading', { level: 2, name: t.visit.results })).toBeFocused()
    const problems: Problems = []
    await axe(page, 'results', problems)
    expect(problems).toEqual([])
  })
}
