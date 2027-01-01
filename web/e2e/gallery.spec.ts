// W5: every gallery state in a browser (standards section 8): the page checks in both languages,
// the ticket's first screen, and the booking form used with JavaScript off.
import { expect, test } from '@playwright/test'
import { BODIES, testConfig } from '@clinic/shared/fixtures'
import { galleryStates } from '../dist/fixtures/states.js'
import { PERSON } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'
import { fillName } from './support/fill.js'
import { shortAtEnd } from './support/motion.js'
import { checkPage, settle } from './support/page-check.js'

const ALL = galleryStates(testConfig('sample'))
const STATES = ALL.map((s) => s.id)
/** (cr-2-T8) Arabic and Tajik have every state but the call request's (R43). */
const KEY_STATES = ALL.filter((s) => s.coreOnly !== true).map((s) => s.id)
const prefixOf = (lang: string) => (lang === 'fa' ? '' : `/${lang}`)

// The gallery is the same set of states in both builds; the filled build adds the minimum age,
// the licence box and every optional value, so the states that show them run there too.
const FILLED = new Set([
  'booking',
  'under-age',
  'ticket',
  'request-done',
  'check-result',
  'not-found',
])

test.describe('page checks', () => {
  for (const variant of ['sample', 'filled'] as const)
    for (const lang of ['fa', 'en'] as const)
      for (const id of STATES) {
        if (variant === 'filled' && !FILLED.has(id)) continue
        test(`criterion 9: the page checks pass on gallery state ${id} (${lang}, ${variant})`, async ({
          browser,
        }) => {
          const url = `${baseUrl(variant)}${lang === 'en' ? '/en' : ''}/_gallery/${id}/`
          // Before a time is chosen the chosen-time bar is absent by design (F4, Motion 17).
          // (cr-8-T20) so is the routine page's, before a time is chosen.
          // (cr-8 cycle 16) and the Wednesday next free time's (bug cr-8-sit10-regression-2),
          // (cr-9-T4) and the longest English date's (bug cr-8-regression-p2-8).
          const options = [
            'booking',
            'booking-routine',
            'booking-next-wednesday',
            'booking-next-long',
            // (cr-11-T121) the two that show what this device remembers: no time is chosen
            'booking-remembered',
            'phone-remembered',
            // (cr-11-T123) the times with the second action off
            'booking-second-off',
          ].includes(id)
            ? { hiddenByDesign: '.sticky-next' }
            : {}
          expect(await checkPage(browser, url, options)).toEqual([])
        })
      }
  // cr-2-T8: every Arabic and Tajik state at 360 and 1280 px (axe, scrolling, motion, no script).
  for (const lang of ['ar', 'tg'] as const)
    for (const id of KEY_STATES)
      test(`cr-2-T8: the page checks pass on gallery state ${id} (${lang})`, async ({
        browser,
      }) => {
        const url = `${baseUrl('sample')}${prefixOf(lang)}/_gallery/${id}/`
        const options = [
          'booking',
          'booking-next-wednesday',
          'booking-next-long',
          'booking-remembered',
          'phone-remembered',
          'booking-second-off',
        ].includes(id)
          ? { hiddenByDesign: '.sticky-next' }
          : {}
        expect(await checkPage(browser, url, options)).toEqual([])
      })
})

// cr-2-T8 (DS-24): the Arabic and Tajik tickets too; the Tajik address is the longest.
for (const lang of ['fa', 'en', 'ar', 'tg'] as const)
  test(`R22, DS-24: the ticket fits 360 by 640 px without scrolling (${lang})`, async ({
    page,
  }) => {
    const prefix = prefixOf(lang)
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${baseUrl('sample')}${prefix}/_gallery/ticket/`)
    await settle(page)
    for (const selector of [
      '.done-head h1',
      '.ticket__top .ref',
      '.ticket__when b',
      '.ticket dl',
      // DS-24 asks the Tajik ticket (the longest address) for the heading, reference, date and
      // time, address and number in the first 640 px; its closing paragraph follows below.
      ...(lang === 'tg' ? [] : ['.ticket__main > p.small']),
    ]) {
      const box = await page.locator(selector).boundingBox()
      expect(box, selector).not.toBeNull()
      expect((box?.y ?? 999) + (box?.height ?? 0), selector).toBeLessThanOrEqual(640)
    }
  })

for (const lang of ['fa', 'en'] as const) {
  const prefix = lang === 'en' ? '/en' : ''

  test(`criterion 9: with JavaScript off a time can be chosen and the booking form sent (${lang})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    let posted = ''
    await page.route('**/booking/', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      posted = route.request().postData() ?? ''
      return route.fulfill({ status: 303, headers: { Location: `${prefix}/_gallery/ticket/` } })
    })
    await page.goto(`${baseUrl('sample')}${prefix}/_gallery/booking/`)
    const slot = page.locator('input[name="slot"]').nth(2)
    const value = await slot.getAttribute('value')
    await page.locator('label.slot').nth(2).click()
    await expect(slot).toBeChecked()
    await fillName(page, 'b', PERSON.fa)
    await page.locator('#b-tel').fill(BODIES.booking.tel)
    await page.locator('input[name="child"][value="no"]').check()
    await page.locator('input[name="reason"]').first().check()
    await page.locator('#b-consent').check()
    await page.locator('#details button[type="submit"]').click()
    await page.waitForURL(/_gallery\/ticket\/$/)
    const body = new URLSearchParams(posted)
    expect(body.get('slot')).toBe(value)
    expect(body.get('form_token')).toBe(BODIES.booking.form_token)
    expect(body.get('company_site')).toBe('')
    expect(body.get('consent')).toBe('on')
    await context.close()
  })

  test(`R9a: at the end of the booking page no scroll-linked animation is short of its end (${lang})`, async ({
    page,
  }) => {
    for (const width of [360, 1280, 1920]) {
      await page.setViewportSize({ width, height: width === 360 ? 640 : 900 })
      await page.goto(`${baseUrl('sample')}${prefix}/_gallery/booking/`)
      expect(await shortAtEnd(page), `${String(width)} px`).toEqual([])
    }
  })

  test(`state 06: a refused form shows the summary first and ties a message to each field (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${baseUrl('sample')}${prefix}/_gallery/invalid/`)
    const form = page.locator('form[data-form-region="booking"]')
    const first = form.locator('> :not(input[type="hidden"])').first()
    await expect(first).toHaveClass(/errsum/)
    for (const field of ['tel', 'consent']) {
      const input = page.locator(`#b-${field}`)
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      const describedBy = (await input.getAttribute('aria-describedby')) ?? ''
      expect(describedBy).toContain(`b-${field}-e`)
      await expect(page.locator(`#b-${field}-e`)).toBeVisible()
    }
  })
}
