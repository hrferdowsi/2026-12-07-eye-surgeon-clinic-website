// W9: the staff views in a browser, from the gallery: the page checks on every view and state,
// D10's questions as pages without script and as a native dialog with it, R32's not-saved and
// offline states, R36's printed day. The staff routes are not on the static server, so the
// tests answer them with page.route: the question pages from the gallery, actions as told.
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { staffStates } from '../dist/fixtures/staff.js'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'

const STATES = staffStates(testConfig('sample')).map((s) => s.id)
/** The times in one office day, from the configured hours (standards 13a). */
const TIMES_A_DAY = (() => {
  const { hours, booking } = testConfig('sample')
  const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
  return (min(hours.closes) - min(hours.opens)) / booking.slot_minutes
})()
const base = () => baseUrl('sample')
const gallery = (id: string) => `${base()}/_gallery/${id}/`

for (const id of STATES)
  test(`criterion 9: the page checks pass on staff state ${id}`, async ({ browser }) => {
    expect(await checkPage(browser, gallery(id))).toEqual([])
  })

/** GET of a question page answers with the gallery's question (cancel or delete). */
async function questions(page: Page): Promise<void> {
  for (const [pattern, id] of [
    ['**/staff/bookings/*/cancel/', 'staff-cancel'],
    ['**/staff/*/*/delete/', 'staff-delete-booking'],
  ] as const)
    await page.route(pattern, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const res = await route.fetch({ url: gallery(id) })
      await route.fulfill({ response: res })
    })
}

const freshRow = (page: Page) => page.locator('li.row', { hasText: 'چشم چپ' })

test('R32, D10: without script the cancel question is an ordinary page with both choices', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await questions(page)
  await page.goto(gallery('staff-day'))
  await freshRow(page).getByRole('link', { name: 'لغو' }).click()
  await expect(page).toHaveURL(/\/staff\/bookings\/\d+\/cancel\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('لغو نوبت مریم نمونه')
  await expect(page.getByRole('button', { name: 'لغو نوبت' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'نوبت بماند' })).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  await context.close()
})

test('R32, D10: with script the cancel question opens as a dialog that keeps focus, closes on Escape and returns focus', async ({
  page,
}) => {
  await questions(page)
  await page.goto(gallery('staff-day'))
  const opener = freshRow(page).getByRole('link', { name: 'لغو' })
  await opener.click()
  const dialog = page.getByRole('alertdialog', { name: 'لغو نوبت مریم نمونه' })
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(gallery('staff-day'))
  expect(await page.evaluate(() => document.querySelector('dialog')?.matches(':modal'))).toBe(true)
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => {
      const a = document.activeElement
      return a === null || a === document.body || a.closest('dialog') !== null
    })
    expect(inside, `Tab ${String(i + 1)}`).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()

  await opener.click()
  await page.getByRole('link', { name: 'نوبت بماند' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('R37, D10: the delete question opens on the safe choice and sends the delete with its csrf', async ({
  page,
}) => {
  await questions(page)
  let sent = ''
  await page.route('**/staff/bookings/*/delete/', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent = route.request().postData() ?? ''
    await route.fulfill({ status: 303, headers: { location: '/_gallery/staff-day-empty/' } })
  })
  await page.goto(gallery('staff-edit-booking'))
  await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
  await expect(page.getByRole('alertdialog', { name: 'مشخصات مریم نمونه پاک شود؟' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'بماند' })).toBeFocused()
  await page.getByRole('button', { name: 'پاک شود' }).click()
  await expect(page).toHaveURL(gallery('staff-day-empty'))
  expect(sent).toBe('csrf=fixture-csrf-0000000001')
})

test('B15 1, W13 (bug cr-7-sit1-regression-1): with script the delete lands in one navigation, so the page seen is the GET that takes the one-shot notice', async ({
  page,
}) => {
  await questions(page)
  await page.route('**/staff/bookings/*/delete/', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    await route.fulfill({ status: 303, headers: { location: '/_gallery/staff-day-deleted/' } })
  })
  // The server clears the notice on the first GET of the next page, so that GET must be the
  // page the office sees: exactly one request for it, and it is the document.
  const gets: string[] = []
  page.on('request', (r) => {
    if (r.url() === gallery('staff-day-deleted')) gets.push(r.resourceType())
  })
  await page.goto(gallery('staff-edit-booking'))
  await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
  await page.getByRole('button', { name: 'پاک شود' }).click()
  await expect(page).toHaveURL(gallery('staff-day-deleted'))
  await expect(page.getByRole('status')).toContainText('نوبت و مشخصات بیمار پاک شد.')
  await page.waitForLoadState('load')
  expect(gets).toEqual(['document'])
})

test('R32: a question left unanswered for 15 s stops the navigation, closes and shows the not-saved notice on the same page', async ({
  page,
}) => {
  // Real time: Playwright waits for the pending navigation, which only the script's 15 s stop
  // ends, so the click returns once the stop has happened.
  await questions(page)
  await page.route('**/staff/bookings/*/delete/', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    // never answered
  })
  await page.goto(gallery('staff-edit-booking'))
  const started = Date.now()
  await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
  // Kept so the form can be looked at after the dialog has let it go.
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.evaluate(() => {
    Reflect.set(window, 'sentForm', document.querySelector('dialog form'))
  })
  await page.getByRole('button', { name: 'پاک شود' }).click({ timeout: 30_000 })
  await expect(page.getByRole('alert')).toContainText('ثبت نشد. دوباره تلاش کنید.')
  expect(Date.now() - started).toBeGreaterThanOrEqual(14_000)
  await expect(page.locator('dialog')).toHaveCount(0)
  // (suggestion on #60) After the stop the form is no longer busy, as after a row action.
  expect(
    await page.evaluate(() => {
      const f = Reflect.get(window, 'sentForm') as HTMLFormElement | null
      return f === null ? 'none' : (f.dataset.busy ?? 'clear')
    }),
  ).toBe('clear')
  await expect(page).toHaveURL(gallery('staff-edit-booking'))
})

test('R32: an action with no answer in 15 s shows the not-saved notice and leaves the row as it was', async ({
  page,
}) => {
  await page.clock.install()
  await page.route('**/staff/bookings/*/confirm/', () => {
    // never answered
  })
  await page.goto(gallery('staff-day'))
  const row = freshRow(page)
  const button = row.getByRole('button', { name: 'تأیید' })
  await button.click()
  await expect(row.getByRole('button', { name: 'در حال ثبت…' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await page.clock.runFor(15_000)
  const notice = page.getByRole('alert')
  await expect(notice).toContainText('ثبت نشد. دوباره تلاش کنید.')
  await expect(notice).toBeFocused()
  await expect(button).toBeVisible()
  await expect(button).not.toHaveAttribute('aria-disabled', 'true')
  await expect(row.locator('.tag--new')).toHaveText('تأیید نشده')
  await expect(page).toHaveURL(gallery('staff-day'))
})

test('R32: an action answered with the error page shows the not-saved notice; a redirect is followed', async ({
  page,
}) => {
  await page.route('**/staff/requests/*/called/', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'text/html',
      body: '<!doctype html><title>x</title>',
    }),
  )
  await page.goto(gallery('staff-requests'))
  await page.getByRole('button', { name: 'تماس گرفته شد' }).first().click()
  await expect(page.getByRole('alert')).toContainText('ثبت نشد.')
  await expect(page.locator('.tag--new').first()).toHaveText('تازه')

  await page.unroute('**/staff/requests/*/called/')
  await page.route('**/staff/requests/*/called/', (route) =>
    route.fulfill({ status: 303, headers: { location: '/_gallery/staff-requests-empty/' } }),
  )
  await page.getByRole('button', { name: 'تماس گرفته شد' }).first().click()
  await expect(page).toHaveURL(gallery('staff-requests-empty'))
})

test('R32: offline, a notice says the list may be old and the actions are disabled until the connection returns', async ({
  page,
  context,
}) => {
  await page.goto(gallery('staff-day'))
  await context.setOffline(true)
  await expect(page.getByRole('status')).toContainText('به اینترنت وصل نیستید.')
  const confirm = freshRow(page).getByRole('button', { name: 'تأیید' })
  await expect(confirm).toHaveAttribute('aria-disabled', 'true')
  await context.setOffline(false)
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(confirm).not.toHaveAttribute('aria-disabled', 'true')
})

test('R36: a full day, a booking at every configured time, with 80-character notes prints on one A4 page without header, tabs or buttons', async ({
  page,
}) => {
  await page.goto(gallery('staff-day-full'))
  await expect(page.locator('li.row')).toHaveCount(TIMES_A_DAY)
  await page.emulateMedia({ media: 'print' })
  for (const sel of ['.staff-top', '.tabs', '.find', '.row__act', '.daybar__nav'])
    await expect(page.locator(sel).first(), sel).toBeHidden()
  const pdf = await page.pdf({ format: 'A4' })
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []
  expect(pages).toHaveLength(1)
})

test('R36: the companion: the same day with long notes runs past one page, so the count can fail', async ({
  page,
}) => {
  await page.goto(gallery('staff-day-full'))
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('.row__note bdi'))
      n.textContent = 'یادداشت '.repeat(300)
  })
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ format: 'A4' })
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length).toBeGreaterThan(1)
})

test('the print button appears with script only', async ({ page, browser }) => {
  await page.goto(gallery('staff-day'))
  await expect(page.getByRole('button', { name: 'چاپ' })).toBeVisible()
  const context = await browser.newContext({ javaScriptEnabled: false })
  const still = await context.newPage()
  await still.goto(gallery('staff-day'))
  await expect(still.getByRole('button', { name: 'چاپ' })).toBeHidden()
  await context.close()
})
