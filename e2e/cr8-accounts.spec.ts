// cr-8, design flow F10 (accounts): the sign-in link, sign-in for every role, sign-up, the
// one-time password, the forced and the changed password, lockout and sessions, staff logins by
// the admin and staff-issued passwords (R50 to R56; BA-38 to BA-45; DS-53, DS-56 to DS-58), at a
// phone and a desktop width. Worker only, against the seeded portal server (cr8-support.ts).
import type { Page } from '@playwright/test'
import { IN_ENGLISH_AR } from './ar.js'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  faDigits,
  firstSignIn,
  latinDigits,
  mobile,
  newPassword,
  newPatient,
  newStaff,
  newStaffOtp,
  patientByLast,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { expect, test } from '@playwright/test'
import { openMenu, signOutFromMenu } from './portal-page.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const WRONG = 'نتوانستیم شما را وارد کنیم. شمارهٔ پرونده یا ایمیل، و رمز را دوباره بررسی کنید'
const LOCKED = 'ورود برای مدتی بسته است'
const EXPIRED = 'این رمز یک‌بارمصرف دیگر کار نمی‌کند'
const ENDED = 'پس از مدتی بی‌کاری از حساب خارج شدید'

const loginId = (signIn: string) => `(SELECT id FROM login WHERE sign_in = ${q(signIn)})`

// ---------- BA-38, BA-39: where the sign-in page is linked from ----------

test('BA-38, BA-39: every public page links to the sign-in page from its footer; Arabic and Tajik ones to the English page, saying so', async ({
  request,
}) => {
  const map = await (await request.get('/sitemap.xml')).text()
  const paths = [...map.matchAll(/<loc>[^<]*?\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] ?? '')
  expect(paths.length).toBeGreaterThan(40)
  expect(paths.filter((p) => /sign-in|sign-up|portal|staff|password/.test(p))).toEqual([])
  const wrong: string[] = []
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    const footer = /<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? ''
    const other = /^\/(ar|tg)\//.test(path)
    const href = other || path.startsWith('/en/') ? '/en/sign-in/' : '/sign-in/'
    const link = new RegExp(`<a[^>]*href="${href}"[^>]*>([\\s\\S]*?)</a>`).exec(footer)?.[1]
    const text = (link ?? '').replace(/<[^>]+>/g, '')
    if (link === undefined) wrong.push(`${path}: no link to ${href}`)
    // "(in English)" in the page's own language.
    else if (other && !IN_ENGLISH_AR.test(text) && !/англисӣ/i.test(text))
      wrong.push(`${path}: "${text}"`)
  }
  expect(wrong).toEqual([])
})

test('BA-38: on the Worker the old staff sign-in address leads to the one sign-in page', async ({
  request,
}) => {
  const res = await request.get('/staff/sign-in/', { maxRedirects: 0 })
  expect([res.status(), res.headers().location]).toEqual([308, '/sign-in/'])
})

for (const view of VIEWS) {
  test.describe(view.name, () => {
    test.use({ viewport: view.viewport })

    test('BA-38, DS-56: the footer leads to the sign-in page, which is noindex, shows its parts in order and fits', async ({
      page,
    }) => {
      await page.goto('/')
      await page
        .getByRole('contentinfo')
        .getByRole('link', { name: 'ورود به حساب', exact: true })
        .click()
      await expect(page).toHaveURL(/\/sign-in\/$/)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      const parts = [
        page.getByRole('heading', { level: 1, name: 'ورود به حساب' }),
        page.getByLabel('شمارهٔ پرونده یا ایمیل', { exact: true }),
        page.getByLabel('رمز', { exact: true }),
        page.getByRole('button', { name: 'ورود', exact: true }),
        page.getByText('نمی‌توانید وارد شوید؟'),
        page.getByRole('link', { name: 'ساختن حساب بیمار' }),
      ]
      let above = -1
      for (const part of parts) {
        const box = must(await part.boundingBox(), 'a part of the sign-in page')
        expect(box.y).toBeGreaterThan(above)
        above = box.y
      }
      // DS-56 also asks that the button be on the first screen at 360 by 640. cr-11 added the
      // "remember my number" tick above it, and the design's own drawing (account.fa.html) has the
      // button at 748 px: not asserted until the lead designer says which of the two stands.
      expect(await sideways(page)).toBe(0)
      // BA-43: the "forgotten" line has the office number and there is no reset form.
      const forgot = page.getByRole('paragraph').filter({ hasText: 'برای رمز تازه' })
      await expect(forgot.locator('a[href^="tel:"]')).toBeVisible()
      await expect(page.locator('main form')).toHaveCount(1)
    })

    test('BA-40, BA-41, DS-57, DS-58: sign-up shows a one-time password once, which leads only to a new password', async ({
      page,
    }) => {
      const last = word()
      await page.goto('/sign-up/')
      await page.getByLabel('نام', { exact: true }).fill('Sample')
      await page.getByLabel('نام خانوادگی', { exact: true }).fill(last)
      await page.getByLabel('شماره', { exact: true }).fill(mobile())
      await page.getByLabel('با این شیوهٔ نگهداری اطلاعاتم موافقم.').check()
      await page.getByRole('button', { name: 'ساختن حساب' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('حساب شما ساخته شد')
      await expect(page.getByText('این رمز فقط همین یک بار نشان داده می‌شود.')).toBeVisible()

      const shown = page.locator('[data-otp]')
      const otp = (await shown.innerText()).trim()
      // Ten characters in one run (cr-11-T7), none of 0, O, 1, l, I.
      expect(otp).toMatch(/^[^0O1lI\s]{10}$/)
      const look = await shown.evaluate((el) => ({
        size: parseFloat(getComputedStyle(el).fontSize),
        body: parseFloat(getComputedStyle(document.body).fontSize),
        font: getComputedStyle(el).fontFamily,
        dir: getComputedStyle(el).direction,
      }))
      expect(look.size).toBeGreaterThanOrEqual(look.body * 1.5)
      expect(look.font).toContain('monospace')
      expect(look.dir).toBe('ltr')
      expect(await sideways(page)).toBe(0)
      const digits = await page.locator('[data-otp-number]').innerText()
      expect(digits, 'Persian digits on a Persian page').toMatch(/[۰-۹]/)
      const number = latinDigits(digits).replace(/\D/g, '')
      expect(number).toMatch(/^[1-9]\d{6}$/)
      expect(page.url()).not.toContain(otp)

      // One login, one unverified record.
      const [record] = patientByLast(last)
      expect(record?.number).toBe(number)
      expect(record?.verified).toBe(0)

      // BA-40: not shown again by reload or by the address.
      await page.reload()
      await expect(page.locator('[data-otp]')).toHaveCount(0)
      await page.goto('/sign-up/done/')
      await expect(page).toHaveURL(/\/sign-up\/$/)
      await expect(page.locator('[data-otp]')).toHaveCount(0)

      // Signing in with it leads straight to "choose a password", and every other page too.
      await uiSignIn(page, faDigits(number), otp)
      await expect(page).toHaveURL(/\/password\/$/)
      for (const path of ['/portal/', '/portal/visits/', '/en/portal/', '/staff/day/']) {
        await page.goto(path)
        await expect(page).toHaveURL(/\/password\/$/)
      }
      await expect(page.getByLabel('رمز فعلی')).toHaveCount(0)

      const password = newPassword()
      await page.getByLabel('رمز تازه', { exact: true }).fill(password)
      await page.getByLabel('تکرار رمز تازه').fill(`${password}x`)
      await page.getByRole('button', { name: 'ثبت رمز تازه' }).click()
      // DS-58: the message is beside the second field; nothing typed is refilled.
      await expect(page.getByLabel('تکرار رمز تازه')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByLabel('رمز تازه', { exact: true })).toHaveValue('')
      await page.getByLabel('رمز تازه', { exact: true }).fill(password)
      await page.getByLabel('تکرار رمز تازه').fill(password)
      await page.getByRole('button', { name: 'ثبت رمز تازه' }).click()
      await expect(page).toHaveURL(/\/portal\/#done$/)

      // DS-53: the header of a portal page.
      await expect(page.getByRole('link', { name: 'رفتن به متن صفحه' })).toBeAttached()
      // For a patient, "who is signed in" is the number or email they signed in with.
      const header = page.getByRole('banner')
      expect(latinDigits(await header.innerText()).replace(/\s/g, '')).toContain(number)
      await expect(page.getByText('این بخش آزمایشی است.')).toBeVisible()
      expect(await sideways(page)).toBe(0)

      // DS-120: "change password" and "sign out" are in the profile menu.
      await openMenu(page)
      await expect(header.getByRole('link', { name: 'تغییر رمز' })).toBeVisible()

      // BA-44: sign-out ends the session.
      await header.getByRole('button', { name: 'خروج' }).click()
      await expect(page).toHaveURL(/\/sign-in\/$/)
      await page.goto('/portal/')
      await expect(page).toHaveURL(/\/sign-in\/$/)

      // The one-time password is spent.
      await uiSignIn(page, number, otp)
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(page).toHaveURL(/\/sign-in\/$/)
      await uiSignIn(page, number, password)
      await expect(page).toHaveURL(/\/portal\/$/)
    })

    test('BA-38: each role signs in to its own home, in Persian and English; a wrong password and an unknown email read the same', async ({
      page,
    }) => {
      const homes = [
        [SEEDED.mother, /\/portal\/$/],
        [SEEDED.mother.toUpperCase(), /\/portal\/$/],
        // (cr-11, Q9) The doctor's and the assistant's home of cards.
        [SEEDED.doctor, /\/staff\/$/],
        [SEEDED.assistant, /\/staff\/$/],
        [SEEDED.admin, /\/staff\/admin\/$/],
      ] as const
      for (const [user, home] of homes) {
        await page.context().clearCookies()
        await uiSignIn(page, user, SEED_PASSWORD)
        await expect(page, user).toHaveURL(home)
      }
      await page.context().clearCookies()
      await uiSignIn(page, SEEDED.mother, SEED_PASSWORD, '/en')
      await expect(page).toHaveURL(/\/en\/portal\/$/)
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')

      await page.context().clearCookies()
      await uiSignIn(page, SEEDED.mother.replace('mother', word()), 'not-the-password')
      const unknown = await page.getByRole('alert').innerText()
      expect(unknown).toContain(WRONG)
      const mine = await newStaff('assistant')
      await uiSignIn(page, mine.email, 'not-the-password')
      await expect(page.getByRole('alert')).toHaveText(unknown)
      // P4: the sign-in is refilled, the password is not.
      await expect(page.getByLabel('شمارهٔ پرونده یا ایمیل')).toHaveValue(mine.email)
      await expect(page.getByLabel('رمز', { exact: true })).toHaveValue('')
      await mine.actor.close()
    })
  })
}

// ---------- DS-51, DS-52: the account pages on a phone ----------

for (const width of [320, 360]) {
  test(`DS-51, DS-52: at ${String(width)} px, also with text at 200%, the sign-in and sign-up pages do not scroll sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/sign-in/', '/en/sign-in/', '/sign-up/', '/en/sign-up/']) {
      await gotoInSiteFont(page, path)
      expect(await sideways(page), path).toBe(0)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
        return document.fonts.ready
      })
      expect(await sideways(page), `${path} at 200%`).toBe(0)
    }
  })
}

// ---------- Sign-up refusals (BA-41) ----------

async function fillSignUp(page: Page, fields: { last: string; tel?: string; email?: string }) {
  await page.goto('/sign-up/')
  await page.getByLabel('نام', { exact: true }).fill('Sample')
  await page.getByLabel('نام خانوادگی', { exact: true }).fill(fields.last)
  await page.getByLabel('شماره', { exact: true }).fill(fields.tel ?? '')
  await page.getByLabel('ایمیل', { exact: true }).fill(fields.email ?? '')
  await page.getByLabel('با این شیوهٔ نگهداری اطلاعاتم موافقم.').check()
}
const signUpButton = (page: Page) => page.getByRole('button', { name: 'ساختن حساب' })

test('BA-41: sign-up without a mobile or an email is refused beside the fields', async ({
  page,
}) => {
  const last = word()
  await fillSignUp(page, { last })
  await signUpButton(page).click()
  for (const label of ['شماره', 'ایمیل']) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('aria-invalid', 'true')
  }
  await expect(page.getByRole('alert')).toContainText('شمارهٔ موبایل یا ایمیل را بنویسید')
  await expect(page.getByRole('alert')).toBeFocused()
  expect(patientByLast(last)).toEqual([])
})

test('BA-41, R61: a mobile that a record already has gives the same screen, and the new record is marked a possible duplicate', async ({
  page,
}) => {
  const desk = await assistant()
  const old = await newPatient(desk)
  const last = word()
  await fillSignUp(page, { last, tel: old.tel })
  await signUpButton(page).click()
  await expect(page.locator('[data-otp]')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('حساب شما ساخته شد')
  expect(patientByLast(last)[0]?.possible_duplicate).toBe(1)
  await desk.close()
})

test('BA-41, R52: an email another login uses is refused with the neutral line; a filled trap field gives no account', async ({
  page,
}) => {
  const last = word()
  await fillSignUp(page, { last, email: SEEDED.mother })
  await signUpButton(page).click()
  await expect(page.getByLabel('ایمیل', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toContainText('این ایمیل را نمی‌توان به کار برد')
  expect(patientByLast(last)).toEqual([])

  const trapped = word()
  await fillSignUp(page, { last: trapped, tel: mobile() })
  await page.locator('input[name="company_site"]').evaluate((el) => {
    ;(el as HTMLInputElement).value = 'https://example.com'
  })
  await signUpButton(page).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('[data-otp]')).toHaveCount(0)
  expect(patientByLast(trapped)).toEqual([])
})

// ---------- One-time passwords (BA-40) ----------

test('BA-40: a one-time password expires after 7 days; a new one ends the old password and every open session', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new' })
  const otp = must(p.otp, 'a one-time password')
  expect(otp.signIn).toBe(p.number)
  sql(
    `UPDATE login SET otp_expires_at = otp_expires_at - ${String(7 * 86400 + 60)} WHERE sign_in = ${q(p.number)}`,
  )
  await uiSignIn(page, p.number, otp.password)
  await expect(page.getByRole('alert')).toContainText(EXPIRED)

  const own = await patientWithLogin(desk)
  const [{ id } = { id: 0 }] = sql(`SELECT ${loginId(own.number)} AS id`)
  await uiSignIn(page, own.number, own.password)
  await expect(page).toHaveURL(/\/portal\/$/)
  const reissue = await desk.post(`/staff/logins/${String(id)}/password/`, {
    checked: 'yes',
    form_token: crypto.randomUUID(),
  })
  expect(reissue.status()).toBe(200)
  expect(await reissue.text()).toContain('data-otp=""')
  // The open session is signed out on its next request, and the old password is useless.
  await page.goto('/portal/')
  await expect(page).toHaveURL(/\/sign-in\/$/)
  await uiSignIn(page, own.number, own.password)
  await expect(page.getByRole('alert')).toContainText(WRONG)
  await desk.close()
  await own.actor.close()
})

test('BA-40, R51: two sign-ins with one one-time password at once give one session', async () => {
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new' })
  const otp = must(p.otp, 'a one-time password')
  const two = await Promise.all([Actor.make(), Actor.make()])
  const answers = await Promise.all(two.map((a) => a.signIn(p.number, otp.password)))
  expect(answers.map((a) => a.status()).sort()).toEqual([303, 401])
  await Promise.all([desk, ...two].map((a) => a.close()))
})

// ---------- Changing the password (BA-42) ----------

test('BA-42: a patient password of 7 characters is refused and 8 accepted; another session of the login is signed out', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await uiSignIn(page, p.number, p.password)
  await expect(page).toHaveURL(/\/portal\/$/)
  await openMenu(page)
  await page.getByRole('link', { name: 'تغییر رمز' }).click()
  const change = async (current: string, next: string) => {
    await page.getByLabel('رمز فعلی').fill(current)
    await page.getByLabel('رمز تازه', { exact: true }).fill(next)
    await page.getByLabel('تکرار رمز تازه').fill(next)
    await page.getByRole('button', { name: 'ثبت رمز تازه' }).click()
  }
  const newField = page.getByLabel('رمز تازه', { exact: true })
  await change(p.password, 'kite-9f')
  await expect(newField).toHaveAttribute('aria-invalid', 'true')
  await change('not-the-password', 'kite-9fz')
  await expect(page.getByLabel('رمز فعلی')).toHaveAttribute('aria-invalid', 'true')
  await change(p.password, 'kite-9fz')
  await expect(page).toHaveURL(/\/portal\/#done$/)
  await expect(page.getByRole('status').filter({ hasText: 'رمز تازهٔ شما ثبت شد' })).toBeVisible()
  const other = await p.actor.get('/portal/')
  expect(other.status()).toBe(303)
  expect(other.headers().location).toBe('/sign-in/')
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-42, BA-103: a staff password of 7 characters is refused and 8 accepted; the one-time password and the email are refused', async () => {
  const made = await newStaffOtp('assistant')
  const staff = await Actor.signedIn(made.email, made.password)
  const set = (next: string) => staff.post('/password/', { new: next, again: next })
  for (const refused of [
    'kite-9f',
    'abcdefghijkl',
    made.password,
    made.email,
    made.email.toUpperCase(),
  ]) {
    expect((await set(refused)).status(), refused).toBe(422)
  }
  expect((await set('kite-9fz')).status()).toBe(303)
  await staff.close()
})

// ---------- Lockout and sessions (BA-44) ----------

test('BA-44, cr-8-sit1-pen-01: 5 wrong passwords lock a login for that client, and an unknown login answers the same', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  for (const [user, password] of [
    [p.number, p.password],
    [`${word()}@example.com`, 'anything-at-all'],
  ] as const) {
    await page.context().clearCookies()
    for (let i = 0; i < 5; i += 1) {
      await uiSignIn(page, user, 'not-the-password')
      await expect(page.getByRole('alert')).toContainText(WRONG)
    }
    await uiSignIn(page, user, password)
    await expect(page.getByRole('alert')).toContainText(LOCKED)
    await expect(page).toHaveURL(/\/sign-in\/$/)
  }
  // Typed in Persian digits it is still the same login, still locked from this client.
  await uiSignIn(page, faDigits(p.number), p.password)
  await expect(page.getByRole('alert')).toContainText(LOCKED)
  // Another client is not locked.
  const elsewhere = await Actor.make()
  expect((await elsewhere.signIn(p.number, p.password)).status()).toBe(303)
  await Promise.all([desk, elsewhere, p.actor].map((a) => a.close()))
})

test('BA-44, cr-8-sit1-pen-01: 20 wrong passwords in an hour from many clients pause a real and an unknown login alike', async () => {
  const mine = await newStaff('assistant')
  const answers: number[][] = []
  for (const user of [mine.email, `${word()}@example.com`]) {
    const seen: number[] = []
    for (let i = 0; i < 21; i += 1) {
      const from = await Actor.make()
      seen.push((await from.signIn(user, 'not-the-password')).status())
      await from.close()
    }
    answers.push(seen)
  }
  expect(answers[0]).toEqual([...Array<number>(20).fill(401), 429])
  expect(answers[1]).toEqual(answers[0])
  await mine.actor.close()
})

test('BA-44: an idle patient session ends after 30 minutes, a staff one after 2 hours, any after 12 hours', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const s = await newStaff('doctor')
  const age = (signIn: string, column: 'last_seen_at' | 'created_at', seconds: number) =>
    sql(
      `UPDATE session SET ${column} = ${column} - ${String(seconds)} WHERE account_id = ${loginId(signIn)}`,
    )

  age(p.number, 'last_seen_at', 29 * 60)
  expect((await p.actor.get('/portal/')).status()).toBe(200)
  age(s.email, 'last_seen_at', 119 * 60)
  expect((await s.actor.get('/staff/day/')).status()).toBe(200)

  age(s.email, 'last_seen_at', 121 * 60)
  expect((await s.actor.get('/staff/day/')).status()).toBe(303)

  await uiSignIn(page, p.number, p.password)
  await expect(page).toHaveURL(/\/portal\/$/)
  age(p.number, 'last_seen_at', 31 * 60)
  await page.reload()
  await expect(page).toHaveURL(/\/sign-in\/$/)
  await expect(page.getByRole('status').filter({ hasText: ENDED })).toBeVisible()

  const long = await Actor.signedIn(s.email, s.password)
  age(s.email, 'created_at', 12 * 3600 + 1)
  expect((await long.get('/staff/day/')).status()).toBe(303)
  await Promise.all([desk, p.actor, s.actor, long].map((a) => a.close()))
})

for (const view of VIEWS) {
  test(`BA-44, DS-58 (${view.name}): two minutes before the idle limit a dialog offers to continue; Escape keeps the session and returns focus`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await uiSignIn(page, p.number, p.password)
    await expect(page).toHaveURL(/\/portal\/$/)
    await page.clock.install()
    await page.goto('/portal/')
    await openMenu(page)
    const link = page.getByRole('link', { name: 'تغییر رمز' })
    await link.focus()
    const dialog = page.getByRole('alertdialog')
    await page.clock.fastForward(27 * 60 * 1000)
    await expect(dialog).toHaveCount(0)
    await page.clock.fastForward(61 * 1000)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'ادامه می‌دهم' })).toBeFocused()
    const kept = page.waitForResponse((r) => r.url().endsWith('/session/keep/'))
    await page.keyboard.press('Escape')
    expect((await kept).status()).toBe(204)
    await expect(dialog).toHaveCount(0)
    await expect(link).toBeFocused()
    await Promise.all([desk.close(), p.actor.close()])
  })
}

test('BA-44: with script off a portal page can still sign out', async ({ browser }) => {
  const context = await browser.newContext({
    ...visitor(),
    javaScriptEnabled: false,
    viewport: PHONE_VIEW,
  })
  const page = await context.newPage()
  await uiSignIn(page, SEEDED.mother, SEED_PASSWORD)
  await signOutFromMenu(page, 'خروج')
  await expect(page).toHaveURL(/\/sign-in\/$/)
  await page.goto('/portal/')
  await expect(page).toHaveURL(/\/sign-in\/$/)
  await context.close()
})

test('design state A11: signing in without a connection stays on the page and says so', async ({
  page,
  context,
}) => {
  await page.setViewportSize(DESKTOP_VIEW)
  await page.goto('/sign-in/')
  await page.getByLabel('شمارهٔ پرونده یا ایمیل').fill(SEEDED.mother)
  await page.getByLabel('رمز', { exact: true }).fill('not-the-password')
  await context.setOffline(true)
  await page.getByRole('button', { name: 'ورود', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('به اینترنت وصل نیستید')
  await expect(page.getByLabel('شمارهٔ پرونده یا ایمیل')).toHaveValue(SEEDED.mother)
  await context.setOffline(false)
})

// ---------- Staff logins and staff-issued passwords (BA-45, BA-43) ----------

test('BA-45: the admin makes a doctor login with the title optometrist, which gets a one-time password and a calendar; disabled, it cannot sign in', async () => {
  const made = await newStaffOtp('doctor', { title: 'optometrist' })
  expect(made.password).toMatch(/^[^0O1lI]{10}$/)
  const own = await firstSignIn(made.email, made.password)
  const [row] = sql(
    `SELECT l.id AS id, d.title AS title FROM login l JOIN doctor d ON d.login_id = l.id WHERE l.sign_in = ${q(made.email)}`,
  )
  expect(row?.title).toBe('optometrist')
  const boss = await admin()
  const off = await boss.post(`/staff/admin/users/${String(row?.id)}/disable/`)
  expect(off.status()).toBe(303)
  expect((await own.actor.get('/staff/day/')).status(), 'the open session').toBe(303)
  const again = await Actor.make()
  expect((await again.signIn(made.email, own.password)).status()).toBe(401)
  // The admin cannot disable their own login, so one active admin always stays.
  const [self] = sql(`SELECT ${loginId(SEEDED.admin)} AS id`)
  const refused = await boss.post(`/staff/admin/users/${String(self?.id)}/disable/`)
  expect(refused.status()).toBeGreaterThanOrEqual(400)
  expect(sql(`SELECT status FROM login WHERE sign_in = ${q(SEEDED.admin)}`)).toEqual([
    { status: 'active' },
  ])
  await Promise.all([boss, again, own.actor].map((a) => a.close()))
})

test('BA-45, BA-46: only the admin can make a staff login', async () => {
  const desk = await assistant()
  const patient = await patientWithLogin(desk)
  const doc = await newStaff('doctor')
  for (const actor of [desk, doc.actor, patient.actor]) {
    const email = `${word()}@example.com`
    const answer = await actor.post('/staff/admin/users/new/', {
      role: 'admin',
      name_fa: 'Sample',
      name_en: 'Sample',
      email,
    })
    expect(answer.status()).toBe(403)
    expect(sql(`SELECT id FROM login WHERE sign_in = ${q(email)}`)).toEqual([])
  }
  await Promise.all([desk, doc.actor, patient.actor].map((a) => a.close()))
})

test('BA-43: an assistant issues a new one-time password only after the check tick, and never to a staff login; each issue is audited with the issuer', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const s = await newStaff('doctor')
  const [patientLogin] = sql(`SELECT ${loginId(p.number)} AS id`)
  const [staffLogin] = sql(`SELECT ${loginId(s.email)} AS id`)
  const issue = (actor: Actor, id: unknown, form: Record<string, string>) =>
    actor.post(`/staff/logins/${String(id)}/password/`, form)
  const hashOf = (signIn: string) =>
    sql(`SELECT password_hash FROM login WHERE sign_in = ${q(signIn)}`)[0]?.password_hash

  const before = hashOf(p.number)
  expect((await issue(desk, patientLogin?.id, {})).status()).toBe(422)
  expect(hashOf(p.number)).toBe(before)

  const staffBefore = hashOf(s.email)
  expect(
    (
      await issue(desk, staffLogin?.id, { checked: 'yes', form_token: crypto.randomUUID() })
    ).status(),
  ).toBe(403)
  expect(hashOf(s.email)).toBe(staffBefore)

  expect(
    (
      await issue(desk, patientLogin?.id, { checked: 'yes', form_token: crypto.randomUUID() })
    ).status(),
  ).toBe(200)
  expect(hashOf(p.number)).not.toBe(before)
  const boss = await admin()
  expect(
    (
      await issue(boss, staffLogin?.id, { checked: 'yes', form_token: crypto.randomUUID() })
    ).status(),
  ).toBe(200)
  expect(hashOf(s.email)).not.toBe(staffBefore)

  const issuers = sql(
    `SELECT l.sign_in AS who FROM audit a JOIN login l ON l.id = a.actor WHERE a.action = 'otp_issue' AND a.target_login IN (${String(patientLogin?.id)}, ${String(staffLogin?.id)}) ORDER BY a.id`,
  )
  expect(issuers).toEqual([{ who: SEEDED.assistant }, { who: SEEDED.admin }])
  await Promise.all([desk, boss, p.actor, s.actor].map((a) => a.close()))
})
