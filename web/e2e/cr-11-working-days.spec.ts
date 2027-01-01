// (cr-11-T126, cr-11-T127; BA-145, BA-146, DS-168 to DS-170) The working days and their two forms in
// a browser, from the gallery: the page checks, focus after an answer, the hours that appear by the
// styles alone, what is sent, target sizes, and no sideways scroll with 200% text.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'days',
  'days-closed-run',
  'days-date-wrong',
  'days-has-visits',
  'days-own-optometrist',
  'days-other',
  'close-day',
  'close-day-added',
  'close-day-hours-run',
  'open-day',
  'open-day-works',
]

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-11-T126, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      expect(
        await checkPage(browser, gallery(lang, id), {
          // the hours of "the whole day"; on a phone, days without a label and days gone by
          hiddenByDesign: '.hourspair, .hourspair *, .month > *, .month > * *',
        }),
      ).toEqual([])
    })

test('DS-168, DS-169: focus is on the answer, or on the first wrong field', async ({ page }) => {
  for (const lang of LANGS)
    for (const [id, at] of [
      ['days-closed', '.notice[role=status]'],
      ['days-reopened-still', '.notice[role=status]'],
      ['days-has-visits', '.notice[role=alert]'],
      ['days-date-wrong', '#wd-date'],
      ['close-day-unanswered', 'input[name=stand][value=yes]'],
      ['close-day-added', 'input[name=stand][value=yes]'],
      ['close-day-hours', '#k-to'],
      ['open-day-works', '#o-date'],
      ['open-day-nobody', 'input[name=doctors][value="1"]'],
      ['open-day-closed', '.notice[role=alert]'],
    ] as const) {
      await page.goto(gallery(lang, id))
      await expect(page.locator(at), `${lang}/${id}`).toBeFocused()
      await expect(page.locator(at), `${lang}/${id}`).toBeInViewport()
    }
})

for (const javaScriptEnabled of [true, false])
  test(`DS-169: some hours of a day, by keyboard, and what is sent (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'close-day'))
      await expect(page.locator('#k-from')).toBeHidden()
      await page.locator('input[name=span][value=day]').focus()
      await page.keyboard.press('ArrowDown')
      await expect(page.locator('input[name=span][value=hours]')).toBeChecked()
      await expect(page.locator('#k-from')).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(page.locator('#k-from')).toBeFocused()
      await page.locator('#k-from').selectOption('17:00')
      await page.locator('#k-to').selectOption('18:00')
      await page.locator('input[name=stand][value=no]').check()
      let body = ''
      await page.route('**/staff/closures/', (route) => {
        body = route.request().postData() ?? ''
        return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
      })
      await page.locator('form.dayform button[type=submit]').click()
      await expect.poll(() => body).not.toBe('')
      const form = new URLSearchParams(body)
      form.delete('csrf')
      expect(Object.fromEntries(form)).toEqual({
        doctor: '',
        date: '2026-12-16',
        to_date: '2026-12-16',
        span: 'hours',
        from: '17:00',
        to: '18:00',
        note: '',
        visits_shown: '1,2',
        stand: 'no',
      })
      await page.unrouteAll()
    }
    await context.close()
  })

test('R33a: opening a day sends each ticked doctor', async ({ page }) => {
  await page.goto(gallery('en', 'open-day'))
  await page.locator('input[name=doctors][value="3"]').check()
  let body = ''
  await page.route('**/staff/closures/openings/', (route) => {
    body = route.request().postData() ?? ''
    return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
  })
  await page.locator('form.dayform button[type=submit]').click()
  await expect.poll(() => body).not.toBe('')
  const form = new URLSearchParams(body)
  expect(form.getAll('doctors')).toEqual(['1', '3'])
  expect([form.get('date'), form.get('from'), form.get('to')]).toEqual([
    '2026-12-17',
    '16:00',
    '19:30',
  ])
})

test('DS-168: a list of the days ahead on a phone, seven columns from 48rem', async ({ page }) => {
  for (const lang of LANGS) {
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto(gallery(lang, 'days'))
    const seen = page.locator('.month .md').filter({ visible: true })
    // 21, 23, 25, 26, 28 and 30 Azar; December four more working days
    await expect(seen).toHaveCount(lang === 'fa' ? 6 : 10)
    await expect(page.locator('.month__wd').first()).toBeHidden()
    await page.setViewportSize({ width: 800, height: 800 })
    await expect(seen).toHaveCount(lang === 'fa' ? 30 : 31)
    await expect(page.locator('.month__wd').first()).toBeVisible()
  }
})

test('DS-52, WCAG 2.5.8: targets of 44 px; no sideways scroll at 320, 360, 768 and 1280 px with 200% text', async ({
  page,
}) => {
  const wrong: string[] = []
  for (const width of [320, 360, 768, 1280])
    for (const lang of LANGS)
      for (const id of STATES) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, id))
        const small = await page
          .locator('main :is(label.choice, select, button, .btn, a.md, .months a, .inside a)')
          .evaluateAll((els) =>
            els
              .filter((el) => el.checkVisibility())
              .map((el) => Math.round(el.getBoundingClientRect().height))
              .filter((h) => h < 44),
          )
        if (small.length > 0) wrong.push(`${String(width)} ${lang}/${id}: ${small.join(' ')} px`)
        const over = await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
          return document.documentElement.scrollWidth - document.documentElement.clientWidth
        })
        if (over > 0) wrong.push(`${String(width)} ${lang}/${id}: ${String(over)} px over`)
      }
  expect(wrong).toEqual([])
})
