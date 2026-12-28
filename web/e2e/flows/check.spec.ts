// W10: check and cancel end to end (R27), and criterion 5 / R28 with JavaScript disabled, on
// the real server. No address visited in any of these flows holds a typed value.
import { paths } from '@clinic/shared'
import { dict } from '../../dist/i18n/index.js'
import { expect, expectNoTypedValue, test } from './product.js'
import {
  PEOPLE,
  addressOnceInTicket,
  bookingUrl,
  chooseTime,
  fillBooking,
  fillRequest,
  referenceOn,
  sendBooking,
  sendRequest,
} from './steps.js'

const TICKET = /\/booking\/done\/[A-Za-z0-9_-]+\/$/

test('R27: a booking is found with its reference and number, cancelled, and its time can be booked again', async ({
  page,
  product,
  visited,
}) => {
  await page.goto(bookingUrl(product.url, 'fa'))
  const slot = await chooseTime(page, 4)
  await fillBooking(page, PEOPLE.fa)
  await sendBooking(page)
  await page.waitForURL(TICKET)
  expect(await addressOnceInTicket(page, 'fa')).toEqual([])
  const ref = await referenceOn(page)

  await page.goto(`${product.url}${paths.check('fa')}`)
  await page.locator('#c-ref').fill(ref)
  await page.locator('#c-tel').fill(PEOPLE.fa.tel)
  await page.locator('[data-form-region="check"] button[type="submit"]').click()
  await expect(page.locator('.ticket__status')).toHaveText(dict('fa').forms.done.booked)
  expect(await referenceOn(page)).toBe(ref)
  // the result came in by script: the footer followed it (DS-2, DS-22)
  expect(await addressOnceInTicket(page, 'fa')).toEqual([])
  await page.locator('[data-form-region="check"] form button[type="submit"]').first().click()
  await expect(page.locator('[data-focus="confirm"]')).toBeVisible()
  await page.locator('[data-focus="confirm"] .btn:not(.btn--line)').click()
  await expect(page.locator('[data-focus="cancelled"]')).toBeVisible()

  await page.goto(bookingUrl(product.url, 'fa'))
  await expect(page.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(1)
  await page.locator(`label.slot:has(input[value="${slot}"])`).click()
  await page.locator('[data-continue]').click()
  await fillBooking(page, PEOPLE.other)
  await sendBooking(page)
  await page.waitForURL(TICKET)
  expect(await referenceOn(page)).not.toBe(ref)
  expectNoTypedValue(visited, [PEOPLE.fa.name, PEOPLE.fa.tel, PEOPLE.other.name, ref])
})

test('criterion 5, R28: with JavaScript disabled the request form creates a request with a reference, a time can be booked, and no address holds a typed value', async ({
  browser,
  product,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const visited: string[] = []
  context.on('request', (r) => {
    if (r.isNavigationRequest()) visited.push(r.url())
  })
  const page = await context.newPage()
  await page.goto(bookingUrl(product.url, 'fa'))
  await expect(page.locator('h1')).toBeVisible()
  await fillRequest(page, PEOPLE.other)
  await sendRequest(page)
  await page.waitForURL(/\/request\/done\/[A-Za-z0-9_-]+\/$/)
  expect(await referenceOn(page)).toMatch(/^[1-9]\d{7}$/)

  await page.goto(bookingUrl(product.url, 'en'))
  await page.locator('[data-form-region="booking"] label.slot').nth(2).click()
  await fillBooking(page, PEOPLE.en)
  await sendBooking(page)
  await page.waitForURL(TICKET)
  expect(await referenceOn(page)).toMatch(/^[1-9]\d{7}$/)
  expectNoTypedValue(visited, [PEOPLE.other.name, PEOPLE.other.tel, PEOPLE.en.name, PEOPLE.en.tel])
  await context.close()
})

test('companion: the address check fails on an address that holds a typed number or name', () => {
  expect(() => {
    expectNoTypedValue(['http://127.0.0.1/find/?q=0912%20000%200011'], [PEOPLE.fa.tel])
  }).toThrow()
  expect(() => {
    expectNoTypedValue(
      [`http://127.0.0.1/?n=${encodeURIComponent(PEOPLE.fa.name)}`],
      [PEOPLE.fa.name],
    )
  }).toThrow()
})
