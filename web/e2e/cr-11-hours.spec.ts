// (cr-11-T145; BA-157, DS-170) A doctor's weekly hours in a browser, from the gallery: a day's two
// times appear with its tick without script, by keyboard; what is sent; focus after a refusal;
// target sizes; no sideways scroll at 200% text.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'hours',
  'hours-own',
  'hours-odd',
  'hours-none',
  'hours-refused',
  'hours-length',
  'doctors',
  'doctors-own',
]

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-11-T145, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      // the two times of a day that is not ticked are hidden by design (DS-170)
      expect(
        await checkPage(browser, gallery(lang, id), {
          hiddenByDesign: '.hday__pair, .hday__pair *',
        }),
      ).toEqual([])
    })

for (const javaScriptEnabled of [true, false])
  test(`DS-170: ticking a day shows its two times, by keyboard, and only ticked days are sent as chosen (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'hours'))
      await expect(page.locator('#h-wed-o')).toBeHidden()
      await expect(page.locator('#h-sun-o')).toHaveValue('10:00')
      await page.locator('#h-wed').focus()
      await page.keyboard.press('Space')
      await expect(page.locator('#h-wed-o')).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(page.locator('#h-wed-o')).toBeFocused()
      await page.locator('#h-wed-o').selectOption('09:15')
      await page.locator('#h-wed-c').selectOption('12:45')
      await page.locator('#h-sun').uncheck()
      let body = ''
      await page.route('**/staff/doctors/2/hours/', (route) => {
        body = route.request().postData() ?? ''
        return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' })
      })
      await page.locator('form.hoursform button[type=submit]').click()
      await expect.poll(() => body).not.toBe('')
      const form = new URLSearchParams(body)
      expect(form.get('ticks')).toBe('on')
      expect(form.has('sun')).toBe(false)
      expect([form.get('wed'), form.get('wed_opens'), form.get('wed_closes')]).toEqual([
        'on',
        '09:15',
        '12:45',
      ])
      expect([form.get('tue'), form.get('slot_minutes')]).toEqual(['on', '20'])
      await page.unrouteAll()
    }
    await context.close()
  })

test('bug cr-11-sit2-accessibility-1: once saved, the notice of the page it lands on has the focus', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const [from, to] of [
      ['hours', 'doctors-saved'],
      ['hours-own', 'days-own-optometrist'],
    ] as const) {
      await page.goto(gallery(lang, from))
      // The Worker's 303 names no fragment: the browser keeps the form's own (Fetch, "location URL").
      await page.route('**/staff/doctors/*/hours/', (route) =>
        route.fulfill({ status: 303, headers: { location: gallery(lang, to) } }),
      )
      await page.locator('form.hoursform button[type=submit]').press('Enter')
      await expect(page).toHaveURL(`${gallery(lang, to)}#done`)
      await expect(page.locator('#done')).toBeFocused()
      await page.unrouteAll()
    }
})

test('BA-157: after a refusal focus is on the first wrong control', async ({ page }) => {
  for (const lang of LANGS)
    for (const [id, field] of [
      ['hours-none', '#h-sat'],
      ['hours-refused', '#h-sun-c'],
      ['hours-length', '#h-len'],
    ] as const) {
      await page.goto(gallery(lang, id))
      await expect(page.locator(field)).toBeFocused()
      await expect(page.locator(field)).toBeInViewport()
    }
})

test('DS-170, DS-52, WCAG 2.5.8: targets of 44 px; no sideways scroll at 320, 360 and 1280 px with 200% text', async ({
  page,
}) => {
  const wrong: string[] = []
  for (const width of [320, 360, 1280])
    for (const lang of LANGS)
      for (const id of STATES) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(gallery(lang, id))
        const small = await page
          .locator('main :is(label.choice, select, button, .btn)')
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
        if (over > 0) wrong.push(`${String(width)} ${lang}/${id}: ${String(over)} px wide`)
      }
  expect(wrong).toEqual([])
})
