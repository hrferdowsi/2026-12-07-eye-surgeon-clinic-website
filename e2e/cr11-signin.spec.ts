// cr-11-T41: the one password rule (BA-103), the agreement (BA-110), the sign-in page and the
// remembered patient number (BA-112, BA-151 without the script), on the Worker.
// Of the shipped common list only `password` is tried, the one entry BA-103 names.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEED_PASSWORD,
  SEEDED,
  assistant,
  clientAddress,
  firstSignIn,
  mobile,
  newPatient,
  newStaff,
  newStaffOtp,
  patientWithLogin,
  q,
  sql,
  uiSignIn,
  visitor,
  word,
  type StaffRole,
} from './cr8-support.js'
import { sendBooking, stored, textOf } from './cr11-support.js'
import { signOutFromMenu } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

// ---------- BA-103: the password rule ----------

const ROLES = ['patient', 'assistant', 'doctor', 'admin'] as const

/** A new login of the role, on its one-time password, and the words a password may not hold. */
async function newLogin(role: (typeof ROLES)[number]) {
  if (role === 'patient') {
    const desk = await assistant()
    const email = `${word()}@example.com`
    const p = await newPatient(desk, { login: 'new', email })
    await desk.close()
    const otp = must(p.otp, 'a one-time password')
    const own = {
      'sign-in number': p.number,
      email: email.split('@')[0] ?? '',
      'last name': p.last,
    }
    return { signIn: p.number, otp: otp.password, own }
  }
  const made = await newStaffOtp(role satisfies StaffRole)
  const own = {
    email: made.email.split('@')[0] ?? '',
    'last name': made.name.split(' ').at(-1) ?? '',
  }
  return { signIn: made.email, otp: made.password, own }
}

const SAID = {
  short: 'at least 8 characters',
  long: 'more than 128 characters',
  space: 'space',
  plain: 'plain run',
  common: 'Many people use this password',
  own: 'your patient number, email or name',
}

/** The words beside the new-password field of a refused form. */
function beside(html: string): string {
  const found = /<p class="error" id="p-new-e">([\s\S]*?)<\/p>/.exec(html)?.[1]
  return textOf(must(found, 'a refusal beside the new password'))
}

for (const role of ROLES) {
  test(`BA-103 (${role}): 7 refused, 8 and 128 accepted, 129 refused; a run, a repeated character, a space and the person’s own words each refused with their reason; a one-time password of 10 signs in once`, async () => {
    const login = await newLogin(role)
    expect(login.otp).toHaveLength(10)
    const actor = await Actor.signedIn(login.signIn, login.otp)
    const again = await Actor.make()
    expect((await again.signIn(login.signIn, login.otp)).status(), 'a second use').toBe(401)

    const set = (next: string, current?: string) =>
      actor.post('/en/password/', {
        new: next,
        again: next,
        agree: 'on',
        ...(current === undefined ? {} : { current }),
      })
    const refused = async (next: string, words: string, current?: string) => {
      const answer = await set(next, current)
      expect(answer.status(), next).toBe(422)
      expect(beside(await answer.text()), next).toContain(words)
    }

    await refused('kite-9f', SAID.short)
    await refused('kmtrvz-'.repeat(20).slice(0, 129), SAID.long)
    await refused('password', SAID.common)
    await refused('12345678', SAID.plain)
    await refused('aaaaaaaa', SAID.plain)
    await refused('kite 9fzq', SAID.space)
    await refused('kite‌9fzq', SAID.space)
    for (const [what, value] of Object.entries(login.own))
      await test.step(`holds the ${what}`, () => refused(`${value}-9fz`, SAID.own))

    // Eight letters, no digit, capital or sign.
    let current = 'qzkvmxtw'
    expect((await set(current)).status(), 'eight letters').toBe(303)
    for (const [what, next] of [
      ['128 characters', 'kmtrvz-'.repeat(20).slice(0, 128)],
      ['eight Persian letters', 'مهتابگون'],
      ['eight with a sign', 'kite-9fz'],
    ] as const) {
      expect((await set(next, current)).status(), what).toBe(303)
      current = next
    }
    await refused('kite-9f', SAID.short, current)
    await Promise.all([actor, again].map((a) => a.close()))
  })
}

for (const role of ['patient', 'assistant'] as const) {
  test(`BA-103 (${role}): the page says "at least 8" before anything is typed and names no other length; a tick shows the password; pasting works`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
    const login = await newLogin(role)
    for (const [prefix, atLeast] of [
      ['', 'دست‌کم ۸ نویسه'],
      ['/en', 'At least 8 characters'],
    ] as const) {
      await page.context().clearCookies()
      // The page of the one-time password opens whichever language the sign-in used.
      if (prefix === '') {
        await uiSignIn(page, login.signIn, login.otp)
        await expect(page).toHaveURL(/\/password\/$/)
        await firstPasswordPage(page, atLeast, 'رمز تازه', 'رمز را')
      } else {
        const again = await newLogin(role)
        await uiSignIn(page, again.signIn, again.otp, prefix)
        await expect(page).toHaveURL(/\/en\/password\/$/)
        await firstPasswordPage(page, atLeast, 'New password', /show/i)
      }
    }
  })
}

async function firstPasswordPage(
  page: Page,
  atLeast: string,
  label: string,
  show: string | RegExp,
) {
  const main = page.getByRole('main')
  await expect(main).toContainText(atLeast)
  // The only other figure is the upper limit.
  const text = (await main.innerText()).replace(/128|۱۲۸/g, '')
  expect(text).not.toMatch(/1[0-9]\s*(characters|نویسه)|[۰-۹]{2}\s*نویسه/)

  const field = page.getByLabel(label, { exact: true })
  await page.evaluate(() => navigator.clipboard.writeText('kite-9fz'))
  await field.focus()
  await page.keyboard.press('ControlOrMeta+V')
  await expect(field).toHaveValue('kite-9fz')
  await expect(field).toHaveAttribute('type', 'password')
  await main.getByRole('checkbox', { name: show }).check()
  await expect(field).toHaveAttribute('type', 'text')
}

// ---------- BA-110: the agreement ----------

const consent = (id: number) =>
  must(sql(`SELECT consent_at, consent_source FROM patient WHERE id = ${String(id)}`)[0], 'record')

test('BA-110: a record saved without any tick has no agreement date; a record made from a web booking has the booking’s', async () => {
  const desk = await assistant()
  const last = word()
  const made = await desk.post('/staff/patients/new/', {
    first: 'Sample',
    last,
    tel: mobile(),
    anyway: 'yes',
  })
  expect(made.status(), 'saved with no tick').toBe(303)
  const [plain] = sql(`SELECT id FROM patient WHERE last_name = ${q(last)}`)
  expect(consent(Number(plain?.id))).toEqual({ consent_at: null, consent_source: null })

  const seen = `Web${word()}`
  const tel = mobile()
  const booking = stored('booking', await sendBooking({ last: seen, tel }))
  const linked = await desk.post(`/staff/bookings/${String(booking.id)}/new-patient/`, {
    first: 'Sample',
    last: seen,
    tel,
    anyway: 'yes',
  })
  expect(linked.status(), 'the record from the booking').toBe(303)
  const [record] = sql(`SELECT id FROM patient WHERE last_name = ${q(seen)}`)
  const [now] = sql(`SELECT created_at FROM booking WHERE id = ${String(booking.id)}`)
  expect(consent(Number(record?.id))).toEqual({
    consent_at: now?.created_at,
    consent_source: 'booking',
  })
  await desk.close()
})

for (const [prefix, tick, save, fields] of [
  ['', 'با این شیوهٔ نگهداری اطلاعاتم موافقم.', 'ثبت رمز تازه', ['رمز تازه', 'تکرار رمز تازه']],
  [
    '/en',
    'I agree to my details being kept in this way.',
    '',
    ['New password', 'New password again'],
  ],
] as const) {
  test(`BA-110 (${prefix === '' ? 'fa' : 'en'}): a login made by staff asks for the tick, with the notice, where the first password is chosen; without it nothing changes; with it the record has the date`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await newPatient(desk, { login: 'new' })
    await desk.close()
    await uiSignIn(page, p.number, must(p.otp, 'a one-time password').password, prefix)
    await expect(page).toHaveURL(new RegExp(`^${BASE}${prefix}/password/$`))
    const box = page.getByRole('checkbox', { name: tick })
    await expect(box).not.toBeChecked()
    await expect(page.getByRole('main').locator(`a[href="${prefix}/privacy/"]`)).toBeVisible()

    const password = `pw-${word()}`
    const fill = async () => {
      await page.getByLabel(fields[0], { exact: true }).fill(password)
      await page.locator('#p-again').fill(password)
    }
    const submit = () =>
      save === ''
        ? page.locator('main form button[type="submit"]').click()
        : page.getByRole('button', { name: save }).click()
    await fill()
    await submit()
    // The browser or the server refuses; either way the login keeps its one-time password.
    await expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(consent(p.id).consent_at).toBeNull()
    expect(sql(`SELECT must_change FROM login WHERE sign_in = ${q(p.number)}`)).toEqual([
      { must_change: 1 },
    ])

    await fill()
    await box.check()
    await submit()
    await expect(page).toHaveURL(new RegExp(`${prefix}/portal/#done$`))
    const after = consent(p.id)
    expect(after.consent_source).toBe('first_sign_in')
    expect(Number(after.consent_at)).toBeGreaterThan(0)
  })
}

// ---------- BA-112: the sign-in page ----------

const OFFICE_TEL = 'a[href="tel:+982122845812"]'
const PAGE = {
  '': {
    user: 'شمارهٔ پرونده یا ایمیل',
    pass: 'رمز',
    signIn: 'ورود',
    signOut: 'خروج',
    remember: 'شمارهٔ پرونده‌ام را در این دستگاه به یاد بسپار',
    book: 'گرفتن نوبت',
    assistant: /منشی|دستیار/,
    otp: /یک‌بارمصرف/,
  },
  '/en': {
    user: 'Patient number or email',
    pass: 'Password',
    signIn: 'Sign in',
    signOut: 'Sign out',
    remember: 'Remember my patient number on this device',
    book: 'Book a visit',
    assistant: /assistant/i,
    otp: /one-time/i,
  },
} as const
type Prefix = keyof typeof PAGE

async function signInWith(page: Page, prefix: Prefix, user: string, pass: string, tick: boolean) {
  const words = PAGE[prefix]
  await page.goto(`${prefix}/sign-in/`)
  await page.getByLabel(words.user, { exact: true }).fill(user)
  await page.getByLabel(words.pass, { exact: true }).fill(pass)
  await page.getByRole('checkbox', { name: words.remember }).setChecked(tick)
  await page.getByRole('button', { name: words.signIn, exact: true }).click()
}

async function signOut(page: Page, prefix: Prefix) {
  await signOutFromMenu(page, PAGE[prefix].signOut)
  await expect(page).toHaveURL(/\/sign-in\/$/)
}

async function expectWayIn(page: Page, prefix: Prefix, state: string) {
  const words = PAGE[prefix]
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: words.book }), state).toHaveAttribute(
    'href',
    `${prefix}/booking/`,
  )
  await expect(main.locator(OFFICE_TEL).first(), state).toBeVisible()
  const text = await main.innerText()
  expect(text, state).not.toMatch(words.assistant)
  if (state !== 'expired') expect(text, state).not.toMatch(words.otp)
}

for (const prefix of ['', '/en'] as const) {
  test(`BA-112 (${prefix === '' ? 'fa' : 'en'}): the sign-in page and each refusal offer booking without signing in and the office number, say nothing of the assistant, and the tick is off at first`, async ({
    page,
  }) => {
    const words = PAGE[prefix]
    await page.goto(`${prefix}/sign-in/`)
    await expectWayIn(page, prefix, 'at rest')
    await expect(page.getByRole('checkbox', { name: words.remember })).not.toBeChecked()

    const nobody = `${word()}@example.com`
    await signInWith(page, prefix, nobody, 'not-the-password', false)
    await expect(page.getByRole('alert')).toBeVisible()
    await expectWayIn(page, prefix, 'wrong')
    for (let i = 0; i < 5; i += 1) await signInWith(page, prefix, nobody, 'not-the-password', false)
    await expect(page.getByRole('button', { name: words.signIn, exact: true })).toBeDisabled()
    await expectWayIn(page, prefix, 'locked')

    const desk = await assistant()
    const late = await newPatient(desk, { login: 'new' })
    sql(`UPDATE login SET otp_expires_at = 0 WHERE sign_in = ${q(late.number)}`)
    await signInWith(page, prefix, late.number, must(late.otp, 'otp').password, false)
    await expect(page.getByRole('alert')).toBeVisible()
    await expectWayIn(page, prefix, 'expired')

    const p = await patientWithLogin(desk)
    await signInWith(page, prefix, p.number, p.password, false)
    await expect(page).toHaveURL(/\/portal\/$/)
    sql(
      `UPDATE session SET last_seen_at = last_seen_at - 3600 WHERE account_id = (SELECT id FROM login WHERE sign_in = ${q(p.number)})`,
    )
    await page.reload()
    await expect(page).toHaveURL(/\/sign-in\/$/)
    await expectWayIn(page, prefix, 'ended')
    await Promise.all([desk.close(), p.actor.close()])
  })
}

/** Everything the browser holds for the site, as one string. */
async function kept(context: BrowserContext, page: Page) {
  const state = await context.storageState()
  const session = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)))
  return `${JSON.stringify(state)} ${session}`
}

const numberCookie = async (context: BrowserContext) =>
  (await context.cookies()).find((c) => c.name === 'number')

for (const prefix of ['', '/en'] as const) {
  test(`BA-112 (${prefix === '' ? 'fa' : 'en'}): a patient who ticks it finds the number in the sign-in and booking fields after signing out; the browser holds the number and nothing else of them, for 365 days`, async ({
    page,
    context,
    browser,
  }) => {
    const desk = await assistant()
    const email = `${word()}@example.com`
    const p = await newPatient(desk, { login: 'new', email })
    const own = await firstSignIn(p.number, must(p.otp, 'otp').password)
    await desk.close()

    // Signed in with the email: what is kept is the number all the same.
    const before = Date.now() / 1000
    await signInWith(page, prefix, email, own.password, true)
    await expect(page).toHaveURL(/\/portal\/$/)
    await signOut(page, prefix)

    const cookie = must(await numberCookie(context), 'the remembered number')
    expect(cookie.value).toBe(p.number)
    expect(cookie.httpOnly).toBe(true)
    const days = (cookie.expires - before) / 86_400
    expect(days).toBeGreaterThan(364.9)
    expect(days).toBeLessThan(365.1)
    const held = await kept(context, page)
    for (const secret of [own.password, email, p.last, p.tel.slice(1)])
      expect(held).not.toContain(secret)

    // The browser closed and opened again: the stored state only.
    const reopened = await browser.newContext({
      baseURL: BASE,
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
      storageState: await context.storageState(),
    })
    const later = await reopened.newPage()
    await later.goto(`${prefix}/sign-in/`)
    await expect(later.getByLabel(PAGE[prefix].user, { exact: true })).toHaveValue(p.number)
    await expect(later.getByRole('checkbox', { name: PAGE[prefix].remember })).toBeChecked()
    await later.goto(`${prefix}/booking/`)
    await expect(later.locator('input[name="patient_no"]')).toHaveValue(p.number)
    await reopened.close()

    // Each sign-in with the tick starts the 365 days again.
    const actor = await Actor.make()
    const answer = await actor.send(`${prefix}/sign-in/`, {
      user: p.number,
      pass: own.password,
      remember: 'on',
    })
    expect(answer.headers()['set-cookie']).toMatch(
      new RegExp(`(^|\\n)number=${p.number}; Max-Age=31536000;`),
    )
    await Promise.all([actor.close(), own.actor.close()])
  })
}

test('BA-112: with the tick off, after a failed sign-in, or for a staff login, no number is stored', async ({
  page,
  context,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const s = await newStaff('doctor')

  await signInWith(page, '/en', p.number, 'not-the-password', true)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await numberCookie(context)).toBeUndefined()

  await signInWith(page, '/en', p.number, p.password, false)
  await expect(page).toHaveURL(/\/portal\/$/)
  expect(await numberCookie(context)).toBeUndefined()
  await signOut(page, '/en')

  for (const [user, password] of [
    [s.email, s.password],
    [SEEDED.assistant, SEED_PASSWORD],
  ] as const) {
    await context.clearCookies()
    await signInWith(page, '/en', user, password, true)
    await expect(page).toHaveURL(/\/staff\/$/)
    expect(await numberCookie(context)).toBeUndefined()
  }
  await Promise.all([desk, p.actor, s.actor].map((a) => a.close()))
})

// ---------- BA-151, without the script ----------

test('BA-151, script off: no "forget this number" control; the tick off with a wrong password removes the number; a second patient leaves neither, then theirs', async ({
  browser,
}) => {
  const desk = await assistant()
  const first = await patientWithLogin(desk)
  const second = await patientWithLogin(desk)
  const context = await browser.newContext({ ...visitor(), javaScriptEnabled: false })
  const page = await context.newPage()
  const preference = { name: 'prefs', value: '1.en', url: BASE }
  await context.addCookies([preference])

  const fields = async (number: string) => {
    for (const lang of ['', '/en']) {
      await page.goto(`${lang}/sign-in/`)
      await expect(page.locator('input[name="user"]')).toHaveValue(number)
      await expect(page.locator('input[name="remember"]')).toBeChecked({ checked: number !== '' })
      await page.goto(`${lang}/booking/`)
      await expect(page.locator('input[name="patient_no"]')).toHaveValue(number)
    }
  }
  const noForget = async () => {
    for (const path of ['/sign-in/', '/en/sign-in/', '/booking/', '/ar/booking/', '/tg/booking/']) {
      await page.goto(path)
      for (const role of ['button', 'link'] as const)
        await expect(
          page.getByRole(role, { name: /forget this number|این شماره را فراموش|فراموش کن/i }),
          path,
        ).toHaveCount(0)
    }
  }

  await signInWith(page, '/en', first.number, first.password, true)
  await signOut(page, '/en')
  await fields(first.number)
  await noForget()

  await signInWith(page, '/en', first.number, 'not-the-password', false)
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await numberCookie(context)).toBeUndefined()
  await fields('')

  await signInWith(page, '/en', first.number, first.password, true)
  await signOut(page, '/en')
  await signInWith(page, '/en', second.number, second.password, true)
  await signOut(page, '/en')
  await fields('')
  await signInWith(page, '/en', second.number, second.password, true)
  await signOut(page, '/en')
  await fields(second.number)

  const prefs = (await context.cookies()).find((c) => c.name === 'prefs')
  expect(prefs?.value, 'the preference cookie is untouched').toBe(preference.value)
  await context.close()
  await Promise.all([desk, first.actor, second.actor].map((a) => a.close()))
})
