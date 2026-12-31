// (cr-11-T129; BA-143, DS-161) The likely record in a browser: by keyboard, without script, in both
// drawings, at 320 px with text at 200%, and axe.
import { expect, test } from '@playwright/test'
import { staffEn, staffFa } from '../dist/i18n/staff.js'
import { LANGS, plang, posts } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const base = process.env.E2E_SAMPLE ?? ''

for (const lang of LANGS) {
  const v = (lang === 'fa' ? staffFa : staffEn).visit
  const url = `${base}${plang(lang)}/_gallery/portal-staff-visits-match/`

  test(`cr-11-T129, BA-143 (${lang}): by keyboard, without script, the opened visit links the record and does not check in`, async ({
    browser,
  }) => {
    for (const width of [360, 1280]) {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        serviceWorkers: 'block',
        viewport: { width, height: 800 },
      })
      const page = await context.newPage()
      const sent = await posts(page, '**/staff/bookings/*/link/')
      await page.goto(url)
      const visit = page.locator('li.visit').last()
      const summary = visit
        .locator(width === 360 ? '.v--narrow > summary' : '.v--wide .more > summary')
        .first()
      await expect(visit.getByRole('button', { name: v.match.link })).toHaveCount(0)
      await summary.focus()
      await page.keyboard.press('Enter')
      const link = visit.getByRole('button', { name: v.match.link })
      await expect(link).toHaveCount(1)
      for (const el of [link, visit.getByRole('link', { name: v.match.other })])
        expect((await el.boundingBox())?.height).toBeGreaterThanOrEqual(44)
      let on = false
      for (let i = 0; i < 6 && !on; i += 1) {
        await page.keyboard.press('Tab')
        on = await link.evaluate((el) => el === document.activeElement)
      }
      expect(on).toBe(true)
      await page.keyboard.press('Enter')
      await expect.poll(() => sent.length).toBe(1)
      expect([...(sent[0] ?? [])].filter(([k]) => k !== 'csrf')).toEqual([
        ['patient', '17'],
        ['only', 'link'],
        // (cr-11-sit10-functional-2) The page the link was pressed on, to come back to.
        ['back', `${plang(lang)}/staff/day/2026-12-12/`],
      ])
      await context.close()
    }
  })

  test(`cr-11-T129, DS-161 (${lang}): opened, nothing reaches past the page at 320 px, 200% text, 360 and 1280 px; axe`, async ({
    page,
  }) => {
    const problems: Problems = []
    for (const [width, text] of [
      [320, '100%'],
      [320, '200%'],
      [360, '100%'],
      [1280, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(url)
      await page.evaluate((t) => {
        document.documentElement.style.fontSize = t
        document.querySelectorAll('details.v, details.more').forEach((d) => {
          ;(d as HTMLDetailsElement).open = true
        })
      }, text)
      await expect(page.locator('.match:visible')).toHaveCount(4)
      expect(await reachingPast(page), `${String(width)} ${text}`).toEqual([])
      if (text === '100%') await axe(page, `${lang} ${String(width)}`, problems)
    }
    expect(problems).toEqual([])
    // On paper the mark stays and the probable records do not.
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.match:visible')).toHaveCount(0)
    await expect(page.locator('.tag--likely:visible')).toHaveCount(1)
  })
}
