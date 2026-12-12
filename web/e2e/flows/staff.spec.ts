// W11: the staff journeys of criterion 7, R30 and R32 on the real server with the `staff` seed
// scenario. Nothing is stubbed. Where a patient is part of the journey (a closed time, a phone
// booking, a freed time), the patient uses the real booking page in another browser context.
import { paths } from '@clinic/shared'
import { PEOPLE, bookingUrl, chooseTime, fillBooking, sendBooking } from './steps.js'
import { expect, test } from './product.js'
import {
  SEEDED_NAMES,
  expectSignInOnly,
  freeRow,
  signIn,
  slotParts,
  submitAndLand,
} from './staff-steps.js'

test.use({ scenario: 'staff' })

const WRONG = 'نام کاربری یا گذرواژه درست نیست.'
const ENDED = 'برای ادامه دوباره وارد شوید.'
const DATE = '2026-12-14'

/** Every staff address a browser can open, with ids the seed writes. */
const STAFF_GETS = [
  paths.staff.home(),
  paths.staff.today(),
  paths.staff.day(DATE),
  paths.staff.requests(),
  paths.staff.requestsPage(2),
  paths.staff.closures(),
  paths.staff.week(),
  paths.staff.weekOf(DATE),
  paths.staff.newBooking(DATE, '16:15'),
  paths.staff.bookRequest(1),
  paths.staff.cancelBooking(1),
  paths.staff.edit('bookings', 1),
  paths.staff.edit('requests', 1),
  paths.staff.remove('bookings', 1),
  paths.staff.remove('requests', 1),
  '/%73taff/day/',
]

test('criterion 7, R30: signed out, every staff address shows only the sign-in page and no patient data', async ({
  page,
  product,
}) => {
  for (const path of STAFF_GETS) {
    await page.goto(`${product.url}${path}`)
    await expectSignInOnly(page)
  }
  // An action sent without a session changes nothing and reads nothing.
  const res = await page.request.post(`${product.url}${paths.staff.confirmBooking(1)}`, {
    form: { csrf: 'x' },
    headers: { origin: product.url },
    maxRedirects: 0,
  })
  expect([303, 403]).toContain(res.status())
  const body = await res.text()
  for (const name of SEEDED_NAMES) expect(body).not.toContain(name)
})

test('R30: a wrong password and an unknown user get the same neutral message; the right one signs in', async ({
  page,
  product,
}) => {
  const alert = page.locator('main [role="alert"]')
  await signIn(page, product, 'not-the-password-1')
  await expect(alert).toContainText(WRONG)
  const forWrongPassword = await alert.innerText()
  await signIn(page, product, 'not-the-password-1')
  await page.locator('#s-user').fill('nobody')
  await page.locator('#s-pass').fill('not-the-password-1')
  await page.locator('main form button[type="submit"]').click()
  await expect(alert).toContainText(WRONG)
  expect(await alert.innerText()).toBe(forWrongPassword)
  await signIn(page, product)
  await expect(page).toHaveURL(/\/staff\/day\/$/)
})

test('R30: after signing out, and with a session the server no longer knows, staff pages land on sign-in', async ({
  page,
  context,
  product,
}) => {
  await signIn(page, product)
  await expect(page).toHaveURL(/\/staff\/day\/$/)
  // The companion of expectSignInOnly: signed in, the same page does show patient data.
  await expect(page.locator('main')).toContainText(SEEDED_NAMES[0])
  await page.locator('.staff-top form button[type="submit"]').click()
  await expectSignInOnly(page)
  await page.goto(`${product.url}${paths.staff.today()}`)
  await expectSignInOnly(page)

  await signIn(page, product)
  const cookies = await context.cookies()
  expect(cookies.length).toBeGreaterThan(0)
  await context.clearCookies()
  await context.addCookies(cookies.map((c) => ({ ...c, value: `${c.value}x` })))
  await page.goto(`${product.url}${paths.staff.today()}`)
  await expectSignInOnly(page)
  await expect(page.locator('main')).toContainText(ENDED)
})

test('criterion 7, R32: staff confirm a booking, and cancelling asks first, offers to free or keep the time, and a freed time can be booked again', async ({
  page,
  browser,
  product,
}) => {
  await signIn(page, product)
  const row = page.locator('li.row', { has: page.locator('form[action$="/bookings/1/confirm/"]') })
  await row.getByRole('button', { name: 'تأیید' }).click()
  await expect(page.locator('form[action$="/bookings/1/confirm/"]')).toHaveCount(0)
  const confirmed = page.locator('li.row', { has: page.locator('a[href$="/bookings/1/cancel/"]') })
  await expect(confirmed).toContainText('تأیید شده')

  // The booking's time, from its cancel question, to look for on the patient's page later.
  await confirmed.getByRole('link', { name: 'لغو' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'دوباره برای نوبت باز شود' })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: 'بسته بماند' })).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'نوبت بماند' })).toBeVisible()
  await expect(dialog).toContainText('پیامی برای بیمار فرستاده نمی‌شود.')
  await expect(dialog.locator('a[href^="tel:"]')).toHaveCount(1)
  // Asking first: closing the question leaves the booking as it was.
  await dialog.getByRole('link', { name: 'نوبت بماند' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(confirmed).toContainText('تأیید شده')

  const rowTime = (await confirmed.locator('.row__time').innerText()).trim()
  await confirmed.getByRole('link', { name: 'لغو' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'لغو نوبت' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  const cancelled = page.locator('li.row--cancelled', { hasText: rowTime })
  await expect(cancelled.first()).toBeVisible()

  // The freed time is free on the staff list again and a patient can take it.
  await expect(page.locator('li.row--free', { hasText: rowTime }).first()).toBeVisible()
  const freeValue = await page
    .locator('li.row--free', { hasText: rowTime })
    .first()
    .locator('input[name="from"]')
    .getAttribute('value')
  const patient = await browser.newContext()
  const p = await patient.newPage()
  await p.goto(bookingUrl(product.url, 'fa'))
  const slot = p.locator(`input[name="slot"][value$="T${freeValue ?? 'none'}"]`).first()
  await expect(slot).toBeAttached()
  await patient.close()
})

test('criterion 7, R32: cancelling with "keep it closed" leaves the time closed to patients', async ({
  page,
  product,
}) => {
  await signIn(page, product)
  const row = page.locator('li.row', { has: page.locator('a[href$="/bookings/3/cancel/"]') })
  const rowTime = (await row.locator('.row__time').innerText()).trim()
  await row.getByRole('link', { name: 'لغو' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('radio', { name: 'بسته بماند' }).check()
  await dialog.getByRole('button', { name: 'لغو نوبت' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.goto(`${product.url}${paths.staff.today()}`)
  const closed = page.locator('li.row--free', { hasText: rowTime })
  await expect(closed.first()).toContainText('بسته')
})

test('criterion 7, R32: staff mark a request called', async ({ page, product }) => {
  await signIn(page, product)
  await page.goto(`${product.url}${paths.staff.requests()}`)
  const called = page.locator('form[action$="/requests/1/called/"]')
  await expect(called).toHaveCount(1)
  await called.getByRole('button').click()
  await expect(page.locator('form[action$="/requests/1/called/"]')).toHaveCount(0)
  await expect(page.locator('[data-staff-main]')).toBeVisible()
})

test('criterion 7: staff close a time a patient has open on the booking page; the patient cannot book it', async ({
  page,
  browser,
  product,
}) => {
  const patient = await browser.newContext()
  const p = await patient.newPage()
  await p.goto(bookingUrl(product.url, 'fa'))
  const value = await chooseTime(p, 0)
  await fillBooking(p, PEOPLE.fa)
  const { date, time } = slotParts(value)

  await signIn(page, product)
  await page.goto(`${product.url}${paths.staff.day(date)}`)
  // Closing posts, then lands back on the same day; the check reads the page it lands on.
  await submitAndLand(page, freeRow(page, time).getByRole('button', { name: 'بستن این ساعت' }))
  await expect(page).toHaveURL(`${product.url}${paths.staff.day(date)}`)
  await expect(freeRow(page, time)).toHaveCount(0)

  await sendBooking(p)
  await expect(p.locator('[data-focus="taken"]')).toBeFocused()
  await expect(p).not.toHaveURL(/\/booking\/done\//)
  await p.goto(bookingUrl(product.url, 'fa'))
  await expect(p.locator(`input[name="slot"][value="${value}"]`)).toHaveCount(0)
  await patient.close()
})

test('criterion 7: staff enter a phone booking, and a patient then sees that time as taken', async ({
  page,
  browser,
  product,
}) => {
  const patient = await browser.newContext()
  const p = await patient.newPage()
  await p.goto(bookingUrl(product.url, 'fa'))
  const value = await chooseTime(p, 1)
  const { date, time } = slotParts(value)

  await signIn(page, product)
  await page.goto(`${product.url}${paths.staff.newBooking(date, time)}`)
  await page.locator('#n-name').fill(PEOPLE.other.name)
  await page.locator('#n-tel').fill(PEOPLE.other.tel)
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('main form button[type="submit"]').click()
  await expect(page).toHaveURL(new RegExp(`/staff/day/(${date}/)?$`))
  await page.goto(`${product.url}${paths.staff.day(date)}`)
  await expect(freeRow(page, time)).toHaveCount(0)
  const entered = page.locator('li.row', { has: page.locator('a[href="tel:+989120000022"]') })
  await expect(entered).toContainText(PEOPLE.other.name)
  await expect(entered).toContainText('ثبت در مطب')

  await p.reload()
  await expect(p.locator(`input[name="slot"][value="${value}"]`)).toHaveCount(0)
  await patient.close()
})
