// cr-7: the office's side and what patients see of it, against the run's own private server (the
// Cloudflare Worker on local D1 with E2E_TARGET=worker, the Node server otherwise), at a phone and
// a desktop width. Design flows F8 (and F4 to F6 where the office acts); requirements R20 to R37.
// Each test makes its own account and uses its own day and time, so the order does not matter.
import type { Browser, Locator, Page } from '@playwright/test'
import { ownClient } from './cr2-support.js'
import { diaryMark } from './cr11-support.js'
import { expect, test, WORKER_TARGET, type Account, type Clinic } from './cr7-support.js'
import { fillName } from './names.js'
import { openTimes, openVisitMenu, signOutFromMenu, visitRow } from './portal-page.js'

const SIZES = [
  { name: 'phone 360', viewport: { width: 360, height: 740 }, n: 0 },
  { name: 'desktop 1280', viewport: { width: 1280, height: 900 }, n: 1 },
]

const fa = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)))
const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))

// cr-8 (R50, openapi 1.8.1): on the Worker every role signs in on the portal's /sign-in/, and
// /staff/sign-in/ answers 308 there; an admin lands on the staff home. The Node server keeps the
// cr-7 page. The cr-7 tests below are otherwise unchanged.
const SIGN_IN = WORKER_TARGET
  ? {
      path: '/sign-in/',
      at: /^https?:\/\/[^/]+\/sign-in\/$/,
      user: 'شمارهٔ پرونده یا ایمیل',
      pass: 'رمز',
      wrong: 'نتوانستیم شما را وارد کنیم. شمارهٔ پرونده یا ایمیل، و رمز را دوباره بررسی کنید',
      locked: 'ورود برای مدتی بسته است',
      // Every cr-7 account is an admin (staff:sql), and an admin's home is the admin section (R50).
      home: /\/staff\/admin\/$/,
    }
  : {
      path: '/staff/sign-in/',
      at: /\/staff\/sign-in\/$/,
      user: 'نام کاربری',
      pass: 'گذرواژه',
      wrong: 'نام کاربری یا گذرواژه درست نیست',
      locked: 'ورود به این حساب ۱۵ دقیقه بسته است',
      home: /\/staff\/day\/$/,
    }

async function fillSignIn(page: Page, user: string, password: string) {
  await page.getByLabel(SIGN_IN.user, { exact: true }).fill(user)
  await page.getByLabel(SIGN_IN.pass, { exact: true }).fill(password)
}

async function signIn(page: Page, account: Account) {
  await ownClient(page)
  await page.goto(SIGN_IN.path)
  await fillSignIn(page, account.user, account.password)
  await page.getByRole('button', { name: 'ورود', exact: true }).click()
  await expect(page).toHaveURL(SIGN_IN.home)
}

let accounts = 0
/** A new account for this test, signed in on `page`. */
async function staff(page: Page, clinic: Clinic): Promise<Account> {
  accounts += 1
  const account = clinic.addStaff(`e2e-${String(process.pid)}-${String(accounts)}`)
  await signIn(page, account)
  return account
}

/** A patient's own browser: separate cookies, its own client address. */
async function patient(
  browser: Browser,
  clinic: Clinic,
  viewport: { width: number; height: number },
) {
  const context = await browser.newContext({ baseURL: clinic.base, viewport, locale: 'fa' })
  const page = await context.newPage()
  await ownClient(page)
  return page
}

const slotOf = (page: Page, date: string, time: string) =>
  page.locator('label', { has: page.locator(`input[name="slot"][value="${date}T${time}"]`) })

/** Whether the public booking page offers a free time (in any of its weeks). */
async function offered(page: Page, date: string, time: string): Promise<boolean> {
  await page.goto('/booking/')
  const input = page.locator(`input[name="slot"][value="${date}T${time}"]`)
  return (await input.count()) === 1 && (await input.isEnabled())
}

/** Books a time as a patient, through the page; returns the eight-digit reference. */
async function book(
  page: Page,
  opts: { date: string; time: string; name: string; phone: string; prefix?: string },
): Promise<string> {
  await page.goto(`${opts.prefix ?? ''}/booking/`)
  const slot = slotOf(page, opts.date, opts.time)
  await expect(slot).toBeAttached()
  while (!(await slot.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await slot.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  const form = page.locator('[data-form-region="booking"]')
  await fillName(form, opts.name)
  await form.locator('input[name="tel"]').fill(opts.phone)
  await form.locator('input[name="child"][value="no"]').check()
  await form.locator('input[name="reason"][value="orbit"]').check()
  await form.locator('input[name="consent"]').check()
  await form.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/booking\/done\//)
  const found = /(?<!\d)(\d{4})(\d{4})(?!\d)/.exec(latin(await page.locator('main').innerText()))
  expect(found, 'an eight-digit reference on the confirmation').not.toBeNull()
  return `${found?.[1] ?? ''}${found?.[2] ?? ''}`
}

/**
 * Presses a one-button action or a dialog's answer and waits until the page it leads to has loaded.
 * With script the button is sent with `fetch` and the page then navigates, so moving on at once
 * would cut the request off.
 */
async function act(page: Page, button: Locator) {
  // The answer is shown in place or the page moves on (bug cr-8-sit5-accessibility-3): wait for
  // the POST's answer and every request it leads to.
  const answered = page.waitForResponse((r) => r.request().method() === 'POST')
  await button.click()
  await answered
  await page.waitForLoadState('networkidle')
}

/** A row of the staff day list that holds `text`. */
const row = visitRow

/** The page to correct a booking, from the row's menu. */
const openEdit = async (page: Page, name: string) =>
  (await openVisitMenu(row(page, name))).getByRole('link', { name: 'اصلاح' }).click()

async function checkBooking(page: Page, reference: string, phone: string) {
  await page.goto('/check/')
  await page.getByLabel('کد پیگیری').fill(reference)
  await page.getByLabel('شماره', { exact: true }).fill(phone)
  await page.getByRole('button', { name: 'دیدن نوبت' }).click()
}

/** The office's phone booking from a free row of the day list. */
async function bookByPhone(page: Page, date: string, time: string, name: string, phone: string) {
  await page.goto(`/staff/day/${date}/`)
  await openTimes(page)
  await row(page, fa(time)).getByRole('link', { name: 'ثبت نوبت تلفنی' }).click()
  await fillName(page, name)
  await page.locator('#n-tel').fill(phone)
  await page.locator('#n-reason').selectOption({ index: 1 })
  await page.getByRole('group', { name: 'این نوبت برای کودک است؟' }).getByLabel('خیر').check()
  await page.getByRole('button', { name: 'ثبت نوبت' }).click()
  await expect(row(page, name)).toBeVisible()
}

// The private server is shared with the other specs of this worker (cr7-support.ts): each test
// takes its visits, requests and closures away again, also when it fails.
let dropDiary: (() => void) | undefined
test.beforeEach(({ clinic }) => {
  dropDiary = WORKER_TARGET ? diaryMark(clinic) : undefined
})
test.afterEach(() => {
  dropDiary?.()
})

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: size.viewport })
    // Phone and desktop use different times of a day, and different phone numbers.
    const at = size.n === 0 ? '16:00' : '18:00'
    const later = size.n === 0 ? '16:30' : '18:30'
    const phone = (k: number) => `0912000${String(size.n)}${String(k).padStart(3, '0')}`

    test('R30 criterion 7: staff pages are closed without a session; sign in, sign out', async ({
      page,
      clinic,
    }) => {
      for (const path of ['/staff/day/', '/staff/requests/', '/staff/week/', '/staff/closures/']) {
        const res = await page.goto(path)
        await expect(page).toHaveURL(SIGN_IN.at)
        expect(res?.headers()['x-robots-tag']).toBe('noindex')
        expect(res?.headers()['cache-control']).toBe('no-store')
      }
      const account = clinic.addStaff(`e2e-${String(process.pid)}-in-${String(size.n)}`)
      await ownClient(page)
      await fillSignIn(page, account.user, 'not the password at all')
      await page.getByRole('button', { name: 'ورود', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText(SIGN_IN.wrong)
      await fillSignIn(page, account.user, account.password)
      await page.getByRole('button', { name: 'ورود', exact: true }).click()
      await expect(page).toHaveURL(SIGN_IN.home)
      await expect(page.getByRole('navigation', { name: 'بخش‌های صفحهٔ کارکنان' })).toBeVisible()
      await signOutFromMenu(page, 'خروج')
      await expect(page).toHaveURL(SIGN_IN.at)
      await page.goto('/staff/day/')
      await expect(page).toHaveURL(SIGN_IN.at)
    })

    test('R30: after five wrong tries the right password is refused too', async ({
      page,
      clinic,
    }) => {
      const account = clinic.addStaff(`e2e-${String(process.pid)}-lock-${String(size.n)}`)
      await ownClient(page)
      await page.goto(SIGN_IN.path)
      const attempt = async (password: string) => {
        await fillSignIn(page, account.user, password)
        const answered = page.waitForResponse((r) => r.request().method() === 'POST')
        // The next try must be typed into the answered page, not the one being replaced.
        await act(page, page.getByRole('button', { name: 'ورود', exact: true }))
        return (await answered).status()
      }
      for (let i = 1; i <= 5; i++)
        expect(await attempt(`wrong number ${String(i)}`), `try ${String(i)}`).toBe(401)
      expect(await attempt(account.password)).toBe(429)
      await expect(page.getByRole('alert')).toContainText(SIGN_IN.locked)
    })

    test('R20 R27 R31 R32 R36: a patient books, the office sees it as new, confirms it and finds it', async ({
      page,
      browser,
      clinic,
    }) => {
      const date = '2026-12-14'
      const name = `بیمار آزمون ${size.n === 0 ? 'الف' : 'ب'}`
      const visitor = await patient(browser, clinic, size.viewport)
      const reference = await book(visitor, { date, time: at, name, phone: phone(1) })
      expect(await offered(visitor, date, at), 'a booked time is no longer offered').toBe(false)

      await staff(page, clinic)
      await page.goto(`/staff/day/${date}/`)
      await expect(row(page, name)).toContainText(fa(at))
      await expect(row(page, name)).toContainText('تأیید نشده')
      await openVisitMenu(row(page, name))
      await act(page, row(page, name).getByRole('button', { name: 'تأیید', exact: true }))
      // A confirmed visit has no mark (DS-115: marks only while someone must act).
      await expect(row(page, name)).not.toContainText('تأیید نشده')

      await page.goto('/staff/find/')
      await page.locator('#f-q').fill(reference)
      await page.getByRole('main').getByRole('button', { name: 'جست‌وجو', exact: true }).click()
      await expect(page).toHaveURL(/\/staff\/find\/$/)
      await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible()
      await visitor.context().close()
    })

    test('R27 R32: the office cancels and opens the time again; the patient sees it cancelled', async ({
      page,
      browser,
      clinic,
    }) => {
      const date = '2026-12-16'
      const name = `لغو آزمون ${size.n === 0 ? 'الف' : 'ب'}`
      const visitor = await patient(browser, clinic, size.viewport)
      const reference = await book(visitor, { date, time: at, name, phone: phone(2) })

      await staff(page, clinic)
      await page.goto(`/staff/day/${date}/`)
      await (await openVisitMenu(row(page, name))).getByRole('link', { name: 'لغو' }).click()
      const question = page.getByRole('alertdialog', { name: `لغو نوبت ${name}` })
      await expect(question).toContainText('پیامی برای بیمار فرستاده نمی‌شود.')
      await question.getByLabel('دوباره برای نوبت باز شود').check()
      await act(page, question.getByRole('button', { name: 'لغو نوبت' }))
      await expect(row(page, name)).toContainText('لغو شده')

      await checkBooking(visitor, reference, phone(2))
      await expect(visitor.locator('main')).toContainText('وضعیت: لغو شده')
      expect(await offered(visitor, date, at), 'the time is open again').toBe(true)
      await visitor.context().close()
    })

    test('R34 criterion 6: a phone booking takes the time from the web diary', async ({
      page,
      browser,
      clinic,
    }) => {
      const date = '2026-12-19'
      const visitor = await patient(browser, clinic, size.viewport)
      expect(await offered(visitor, date, at)).toBe(true)
      await staff(page, clinic)
      await bookByPhone(page, date, at, `تلفنی آزمون ${size.n === 0 ? 'الف' : 'ب'}`, phone(3))
      await expect(row(page, `تلفنی آزمون ${size.n === 0 ? 'الف' : 'ب'}`)).toContainText(
        'ثبت در مطب',
      )
      expect(await offered(visitor, date, at)).toBe(false)
      await visitor.context().close()
    })

    test('R33 criterion 7: closing a time hides it, reopening offers it; a held booking is listed, not cancelled', async ({
      page,
      browser,
      clinic,
    }) => {
      const date = '2026-12-21'
      const visitor = await patient(browser, clinic, size.viewport)
      await staff(page, clinic)
      await page.goto(`/staff/day/${date}/`)
      await openTimes(page)
      await act(page, row(page, fa(at)).getByRole('button', { name: 'بستن این ساعت' }))
      await expect(row(page, fa(at))).toContainText('بسته')
      expect(await offered(visitor, date, at)).toBe(false)
      await page.goto(`/staff/day/${date}/`)
      // Reopening leads to that day in the working days (openapi.yaml /staff/closures/{id}/reopen/).
      await act(page, row(page, fa(at)).getByRole('button', { name: 'باز کردن این ساعت' }))
      await expect(page).toHaveURL(new RegExp(`/staff/closures/${date}/office/$`))
      await page.goto(`/staff/day/${date}/`)
      await openTimes(page)
      await expect(row(page, fa(at))).toContainText('خالی')
      expect(await offered(visitor, date, at)).toBe(true)

      const name = `نگه‌داشته ${size.n === 0 ? 'الف' : 'ب'}`
      await bookByPhone(page, date, later, name, phone(4))
      // The form of the working days (cr-11): some hours of the day. The visit inside is listed and
      // nothing closes until the office says whether it takes place; it stays on the day list.
      await page.goto(`/staff/closures/${date}/office/close/`)
      const main = page.getByRole('main')
      await expect(main.getByRole('listitem').filter({ hasText: name })).toBeVisible()
      await page.getByRole('radio', { name: 'چند ساعت' }).check()
      await page.getByLabel('از ساعت').selectOption(later)
      await page.getByLabel('تا ساعت').selectOption(size.n === 0 ? '17:00' : '19:00')
      await page.getByRole('radio', { name: 'بله، فقط نوبت تازه گرفته نشود' }).check()
      await main.getByRole('button', { name: 'بستن این روز', exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/staff/closures/${date}/office/$`))
      expect(await offered(visitor, date, size.n === 0 ? '16:45' : '18:45')).toBe(false)
      await page.goto(`/staff/day/${date}/`)
      await expect(row(page, name)).toContainText(fa(later))
      await expect(row(page, name)).not.toContainText('لغو شده')
      await expect(row(page, fa(size.n === 0 ? '16:45' : '18:45'))).toContainText('بسته')
      await openVisitMenu(row(page, name))
      await expect(row(page, name).getByRole('link', { name: 'لغو' })).toBeVisible()

      // Opened again from the list of closed hours, so the day is left open.
      await page.goto(`/staff/closures/${date}/office/`)
      const closedRow = page.getByRole('listitem').filter({ hasText: `${fa(later)} تا` })
      await act(page, closedRow.getByRole('button', { name: /^باز کردن/ }))
      await expect(closedRow).toHaveCount(0)
      expect(await offered(visitor, date, size.n === 0 ? '16:45' : '18:45')).toBe(true)
      await visitor.context().close()
    })

    test('R23 R31 R34: a request reaches the office, is marked called and becomes a booking', async ({
      page,
      browser,
      clinic,
    }) => {
      const name = `درخواست آزمون ${size.n === 0 ? 'الف' : 'ب'}`
      const visitor = await patient(browser, clinic, size.viewport)
      await visitor.goto('/request/')
      const form = visitor.getByRole('form', { name: 'درخواست تماس' })
      await fillName(form, name)
      await form.locator('input[name="tel"]').fill(phone(5))
      await form.locator('input[name="reason"][value="orbit"]').check()
      await form.locator('input[name="consent"]').check()
      await form.getByRole('button', { name: /درخواست/ }).click()
      await expect(visitor.getByRole('heading', { name: 'درخواست تماس شما ثبت شد' })).toBeVisible()
      await visitor.context().close()

      await staff(page, clinic)
      await page.goto('/staff/requests/')
      const item = page.getByRole('listitem').filter({ hasText: name })
      await expect(item).toContainText('تازه')
      await act(page, item.getByRole('button', { name: 'تماس گرفته شد' }))
      await expect(item).toContainText('تماس گرفته شد')
      await expect(item.getByRole('button', { name: 'تماس گرفته شد' })).toHaveCount(0)
      await item.getByRole('link', { name: 'تبدیل به نوبت' }).click()
      await expect(page.locator('input[name="first"]')).toHaveValue('درخواست')
      await expect(page.locator('input[name="last"]')).toHaveValue(name.slice('درخواست '.length))
      // A time of its own: the test of R20 books this day at `at`.
      const own = size.n === 0 ? '16:30' : '18:30'
      const slot = `2026-12-14T${own}`
      const time = page.locator(`input[name="slot"][value="${slot}"]`)
      await page.locator('details').filter({ has: time }).locator('summary').click()
      await time.check({ force: true })
      await page.getByRole('group', { name: 'این نوبت برای کودک است؟' }).getByLabel('خیر').check()
      await page.getByRole('button', { name: 'ثبت نوبت' }).click()
      await expect(page).toHaveURL(/\/staff\/day\/2026-12-14\/$/)
      await page.goto('/staff/day/2026-12-14/')
      await expect(row(page, name)).toContainText(fa(own))
    })

    test('R32a R37: the office corrects a name, then deletes the patient; the check page no longer finds it', async ({
      page,
      browser,
      clinic,
    }) => {
      const date = '2026-12-26'
      const name = `نام نادرست ${size.n === 0 ? 'الف' : 'ب'}`
      const corrected = `نام درست ${size.n === 0 ? 'الف' : 'ب'}`
      const visitor = await patient(browser, clinic, size.viewport)
      const reference = await book(visitor, { date, time: at, name, phone: phone(6) })

      await staff(page, clinic)
      await page.goto(`/staff/day/${date}/`)
      await openEdit(page, name)
      await fillName(page, corrected)
      await page.getByRole('button', { name: 'ثبت اصلاح' }).click()
      await expect(page.getByRole('status')).toContainText('اصلاح ثبت شد.')
      await expect(row(page, corrected)).toBeVisible()
      await expect(row(page, name)).toHaveCount(0)

      await openEdit(page, corrected)
      await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
      await act(page, page.getByRole('button', { name: 'پاک شود' }))
      await page.goto(`/staff/day/${date}/`)
      await expect(row(page, corrected)).toHaveCount(0)

      await checkBooking(visitor, reference, phone(6))
      await expect(visitor.getByRole('alert')).toContainText('پیدا نشد')
      await visitor.context().close()
    })

    test('R37 DS W13 (bug cr-7-sit1-regression-1): after deleting a patient the office is told it was done', async ({
      page,
      clinic,
    }) => {
      const date = '2026-12-30'
      const name = `پاک‌شدنی ${size.n === 0 ? 'الف' : 'ب'}`
      await staff(page, clinic)
      await bookByPhone(page, date, at, name, phone(10))
      await openEdit(page, name)
      await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
      await act(page, page.getByRole('button', { name: 'پاک شود' }))
      await expect(row(page, name)).toHaveCount(0)
      await expect(page.getByRole('status')).toContainText('نوبت و مشخصات بیمار پاک شد.')
    })

    test('R37 DS W13 (bug cr-7-sit1-regression-1): after deleting a request the office is told it was done', async ({
      page,
      browser,
      clinic,
    }) => {
      const name = `درخواست پاک‌شدنی ${size.n === 0 ? 'الف' : 'ب'}`
      const visitor = await patient(browser, clinic, size.viewport)
      await visitor.goto('/request/')
      const form = visitor.getByRole('form', { name: 'درخواست تماس' })
      await fillName(form, name)
      await form.locator('input[name="tel"]').fill(phone(11))
      await form.locator('input[name="reason"][value="orbit"]').check()
      await form.locator('input[name="consent"]').check()
      await form.getByRole('button', { name: /درخواست/ }).click()
      await expect(visitor.getByRole('heading', { name: 'درخواست تماس شما ثبت شد' })).toBeVisible()
      await visitor.context().close()

      await staff(page, clinic)
      await page.goto('/staff/requests/')
      const item = page.getByRole('listitem').filter({ hasText: name })
      await item.locator('summary').click()
      await item.getByRole('link', { name: 'اصلاح' }).click()
      await page.getByRole('link', { name: 'پاک‌کردن این درخواست و مشخصات بیمار' }).click()
      await act(page, page.getByRole('button', { name: 'پاک شود' }))
      await expect(page).toHaveURL(/\/staff\/requests\/$/)
      await expect(item).toHaveCount(0)
      await expect(page.getByRole('status')).toContainText('درخواست و مشخصات بیمار پاک شد.')
    })

    test('F8 states (bug cr-7-sit1-regression-1): a delete that gets no answer says it was not saved', async ({
      page,
      clinic,
    }) => {
      const date = '2027-01-16'
      const name = `بی‌پاسخ ${size.n === 0 ? 'الف' : 'ب'}`
      await staff(page, clinic)
      await bookByPhone(page, date, at, name, phone(12))
      await openEdit(page, name)
      await page.getByRole('link', { name: 'پاک‌کردن این نوبت و مشخصات بیمار' }).click()
      // The delete never reaches the server: the request is held and not answered.
      let held = false
      await page.route('**/staff/bookings/*/delete/', (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        held = true
      })
      await page.getByRole('button', { name: 'پاک شود' }).click()
      await expect.poll(() => held).toBe(true)
      // The page gives up after 15 s, so the wait for its notice is longer than the usual one.
      await expect(page.getByRole('alert')).toContainText('ثبت نشد.', { timeout: 30_000 })
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.goto(`/staff/day/${date}/`)
      await expect(row(page, name), 'nothing was deleted').toBeVisible()
    })

    test('BA-13 BA-18 R35: bookings made in Arabic and Tajik show their language to staff and in the week counts', async ({
      page,
      browser,
      clinic,
    }) => {
      // A week for each width.
      const date = size.n === 0 ? '2027-01-02' : '2027-01-09'
      for (const [prefix, time, k] of [
        ['/ar', '17:00', 7],
        ['/tg', '17:30', 8],
      ] as const) {
        const visitor = await patient(browser, clinic, size.viewport)
        await book(visitor, {
          date,
          time,
          name: `Zabon ${prefix.slice(1)}`,
          phone: phone(k),
          prefix,
        })
        await visitor.context().close()
      }
      await staff(page, clinic)
      await page.goto(`/staff/day/${date}/`)
      await expect(row(page, 'Zabon ar')).toContainText('عربی')
      await expect(row(page, 'Zabon ar')).toContainText(fa('17:00'))
      await expect(row(page, 'Zabon tg')).toContainText('تاجیکی')
      // Counts are by the week a booking was made in (openapi.yaml /staff/week/): the fixed clock's.
      await page.goto('/staff/week/')
      await expect(page.locator('main')).toContainText(/عربی [۱-۹][۰-۹]*، تاجیکی [۱-۹]/)
    })

    test('F8 states: a day with no bookings lists every time as free; offline disables the actions', async ({
      page,
      context,
      clinic,
    }) => {
      await staff(page, clinic)
      await page.goto(`/staff/day/2027-01-23/`)
      await expect(page.getByRole('main')).toContainText(fa('14 زمان خالی'))
      await openTimes(page)
      // 16:00 to 19:30 in 15-minute times (R20a).
      await expect(row(page, 'خالی')).toHaveCount(14)
      await context.setOffline(true)
      await expect(page.getByRole('status')).toContainText('به اینترنت وصل نیستید.')
      const close = page.getByRole('button', { name: 'بستن این ساعت' }).first()
      await expect(close).toBeDisabled()
      await context.setOffline(false)
      await expect(close).toBeEnabled()
    })

    test('R32 without script: sign in and cancel through the question page', async ({
      browser,
      clinic,
    }) => {
      const context = await browser.newContext({
        baseURL: clinic.base,
        viewport: size.viewport,
        javaScriptEnabled: false,
      })
      const page = await context.newPage()
      await staff(page, clinic)
      const name = `بی‌اسکریپت ${size.n === 0 ? 'الف' : 'ب'}`
      await bookByPhone(page, '2026-12-28', at, name, phone(9))
      await (await openVisitMenu(row(page, name))).getByRole('link', { name: 'لغو' }).click()
      await expect(page).toHaveURL(/\/staff\/bookings\/\d+\/cancel\/$/)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(`لغو نوبت ${name}`)
      await page.getByLabel('بسته بماند').check()
      await page.getByRole('button', { name: 'لغو نوبت' }).click()
      await expect(row(page, name)).toContainText('لغو شده')
      await context.close()
    })
  })
}
