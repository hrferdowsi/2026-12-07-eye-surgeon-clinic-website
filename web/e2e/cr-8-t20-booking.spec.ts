// (cr-8-T20) The public booking page's cr-8 parts in a browser, from the gallery: DS-70 (at 360 by
// 640 px in the real fonts "Choose this time" ends inside the first screen, fa and en; the
// sign-in link comes before it in Tab order), M2 with script on and off, R92 (the referrer's
// name follows "another doctor or optometrist sent me"), DS-71 (the routine reason puts the
// optometrist's notice in place of the button, entries kept), no sideways scroll at 320 and 360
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

test('cr-8-T20, DS-70: at 360 by 640 the "Choose this time" button ends inside the first screen (real fonts), after the sign-in link', async ({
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
    expect(bottom).toBeLessThanOrEqual(640)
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

test('cr-8-T20, M2, R92, DS-71: with script on, the required inputs are unchanged; the name and the routine notice follow the choices', async ({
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
    // R92: hidden until "another doctor or optometrist sent me".
    await expect(page.locator('[data-ref]')).toBeHidden()
    await page.locator('select[name=source]').selectOption('doctor')
    await expect(page.locator('[data-ref]')).toBeVisible()
    // DS-71: the routine reason replaces the button with the notice; typed entries stay.
    await page.locator('form.booking input[name=first]').fill('Sample')
    await page.locator('form.booking input[name=reason][value=routine]').check()
    await expect(page.locator('[data-routine]')).toBeVisible()
    await expect(page.locator('[data-submit]')).toBeHidden()
    await expect(page.locator('form.booking input[name=first]')).toHaveValue('Sample')
    await page.locator('form.booking input[name=reason][value=other]').check()
    await expect(page.locator('[data-routine]')).toBeHidden()
    await expect(page.locator('[data-submit]')).toBeVisible()
  }
})

test('cr-8-T20, M2, R92: with script off, the name field is shown and the required inputs are unchanged; state 17 is the server’s answer', async ({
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
    await expect(page.locator('[data-ref]')).toBeVisible()
    await expect(page.locator('[data-routine]')).toBeHidden()
    await page.goto(gallery(lang, 'booking-routine-refused'))
    await expect(page.locator('[data-routine] .routine')).toBeVisible()
    await expect(page.locator('[data-submit]')).toBeHidden()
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
        'booking-routine-refused-phone',
        'booking-routine',
        'booking-routine-phone',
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
