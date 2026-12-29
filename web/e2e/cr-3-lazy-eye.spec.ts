// cr-3 (BA-19, R12b): the lazy-eye topic page, opened cold at 360 by 640 px, shows without
// scrolling the everyday title, his name and role, a call control with the office number as
// digits, and a book control that leads to the language's booking page with `#strabismus`
// (cr-3-T5); following it on the product's own server, the booking form has the strabismus
// reason chosen (R29). The page checks (axe at 360 and 1280 px, sideways scrolling, reduced
// motion, no script) pass on both pages and on the four strabismus area pages. That every other
// area and topic page books with its own area is cr-3-book-fragment.spec.ts.
import { paths } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { formatPhone } from '../src/format.js'
import { baseUrl } from './support/env.js'
import { expect, test } from './flows/product.js'
import { checkPage } from './support/page-check.js'

const config = testConfig('sample')

for (const lang of ['fa', 'en'] as const) {
  const path = paths.topic(lang, 'strabismus', 'lazy-eye')
  test(`BA-19: ${path} at 360 by 640 shows the title, his name${lang === 'fa' ? ' and role' : ''}, call with the number and book to #strabismus without scrolling; following it chooses the strabismus reason`, async ({
    page,
    product,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    const res = await page.goto(`${product.url}${path}`)
    expect(res?.status()).toBe(200)
    await page.evaluate(() => document.fonts.ready)
    const inside = async (selector: string, what: string) => {
      const loc = page.locator(selector).first()
      await expect(loc, what).toBeVisible()
      const box = await loc.boundingBox()
      expect(box, what).not.toBeNull()
      if (box === null) return
      expect(box.y, what).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height, `${what} inside the first screen`).toBeLessThanOrEqual(640)
      expect(box.x, what).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, what).toBeLessThanOrEqual(360)
    }
    await inside('main h1', 'the title')
    await expect(page.locator('main h1')).not.toBeEmpty()
    await inside('.top .brand b', 'his name')
    await expect(page.locator('.top .brand b')).toHaveText(config.doctor.name[lang])
    // (cr-11-T97, DS-151) Beside the mark the English role line is not shown under 480 px.
    if (lang === 'fa') await inside('.top .brand span span', 'his role')
    else await expect(page.locator('.top .brand span span')).toBeHidden()
    await expect(page.locator('.top .brand span span')).toHaveText(config.doctor.role[lang])
    const number = formatPhone(config.office.phone, lang)
    const call = `.bar a[href^="tel:"]`
    await inside(call, 'the call control')
    await expect(page.locator(call)).toContainText(number)
    const book = `.bar a[href="${paths.booking(lang)}#strabismus"]`
    await inside(book, 'the book control')
    await page.locator(book).click()
    await expect(page).toHaveURL(new RegExp(`${paths.booking(lang)}#strabismus$`))
    await expect(
      page.locator('#details input[name="reason"][value="strabismus"]'),
      'the strabismus reason is chosen',
    ).toBeChecked()
  })
}

for (const path of [
  paths.topic('fa', 'strabismus', 'lazy-eye'),
  paths.topic('en', 'strabismus', 'lazy-eye'),
  ...(['fa', 'en', 'ar', 'tg'] as const).map((l) => paths.area(l, 'strabismus')),
])
  test(`BA-19, DS-29: the page checks pass on ${path} (axe at 360 and 1280 px)`, async ({
    browser,
  }) => {
    expect(await checkPage(browser, `${baseUrl('sample')}${path}`)).toEqual([])
  })
