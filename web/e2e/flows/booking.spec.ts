// W10: booking on the real server. Criterion 6 in both languages, state 03 on the `full`
// scenario, R25 b, c and e against the real booking route.
import type { Lang } from '@clinic/shared'
import { paths } from '@clinic/shared'
import { persianDateEn, timeLabel, whenLabel } from '../../dist/format-time.js'
import { expect, expectNoTypedValue, test } from './product.js'
import {
  PEOPLE,
  addressOnceInTicket,
  bookingUrl,
  chooseTime,
  fillBooking,
  instantOfSlot,
  referenceOn,
  sendBooking,
} from './steps.js'

const DONE = /\/booking\/done\/[A-Za-z0-9_-]+\/$/

for (const lang of ['fa', 'en'] as const satisfies readonly Lang[]) {
  test(`criterion 6: a patient books a free time and sees the ticket with the ${lang === 'fa' ? 'Jalali' : 'Gregorian'} date; the time then shows as taken (${lang})`, async ({
    page,
    product,
    visited,
  }) => {
    const who = PEOPLE[lang]
    await page.goto(bookingUrl(product.url, lang))
    const slot = await chooseTime(page, 2)
    await fillBooking(page, who)
    await sendBooking(page)
    await page.waitForURL(DONE)
    const at = instantOfSlot(slot)
    await expect(page.locator('.ticket__when b')).toHaveText(whenLabel(at, lang))
    if (lang === 'en') await expect(page.locator('.ticket__when')).toContainText(persianDateEn(at))
    expect(await referenceOn(page)).toMatch(/^[1-9]\d{7}$/)
    expect(await addressOnceInTicket(page, lang)).toEqual([])
    await page.goto(bookingUrl(product.url, lang))
    await expect(page.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(0)
    await expect(
      page.locator('[data-form-region="booking"]').getByText(timeLabel(at, lang)).first(),
    ).toBeAttached()
    expectNoTypedValue(visited, [who.name, who.tel])
  })
}

test.describe('the full scenario', () => {
  test.use({ scenario: 'full' })
  test('criterion 6, state 03: with no free time in 45 days the request form leads', async ({
    page,
    product,
  }) => {
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(bookingUrl(product.url, lang))
      await expect(page.locator('input[name="slot"]')).toHaveCount(0)
      const request = page.locator('[data-form-region="request"]')
      await expect(request).toBeVisible()
      const form = page.locator('[data-form-region="booking"]')
      if ((await form.count()) > 0) {
        const top = await request.boundingBox()
        const booking = await form.boundingBox()
        expect(top?.y ?? 0).toBeLessThan(booking?.y ?? 0)
      }
    }
  })
})

test('R25 c, criterion 6: a second browser sending the same time gets state 04 with its entries kept', async ({
  page,
  browser,
  product,
}) => {
  const other = await browser.newContext()
  const second = await other.newPage()
  await page.goto(bookingUrl(product.url, 'fa'))
  await second.goto(bookingUrl(product.url, 'fa'))
  const slot = await chooseTime(page, 1)
  const same = await chooseTime(second, 1)
  expect(same).toBe(slot)
  await fillBooking(page, PEOPLE.fa)
  await fillBooking(second, PEOPLE.other)
  await sendBooking(page)
  await page.waitForURL(DONE)
  await sendBooking(second)
  await expect(second.locator('[data-focus="taken"]')).toBeFocused()
  await expect(second.locator('#b-name')).toHaveValue(PEOPLE.other.name)
  await expect(second.locator('#b-tel')).toHaveValue(PEOPLE.other.tel)
  await expect(second.locator(`input[name="slot"][value="${slot}"]`)).toHaveCount(0)
  expect(second.url()).toBe(bookingUrl(product.url, 'fa'))
  await other.close()
})

test('R25 b: a booking whose answer is withheld shows state 05; sending again ends on the same ticket', async ({
  page,
  product,
}) => {
  await page.clock.install()
  let first = ''
  await page.route(
    (url) => url.pathname === paths.booking('fa'),
    async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      if (first !== '') return route.continue()
      const res = await route.fetch({ maxRedirects: 0 })
      first = res.headers().location ?? '?'
      // The answer is never delivered: the page waits 15 s and gives up.
    },
  )
  await page.goto(bookingUrl(product.url, 'fa'))
  await chooseTime(page, 0)
  await fillBooking(page, PEOPLE.fa)
  await sendBooking(page)
  await expect.poll(() => first).not.toBe('')
  await page.clock.runFor(15_000)
  const notice = page.locator('[data-js-notice]')
  await expect(notice).toBeFocused()
  await expect(page.locator('#b-name')).toHaveValue(PEOPLE.fa.name)
  await sendBooking(page)
  await page.waitForURL(DONE)
  expect(new URL(page.url()).pathname).toBe(first)
})

test('R25 e: offline when sending, the booking says so at once and keeps the entries; sent again it books', async ({
  page,
  context,
  product,
}) => {
  await page.goto(bookingUrl(product.url, 'en'))
  await chooseTime(page, 3)
  await fillBooking(page, PEOPLE.en)
  await context.setOffline(true)
  await sendBooking(page)
  await expect(page.locator('[data-js-notice]')).toBeFocused()
  await expect(page.locator('#b-name')).toHaveValue(PEOPLE.en.name)
  await context.setOffline(false)
  await sendBooking(page)
  await page.waitForURL(DONE)
})
