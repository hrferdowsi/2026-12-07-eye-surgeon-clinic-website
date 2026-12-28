// (cr-8-T20) The public booking page's cr-8 parts in a browser, from the gallery: DS-70 (the
// sign-in link comes before "Choose this time" in Tab order; since cr-11, DS-106, whom to see
// stands first, so what the first screen of 360 by 640 px shows is whom to see), M2 with script on and off, R92 (the referrer's
// name follows "another doctor or optometrist sent me"), no sideways scroll at 320 and 360
// px with 200% text.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const requiredIn = (page: Page) =>
  page.locator('form.booking').evaluate((f) => {
    const names = [...f.querySelectorAll('input[required], select[required], textarea[required]')]
      .map((i) => i.getAttribute('name') ?? '')
      .filter((n) => n !== '' && n !== 'slot')
    return [...new Set(names)].sort()
  })

test('cr-8-T20, DS-70, cr-11 DS-106: at 360 by 640 whom to see ends inside the first screen (real fonts); "Choose this time" comes after the sign-in link', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    await page.evaluate(() => document.fonts.ready)
    // The panel's entry animation ends first: the layout at rest is what is measured.
    await page.evaluate(() => {
      document.getAnimations().forEach((a) => {
        a.finish()
      })
    })
    const button = page.locator('.next-free .btn')
    const bottom = await button.evaluate((el) => el.getBoundingClientRect().bottom + scrollY)
    test.info().annotations.push({
      type: 'DS-70',
      description: `${lang}: "Choose this time" ends at ${String(Math.round(bottom))} px`,
    })
    const whom = await page
      .locator('.who')
      .evaluate((el) => el.getBoundingClientRect().bottom + scrollY)
    expect(whom).toBeLessThanOrEqual(640)
    // The sign-in link is reached by Tab before the button.
    const link = page.locator('.known a')
    const order = await page.evaluate(() => {
      const a = document.querySelector('.known a')
      const b = document.querySelector('.next-free .btn')
      return a && b ? a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING : 0
    })
    expect(order).toBeTruthy()
    await expect(link).toBeVisible()
  }
})

test('cr-8-T20, M2, R92: with script on, the required inputs are unchanged; the name follows the choice', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    expect(await requiredIn(page)).toEqual([
      'child',
      'consent',
      'first',
      'last',
      'reason',
      'tel',
      'tel_cc',
    ])
    await page.locator('input[name=slot]').first().check({ force: true })
    await page.locator('[data-continue]').click()
    await expect(page.locator('#details')).toBeVisible()
    await page.locator('.optgroup > summary').click()
    // R92: hidden until "another doctor or optometrist sent me".
    await expect(page.locator('[data-ref]')).toBeHidden()
    await page.locator('select[name=source]').selectOption('doctor')
    await expect(page.locator('[data-ref]')).toBeVisible()
  }
})

test('cr-8-T20, M2, R92: with script off, the name field is shown and the required inputs are unchanged', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    expect(await requiredIn(page)).toEqual([
      'child',
      'consent',
      'first',
      'last',
      'reason',
      'tel',
      'tel_cc',
    ])
    await page.locator('.optgroup > summary').click()
    await expect(page.locator('[data-ref]')).toBeVisible()
  }
  await context.close()
})

for (const width of [320, 360])
  test(`cr-8-T20, DS-52: no sideways scroll at ${String(width)} px with 200% text on the booking states`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 })
    const wide: string[] = []
    for (const lang of LANGS)
      for (const id of [
        'booking',
        'booking-routine-refused',
        'booking-routine',
        'booking-routine-phone',
        'booking-routine-none',
        'request',
        'request-optometrist',
      ]) {
        await page.goto(gallery(lang, id))
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
          return document.fonts.ready
        })
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        if (over > 0) wide.push(`${lang}/${id}: ${String(over)} px`)
      }
    expect(wide).toEqual([])
  })
