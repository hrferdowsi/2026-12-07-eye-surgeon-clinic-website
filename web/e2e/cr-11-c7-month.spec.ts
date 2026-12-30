// (cr-11-T130; DS-163, BA-150 for staff, openapi Q24) The phone booking's month, day and time in a
// browser: by keyboard, without script, at 320 px with text at 200%, and what a month button sends.
import { expect, test, type Page } from '@playwright/test'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { baseUrl } from './support/env.js'
import { reachingPast } from './support/page-check.js'

type L = 'fa' | 'en'
const LANGS: L[] = ['fa', 'en']
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-staff-${id}/`

/** Every post of the form is kept and answered with a later month's page, as the server does. */
async function answered(page: Page, lang: L): Promise<URLSearchParams[]> {
  const sent: URLSearchParams[] = []
  const body = await (await page.request.get(gallery(lang, 'booking-month'))).text()
  await page.route('**/staff/bookings/', async (route) => {
    sent.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body })
  })
  return sent
}

for (const lang of LANGS) {
  for (const js of [true, false])
    test(`cr-11-T130 (${lang}, script ${js ? 'on' : 'off'}): a month button sends what was typed, with fields still empty, and the answer opens on the month's heading`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js, serviceWorkers: 'block' })
      const page = await context.newPage()
      const sent = await answered(page, lang)
      await page.goto(gallery(lang, 'booking-request'))
      await page.locator('#n-note').fill('sample note')
      await page.locator('#n-last').fill('')
      const month = page.locator('button[name="month"]').nth(3)
      await month.focus()
      await Promise.all([page.waitForURL('**/staff/bookings/**'), page.keyboard.press('Enter')])
      expect(sent).toHaveLength(1)
      const form = sent[0]
      expect(form?.get('month')).toMatch(/^\d{4}-\d\d-\d\d$/)
      expect(form?.get('shown_month')).toMatch(/^\d{4}-\d\d-\d\d$/)
      expect(form?.get('month')).not.toBe(form?.get('shown_month'))
      expect(form?.get('note')).toBe('sample note')
      expect(form?.get('first')).not.toBe('')
      const head = page.locator('#n-slot-m')
      await expect(head).toBeFocused()
      await expect(head).toBeInViewport()
      await expect(page.locator('button[name="month"][aria-current]')).toHaveCount(1)
      await expect(page.locator('#n-note')).not.toHaveValue('')
      await expect(page.locator('#n-first')).not.toHaveValue('')
      await context.close()
    })

  for (const js of [true, false])
    test(`cr-11-sit3-functional-1 (${lang}, script ${js ? 'on' : 'off'}): "another day or time" on a fixed time sends what was typed`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: js, serviceWorkers: 'block' })
      const page = await context.newPage()
      const sent = await answered(page, lang)
      await page.goto(gallery(lang, 'booking-calendar'))
      await page.locator('#n-first').fill('Sample')
      await page.locator('#n-tel').fill('09120000011')
      await page.locator('#n-note').fill('typed on the phone')
      // The last name is still empty: that holds nothing back.
      const other = page.getByRole('button', {
        name: (lang === 'fa' ? staffFa : staffEn).bookingForm.another,
      })
      expect((await other.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      await other.focus()
      await Promise.all([page.waitForURL('**/staff/bookings/**'), page.keyboard.press('Enter')])
      expect(sent).toHaveLength(1)
      const form = Object.fromEntries(sent[0] ?? [])
      expect(form).toMatchObject({
        first: 'Sample',
        tel: '09120000011',
        note: 'typed on the phone',
        doctor: '2',
      })
      expect(form.month).toBe(form.slot?.slice(0, 10))
      await expect(page.locator('#n-slot-m')).toBeFocused()
      await context.close()
    })

  test(`cr-11-T130 (${lang}): by keyboard a day opens, a time is chosen, and a time of another day takes its place`, async ({
    page,
  }) => {
    const sent = await answered(page, lang)
    await page.goto(gallery(lang, 'booking-month'))
    const days = page.locator('.daypick details')
    const active = () =>
      page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value ?? '')
    await days.nth(0).locator('summary').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    const first = await active()
    expect(first).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
    // Opening another day closes the first, whose time stays chosen and marked.
    await days.nth(1).locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(days.nth(0)).not.toHaveAttribute('open')
    await expect(page.locator('input[name="slot"]:checked')).toHaveValue(first)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    const second = await active()
    expect(second.slice(0, 10)).not.toBe(first.slice(0, 10))
    await expect(page.locator('input[name="slot"]:checked')).toHaveCount(1)
    await Promise.all([
      page.waitForURL('**/staff/bookings/'),
      page.locator('.btn-row button').click(),
    ])
    expect(sent[0]?.getAll('slot')).toEqual([second])
    expect(sent[0]?.has('month')).toBe(false)
    expect(sent[0]?.has('shown_month')).toBe(true)
  })

  test(`cr-11-T130 (${lang}): Enter in a field saves the form and does not press a month`, async ({
    page,
  }) => {
    const sent = await answered(page, lang)
    await page.goto(gallery(lang, 'booking-request'))
    await Promise.all([
      page.waitForURL('**/staff/bookings/'),
      page.locator('#n-first').press('Enter'),
    ])
    expect(sent[0]?.has('month')).toBe(false)
  })

  test(`cr-11-T130 (${lang}): full and closed days cannot be opened or reached; targets are 44 and 48 px high; nothing scrolls sideways at 320 px and 200% text`, async ({
    page,
  }) => {
    await page.goto(gallery(lang, 'booking-month-chosen'))
    await expect(page.locator('.dp--off')).toHaveCount(2)
    await expect(page.locator('.dp--off :is(a, button, input, summary)')).toHaveCount(0)
    const low = await page.evaluate(() =>
      [
        ...[...document.querySelectorAll('.months button, .slot')]
          .filter((e) => e.checkVisibility())
          .map((e) => [e, 44] as const),
        ...[...document.querySelectorAll('.daypick summary, .dp--off')].map(
          (e) => [e, 48] as const,
        ),
      ]
        .filter(([e, min]) => e.getBoundingClientRect().height < min)
        .map(([e]) => e.textContent),
    )
    expect(low).toEqual([])
    await page.setViewportSize({ width: 320, height: 640 })
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })
    expect(await reachingPast(page)).toEqual([])
  })
}

for (const lang of LANGS)
  test(`bug cr-11-T130-techlead-1 (${lang}): from the one fixed time, a link of 44 px leads to the months, also at 320 px with text at 200%`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto(gallery(lang, 'booking-calendar'))
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    const link = page.locator('main a[href*="/staff/bookings/new/month/"]')
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    expect(await reachingPast(page)).toEqual([])
    await page.locator('main h1').evaluate((h) => {
      h.tabIndex = -1
      h.focus()
    })
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await page.route('**/staff/bookings/new/month/**', (r) => r.fulfill({ body: 'months' }))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(
      new RegExp(`${lang === 'fa' ? '' : '/en'}/staff/bookings/new/month/\\d{4}-\\d\\d-\\d\\d/2/$`),
    )
  })
