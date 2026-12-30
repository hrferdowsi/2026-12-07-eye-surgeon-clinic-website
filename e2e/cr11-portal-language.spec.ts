// cr-11-T156: changing the portal's language (BA-162; R107, DS-193), on the seeded portal Worker.
// Every page type of the four roles goes to the other language and back, with script on and off, at
// 320 (touch) and 1280 px; then what was refused, searched, typed or shown once; the acting admin; a
// session that has ended; and what must not change. Each test makes its own records and logins; the
// seeded logins are only signed in to.
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  csrfIn,
  handBackSearches,
  loginIdOf,
  newPatient,
  newStaff,
  newStaffOtp,
  officeBooking,
  otpIn,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { fixtureMobile } from './cr11-support.js'
import { openMenu, profileMenu } from './portal-page.js'

type Lang = 'fa' | 'en'
const other = (lang: Lang): Lang => (lang === 'fa' ? 'en' : 'fa')
const pre = (lang: Lang) => (lang === 'fa' ? '' : '/en')
/** The other language's own name, as the control shows it on a page in `lang`. */
const NAME: Record<Lang, string> = { fa: 'English', en: 'فارسی' }
const ENDED: Record<Lang, RegExp> = {
  fa: /پس از مدتی بی‌کاری از حساب خارج شدید/,
  en: /you were signed out after a while without activity/,
}
const WIDTHS = [320, 1280] as const

async function open(browser: Browser, script: boolean, width: number) {
  const context = await browser.newContext({
    ...visitor(),
    locale: 'fa',
    javaScriptEnabled: script,
    viewport: { width, height: 800 },
    hasTouch: width < 600,
  })
  return { context, page: await context.newPage() }
}

const control = (page: Page, from: Lang) =>
  page.getByRole('banner').getByRole('link', { name: NAME[from], exact: true })

/** Presses the control, by touch on the phone, and waits for the other language's page. */
async function change(page: Page, from: Lang, touch: boolean) {
  const summary = profileMenu(page)
  if ((await summary.count()) > 0) await (touch ? summary.tap() : summary.click())
  const link = control(page, from)
  await (touch ? link.tap() : link.click())
  await expect(page.locator('html')).toHaveAttribute('lang', other(from))
  await expect(page.locator('html')).toHaveAttribute('dir', other(from) === 'fa' ? 'rtl' : 'ltr')
}

const path = (page: Page) => new URL(page.url()).pathname

/** Addresses of the page's own links and forms that would leave its language. */
const astray = (page: Page, lang: Lang) =>
  page.evaluate((l) => {
    const own = [
      ...[...document.querySelectorAll('a[href^="/"]:not([hreflang])')].map((a) =>
        a.getAttribute('href'),
      ),
      ...[...document.querySelectorAll('form[action^="/"]')].map((f) => f.getAttribute('action')),
    ].filter(
      (h): h is string => h !== null && h !== '/session/keep/' && !/\.[a-z0-9]+(\?|#|$)/.test(h),
    )
    return own.filter((h) => (l === 'en' ? !/^\/en(\/|$|#)/.test(h) : /^\/en(\/|$)/.test(h)))
  }, lang)

/** The page at `at` (its Persian address) goes to `from`'s other language and stays signed in. */
async function roundTrip(page: Page, at: string, from: Lang, touch: boolean) {
  const answer = await page.goto(`${pre(from)}${at}`)
  expect(answer?.status(), `${pre(from)}${at}`).toBe(200)
  await change(page, from, touch)
  const to = other(from)
  expect(path(page), `from ${pre(from)}${at}`).toBe(`${pre(to)}${at}`)
  await expect(profileMenu(page), `signed in on ${pre(to)}${at}`).toHaveCount(1)
  expect(await astray(page, to), `${pre(to)}${at}`).toEqual([])
  expect(await sideways(page), `${pre(to)}${at}`).toBe(0)
}

/** A patient with a record, a coming visit and a conversation, for the pages that need them. */
async function fixtures() {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const booking = await officeBooking()
  await desk.close()
  return { p, booking }
}

for (const script of [true, false]) {
  for (const width of WIDTHS) {
    const label = `script ${script ? 'on' : 'off'}, ${String(width)} px`
    const touch = width < 600

    test(`BA-162 (patient, ${label}): every page type changes language both ways`, async ({
      browser,
    }) => {
      test.setTimeout(240_000)
      const { p } = await fixtures()
      await p.actor.close()
      const { context, page } = await open(browser, script, width)
      await uiSignIn(page, p.number, p.password)
      await expect(page).toHaveURL(/\/portal\/$/)
      for (const at of [
        '/portal/',
        '/portal/visits/',
        '/portal/record/',
        '/portal/details/',
        '/portal/people/new/',
        '/portal/book/',
        '/portal/profile/',
        '/password/',
      ])
        for (const from of ['fa', 'en'] as const) await roundTrip(page, at, from, touch)
      await context.close()
    })

    test(`BA-162 (assistant, ${label}): every page type changes language both ways, the same day and record`, async ({
      browser,
    }) => {
      test.setTimeout(240_000)
      const { p, booking } = await fixtures()
      await p.actor.close()
      const staff = await newStaff('assistant')
      await staff.actor.close()
      const { context, page } = await open(browser, script, width)
      await uiSignIn(page, staff.email, staff.password)
      await expect(page).toHaveURL(/\/staff\/$/)
      for (const at of [
        '/staff/',
        `/staff/day/${booking.date}/`,
        '/staff/find/',
        '/staff/patients/new/',
        `/staff/patients/${String(p.id)}/details/`,
        '/staff/requests/',
        '/staff/messages/',
        '/staff/messages/new/',
        '/staff/follow-ups/',
        '/staff/profile/',
        '/password/',
      ])
        for (const from of ['fa', 'en'] as const) await roundTrip(page, at, from, touch)
      await context.close()
    })

    test(`BA-162 (doctor and admin, ${label}): every page type changes language both ways`, async ({
      browser,
    }) => {
      test.setTimeout(240_000)
      const { p, booking } = await fixtures()
      await p.actor.close()
      const doc = await newStaff('doctor')
      await doc.actor.close()
      const desk = await open(browser, script, width)
      await uiSignIn(desk.page, doc.email, doc.password)
      await expect(desk.page).toHaveURL(/\/staff\/$/)
      for (const at of [
        '/staff/',
        `/staff/day/${booking.date}/`,
        `/staff/patients/${String(p.id)}/details/`,
        '/staff/doctors/',
        '/staff/messages/new/',
        '/staff/admin-requests/',
      ])
        for (const from of ['fa', 'en'] as const) await roundTrip(desk.page, at, from, touch)
      await desk.context.close()

      const boss = await open(browser, script, width)
      await uiSignIn(boss.page, SEEDED.admin, SEED_PASSWORD)
      await expect(boss.page).toHaveURL(/\/staff\/admin\/$/)
      for (const at of [
        '/staff/admin/',
        '/staff/admin/users/',
        '/staff/admin/users/new/',
        '/staff/admin/act/',
        `/staff/admin/act/${String(loginIdOf(doc.email))}/`,
        '/staff/admin/merge/',
        '/staff/admin/audit/',
        '/staff/admin/figures/',
      ])
        for (const from of ['fa', 'en'] as const) await roundTrip(boss.page, at, from, touch)
      await boss.context.close()
    })

    test(`BA-162 (first password, ${label}): the page has the other language and both open it`, async ({
      browser,
    }) => {
      const made = await newStaffOtp('assistant')
      const { context, page } = await open(browser, script, width)
      await uiSignIn(page, made.email, made.password)
      await expect(page).toHaveURL(/\/password\/$/)
      await change(page, 'fa', touch)
      expect(path(page)).toBe('/en/password/')
      await change(page, 'en', touch)
      expect(path(page)).toBe('/password/')
      expect(await sideways(page)).toBe(0)
      await context.close()
    })
  }
}

test('BA-162, DS-193: by keyboard the row is reached in the open menu and Enter changes the language', async ({
  page,
}) => {
  await page.context().setExtraHTTPHeaders(visitor().extraHTTPHeaders)
  await page.goto(`${BASE}/sign-in/`)
  await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, BASE)
  await expect(page).toHaveURL(/\/staff\/$/)
  await profileMenu(page).focus()
  await page.keyboard.press('Enter')
  const link = control(page, 'fa')
  await expect(link).toBeVisible()
  for (let i = 0; i < 6 && !(await link.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(path(page)).toBe('/en/staff/')
})

// ---------- what was refused, searched, typed or shown once ----------

const records = () => Number(sql('SELECT count(*) AS n FROM patient')[0]?.n)
const loginsNamed = (email: string) =>
  Number(sql(`SELECT count(*) AS n FROM login WHERE sign_in = ${q(email)}`)[0]?.n)

for (const script of [true, false]) {
  for (const width of WIDTHS) {
    const label = `script ${script ? 'on' : 'off'}, ${String(width)} px`
    const touch = width < 600

    test(`BA-162 (refused and typed, ${label}): a refused new record and a refused new account open as new in the other language, and can be sent there`, async ({
      browser,
    }) => {
      const { context, page } = await open(browser, script, width)
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD)
      await expect(page).toHaveURL(/\/staff\/$/)
      await page.goto('/staff/patients/new/')
      const first = `Sample${word()}`
      await page.locator('[name="first"]').fill(first)
      await page.getByRole('main').locator('form button[type="submit"]').last().click()
      await expect(page.getByRole('alert')).toBeVisible()
      await change(page, 'fa', touch)
      expect(path(page)).toBe('/en/staff/patients/new/')
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(page.locator('[name="first"]')).toHaveValue('')
      expect(sql(`SELECT id FROM patient WHERE first_name = ${q(first)}`)).toEqual([])
      // Typed and not sent: not carried either, and nothing is saved.
      await page.locator('[name="first"]').fill(first)
      await change(page, 'en', touch)
      await expect(page.locator('[name="first"]')).toHaveValue('')
      await change(page, 'fa', touch)
      // Filled in and sent there.
      const before = records()
      await page.locator('[name="first"]').fill(first)
      await page.locator('[name="last"]').fill(`Sample${word()}`)
      await page.locator('[name="tel"]').fill(fixtureMobile())
      await page.getByRole('main').locator('form button[type="submit"]').last().click()
      await expect.poll(records).toBeGreaterThan(before)
      expect(sql(`SELECT id FROM patient WHERE first_name = ${q(first)}`)).toHaveLength(1)
      await context.close()

      const boss = await open(browser, script, width)
      await uiSignIn(boss.page, SEEDED.admin, SEED_PASSWORD)
      await expect(boss.page).toHaveURL(/\/staff\/admin\/$/)
      await boss.page.goto('/staff/admin/users/new/')
      const email = `${word()}@example.com`
      await boss.page.locator('[name="email"]').fill(email)
      await boss.page.getByRole('main').locator('form button[type="submit"]').click()
      await expect(boss.page.getByRole('alert')).toBeVisible()
      await change(boss.page, 'fa', touch)
      expect(path(boss.page)).toBe('/en/staff/admin/users/new/')
      await expect(boss.page.getByRole('alert')).toHaveCount(0)
      await expect(boss.page.locator('[name="email"]')).toHaveValue('')
      expect(loginsNamed(email)).toBe(0)
      await boss.context.close()
    })

    test(`BA-162, BA-142 (search and one-time password, ${label}): a search opens empty, and a password shown once is not shown again`, async ({
      browser,
    }) => {
      const desk = await assistant()
      const p = await newPatient(desk)
      await desk.close()
      const { context, page } = await open(browser, script, width)
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD)
      await expect(page).toHaveURL(/\/staff\/$/)
      await page.goto('/staff/find/')
      handBackSearches()
      const box = page.getByRole('main').locator('input[name="q"]')
      await box.fill(p.last)
      await box.press('Enter')
      await expect(page.getByRole('main')).toContainText(p.last)
      await change(page, 'fa', touch)
      expect(path(page)).toBe('/en/staff/find/')
      await expect(box).toHaveValue('')
      await expect(page.getByRole('main')).not.toContainText(p.last)
      await context.close()

      const boss = await open(browser, script, width)
      await uiSignIn(boss.page, SEEDED.admin, SEED_PASSWORD)
      await expect(boss.page).toHaveURL(/\/staff\/admin\/$/)
      await boss.page.goto('/staff/admin/users/new/')
      const email = `${word()}@example.com`
      const form = boss.page.getByRole('main').locator('form').last()
      await form.locator('[name="role"][value="assistant"]').check()
      for (const field of await form.locator('input[type="text"][required]').all())
        await field.fill(`Sample ${word()}`)
      for (const name of ['name_fa', 'name_en', 'first', 'last', 'first_en', 'last_en']) {
        const field = form.locator(`[name="${name}"]`)
        if ((await field.count()) > 0 && (await field.isVisible()))
          await field.fill(`Sample ${word()}`)
      }
      await form.locator('[name="first_fa"]').fill('نمونه')
      await form.locator('[name="last_fa"]').fill('آزمایشی')
      await form.locator('[name="email"]').fill(email)
      await form.locator('button[type="submit"]').click()
      await expect.poll(() => loginsNamed(email)).toBe(1)
      // The login is stored before the page with the password has come.
      await expect(boss.page.locator('[data-otp-number]').first()).toBeAttached()
      const password = otpIn(await boss.page.content()).password
      expect(password).not.toBe('')
      await change(boss.page, 'fa', touch)
      expect(await boss.page.content()).not.toContain(password)
      // A new one can be issued, from the login's row.
      await boss.page.goto('/en/staff/admin/users/')
      await expect(boss.page.getByRole('main')).toContainText('New password')
      await boss.context.close()
    })
  }
}

// ---------- acting, and an ended session ----------

const actingSince = (id: number) =>
  sql(`SELECT acting_since AS t FROM session WHERE acting_as = ${String(id)}`)

/** The admin on screen, acting as this login: the start is the profile page's own form, sent. */
async function actAs(context: BrowserContext, page: Page, login: number) {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/admin\/$/)
  const csrf = csrfIn(await page.content())
  const answer = await context.request.post(`/en/staff/admin/act/${String(login)}/`, {
    headers: { Origin: BASE },
    form: { csrf, reason: 'Sample: language check' },
    maxRedirects: 0,
  })
  expect(answer.status()).toBe(303)
}

const tag = (page: Page) => page.locator('[data-acting]')

for (const script of [true, false]) {
  for (const width of WIDTHS) {
    const label = `script ${script ? 'on' : 'off'}, ${String(width)} px`
    const touch = width < 600

    test(`BA-162, R58 (acting, ${label}): the tag names the same user, the 30 minutes go on, a refused form opens as new and stop works`, async ({
      browser,
    }) => {
      const staff = await newStaff('assistant')
      await staff.actor.close()
      const id = loginIdOf(staff.email)
      const { context, page } = await open(browser, script, width)
      await actAs(context, page, id)
      await page.goto('/en/staff/patients/new/')
      const since = actingSince(id)
      expect(since).toHaveLength(1)
      await expect(tag(page)).toContainText(`Acting as ${staff.name} (Assistant)`)
      await change(page, 'en', touch)
      await expect(tag(page)).toContainText(staff.name)
      await expect(tag(page)).toContainText('(منشی)')
      expect(actingSince(id)).toEqual(since)

      await page.locator('[name="first"]').fill('Sample')
      await page.getByRole('main').locator('form button[type="submit"]').last().click()
      await expect(page.getByRole('alert')).toBeVisible()
      await change(page, 'fa', touch)
      expect(path(page)).toBe('/en/staff/patients/new/')
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(page.locator('[name="first"]')).toHaveValue('')
      await expect(tag(page)).toContainText(`Acting as ${staff.name} (Assistant)`)
      expect(actingSince(id)).toEqual(since)

      await tag(page).getByRole('button', { name: 'Stop acting' }).click()
      await expect(page).toHaveURL(/\/en\/staff\/admin\/#home-h$/)
      await expect(tag(page)).toHaveCount(0)
      await context.close()
    })

    for (const from of ['fa', 'en'] as const) {
      test(`BA-162 (ended session, from ${from}, ${label}): the sign-in page in the language chosen says so, and signing in there opens the own dashboard, not acting`, async ({
        browser,
      }) => {
        const to = other(from)
        const staff = await newStaff('assistant')
        await staff.actor.close()
        const id = loginIdOf(staff.email)
        const desk = await assistant()
        const p = await patientWithLogin(desk)
        await Promise.all([desk.close(), p.actor.close()])

        // A patient, idle past the limit.
        const one = await open(browser, script, width)
        await uiSignIn(one.page, p.number, p.password, pre(from))
        await expect(one.page).toHaveURL(new RegExp(`${pre(from)}/portal/$`))
        sql(
          `UPDATE session SET last_seen_at = last_seen_at - 7300 WHERE account_id = ${String(loginIdOf(p.number))}`,
        )
        await change(one.page, from, touch)
        await expect(one.page).toHaveURL(new RegExp(`${pre(to)}/sign-in/$`))
        await expect(one.page.getByRole('status').filter({ hasText: ENDED[to] })).toBeVisible()
        await one.page.locator('[name="user"]').fill(p.number)
        await one.page.locator('[name="pass"]').fill(p.password)
        await one.page.getByRole('main').locator('form button[type="submit"]').click()
        await expect(one.page).toHaveURL(new RegExp(`${pre(to)}/portal/$`))
        await one.context.close()

        // The acting admin: their own dashboard again, no longer acting.
        const two = await open(browser, script, width)
        await actAs(two.context, two.page, id)
        await two.page.goto(`${pre(from)}/staff/`)
        await expect(tag(two.page)).toBeVisible()
        sql(`UPDATE session SET last_seen_at = last_seen_at - 7300 WHERE acting_as = ${String(id)}`)
        await change(two.page, from, touch)
        await expect(two.page).toHaveURL(new RegExp(`${pre(to)}/sign-in/$`))
        await expect(two.page.getByRole('status').filter({ hasText: ENDED[to] })).toBeVisible()
        await two.page.locator('[name="user"]').fill(SEEDED.admin)
        await two.page.locator('[name="pass"]').fill(SEED_PASSWORD)
        await two.page.getByRole('main').locator('form button[type="submit"]').click()
        await expect(two.page).toHaveURL(new RegExp(`${pre(to)}/staff/admin/$`))
        await expect(tag(two.page)).toHaveCount(0)
        await two.context.close()
      })
    }
  }
}

// ---------- what stays as it was ----------

test('BA-162, BA-137: a message reads the same in both languages, the record is unchanged and no preference cookie is made or changed', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await Promise.all([desk.close(), p.actor.close()])
  const doc = await Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)
  const text = `پرسش آزمون ${word()}`
  expect(
    (await doc.post(`/staff/patients/${String(p.id)}/talk/`, { text, question: 'yes' })).status(),
  ).toBe(303)
  await doc.close()
  await page.context().setExtraHTTPHeaders(visitor().extraHTTPHeaders)
  await uiSignIn(page, p.number, p.password, BASE)
  await expect(page).toHaveURL(/\/portal\/$/)
  await page.goto(`${BASE}/portal/record/`)
  await expect(page.getByRole('main')).toContainText(text)

  const prefs = async () =>
    (await page.context().cookies()).filter((c) => c.name === '__Host-prefs').map((c) => c.value)
  const record = () => sql(`SELECT * FROM patient WHERE id = ${String(p.id)}`)
  const [cookiesBefore, recordBefore] = [await prefs(), record()]
  for (const from of ['fa', 'en', 'fa'] as const) {
    await openMenu(page)
    await control(page, from).click()
    await expect(page.locator('html')).toHaveAttribute('lang', other(from))
    await expect(page.getByRole('main')).toContainText(text)
  }
  expect(await prefs()).toEqual(cookiesBefore)
  expect(record()).toEqual(recordBefore)
})
