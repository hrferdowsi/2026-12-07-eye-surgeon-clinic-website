// (cr-8-T19) The day list and check-in in a browser, from the gallery: DS-69 (on a 360 by 640
// screen the first visit's row starts inside the first 640 px, in the real fonts, fa and en);
// the menu and its move control open by keyboard with no script; the link page
// puts focus on its heading and "check in" is reached by Tab; a refused change takes focus;
// bug cr-8-sit2-mobile-2: the cancel dialog's warning is a padded box with its icon beside the
// text, in the portal document and in the cr-7 staff document.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T19 criterion 3, DS-69: at 360 by 640 the first visit’s row starts inside the first screen (real fonts)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS)
    for (const who of ['portal-staff', 'portal-doctor']) {
      await page.goto(gallery(lang, `${who}-visits`))
      await page.evaluate(() => document.fonts.ready)
      const top = await page
        .locator('ol.vlist > li.visit')
        .first()
        .evaluate((el) => {
          return el.getBoundingClientRect().top + window.scrollY
        })
      expect(top).toBeLessThan(640)
    }
})

test('cr-8-T19: with script off, the date fields are in view and the move control opens by keyboard', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(gallery('en', 'portal-staff-visits'))
  await expect(page.getByLabel('Month')).toBeVisible()
  const visit = page.locator('.v--wide', { hasText: 'سارا نادری' })
  await visit.locator('.vmenu > summary').focus()
  await page.keyboard.press('Enter')
  const move = visit.locator('details.move summary')
  await move.focus()
  await page.keyboard.press('Enter')
  await expect(visit.getByLabel('New doctor')).toBeVisible()
  await context.close()
})

test('cr-8-T19, DS-68: the link page puts focus on its heading; Tab reaches "check in"', async ({
  page,
}) => {
  for (const [lang, button] of [
    ['fa', 'همین بیمار است: پذیرش'],
    ['en', 'It is this patient: check in'],
  ] as const) {
    await page.goto(gallery(lang, 'link'))
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    let reached = false
    for (let i = 0; i < 12 && !reached; i += 1) {
      await page.keyboard.press('Tab')
      reached = await page
        .getByRole('button', { name: button })
        .first()
        .evaluate((el) => el === document.activeElement)
    }
    expect(reached).toBe(true)
  }
})

test('cr-8-T19 (openapi 1.9.0): a refused state change puts focus on its sentence', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-visits-problem'))
    await expect(page.locator('main .notice--danger').first()).toBeFocused()
  }
})

test('bug cr-8-sit2-mobile-2: the cancel dialog’s warning is padded and rounded, its icon beside the text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const url of [
    `${baseUrl('sample')}/_gallery/staff-cancel/`,
    gallery('fa', 'portal-staff-cancel'),
    gallery('en', 'portal-staff-cancel'),
  ]) {
    await page.goto(url)
    const box = page.locator('.notice--warn').first()
    const style = await box.evaluate((el) => {
      const s = getComputedStyle(el)
      const icon = el.querySelector('.icon')?.getBoundingClientRect()
      const text = el.querySelector('p')?.getBoundingClientRect()
      return {
        display: s.display,
        padding: parseFloat(s.paddingTop),
        radius: parseFloat(s.borderTopLeftRadius),
        bg: s.backgroundColor,
        beside: icon && text ? Math.abs(icon.top - text.top) < 12 : false,
      }
    })
    expect(style.display).toBe('flex')
    expect(style.padding).toBeGreaterThanOrEqual(12)
    expect(style.radius).toBeGreaterThanOrEqual(12)
    expect(style.beside).toBe(true)
    // The warning wash (cr-11-T117), not the plain notice's cream.
    expect(style.bg).not.toBe('rgba(0, 0, 0, 0)')
  }
})

for (const text of ['100%', '200%'] as const)
  test(`cr-8-T19, DS-51, DS-52: no sideways scroll at 320 px and ${text} text on the new states, fa and en`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const wide: string[] = []
    for (const lang of LANGS)
      for (const id of [
        'portal-staff-visits',
        'portal-doctor-visits',
        'portal-staff-visits-go-invalid',
        'link',
        'link-none',
        'doctors',
        'hours',
        'hours-refused',
      ]) {
        await page.goto(gallery(lang, id))
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size
          return document.fonts.ready
        }, text)
        for (const d of await page.locator('details').all())
          await d.evaluate((el) => {
            el.setAttribute('open', '')
          })
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        if (over > 0) wide.push(`${lang}/${id}: ${String(over)} px`)
      }
    expect(wide).toEqual([])
  })
