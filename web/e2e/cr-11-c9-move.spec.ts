// (cr-11-T133; R33b, BA-158, DS-163, DS-185) Moving a visit in a browser: without script and by
// keyboard, what each button sends, where the focus goes, 320 px, 200% text, axe.
import { expect, test } from '@playwright/test'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { LANGS, plang, posts } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const base = process.env.E2E_SAMPLE ?? ''

for (const lang of LANGS) {
  const t = lang === 'fa' ? staffFa : staffEn
  const w = t.visit.time
  const at = (id: string) => `${base}${plang(lang)}/_gallery/${id}/`

  test(`cr-11-T133, BA-158 (${lang}): without script and by keyboard, a time is chosen and sent; "show" and a month say what was pressed`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: 'block',
      viewport: { width: 360, height: 640 },
    })
    const page = await context.newPage()
    const sent = await posts(page, '**/staff/bookings/*/time/**')
    const last = () => Object.fromEntries(sent[sent.length - 1] ?? [])
    await page.goto(at('move'))
    await page.locator('.daypick summary').first().focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await expect(page.locator('input[name="slot"]:checked')).toHaveCount(1)
    await page.getByRole('button', { name: w.save }).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(last()).toMatchObject({ doctor: '1' })
    expect(last().slot).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
    expect(last()).not.toHaveProperty('show')
    expect(last()).not.toHaveProperty('month')

    await page.getByLabel(t.visit.doctorField, { exact: true }).selectOption('3')
    await page.getByRole('button', { name: t.visit.show, exact: true }).press('Enter')
    await expect.poll(() => sent.length).toBe(2)
    expect(last()).toMatchObject({ doctor: '3', show: '1' })

    await page.locator('.months button').nth(5).press('Enter')
    await expect.poll(() => sent.length).toBe(3)
    expect(last().month).toMatch(/^\d{4}-\d\d-\d\d$/)
    // The answer to either opens at the month's heading.
    await page.goto(`${at('move')}#mv-slot-m`)
    await expect(page.locator('#mv-slot-m')).toBeFocused()
    await context.close()
  })

  test(`cr-11-T133 (${lang}): the focus: the heading, a refusal, the answer`, async ({ page }) => {
    await page.goto(at('move'))
    await expect(page.locator('h1')).toBeFocused()
    await page.goto(at('move-none'))
    await expect(page.locator('.errsum')).toBeFocused()
    await page.goto(at('move-taken'))
    await expect(page.getByRole('alert')).toBeFocused()
    await expect(page.getByRole('alert')).toContainText(w.taken)
    await page.goto(`${at('portal-staff-visits-moved')}#done`)
    await expect(page.locator('#done')).toBeFocused()
  })

  test(`cr-11-T133, DS-163, DS-185 (${lang}): nothing reaches past the page at 320 px, 200% text and 1280 px; 44 px; axe`, async ({
    page,
  }) => {
    const problems: Problems = []
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of ['move', 'move-none', 'move-arrived', 'booking-calendars'])
      for (const [width, text] of [
        [320, '100%'],
        [320, '200%'],
        [1280, '100%'],
      ] as const) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(at(id))
        await page.evaluate((x) => (document.documentElement.style.fontSize = x), text)
        expect(await reachingPast(page), `${id} ${String(width)} ${text}`).toEqual([])
        const small = page.locator(
          '.months button, .daypick summary, [name="show"], select[name="doctor"]',
        )
        for (const el of await small.all())
          expect((await el.boundingBox())?.height).toBeGreaterThanOrEqual(44)
        if (text === '100%') await axe(page, `${lang} ${id} ${String(width)}`, problems)
      }
    expect(problems).toEqual([])
  })
}
