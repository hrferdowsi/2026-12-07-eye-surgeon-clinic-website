// cr-11-T143: the sheet with a one-time password (R51a, BA-142), from each of the five moments,
// printed to PDF. Every test makes its own records and logins; the seeded staff are only signed in
// to. The words on paper are read from the PDF itself (cr11-support.ts, "A page on paper").
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  doctor,
  faDigits,
  loginIdOf,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { printed } from './cr11-support.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  // The print button opens the browser's dialog, which a headless browser has none of: count it.
  await page.addInitScript(() => {
    const w = window as unknown as { prints: number }
    w.prints = 0
    window.print = () => {
      w.prints += 1
    }
  })
})

type Lang = 'fa' | 'en'
const pre = (lang: Lang) => (lang === 'fa' ? '' : '/en')

const W = {
  en: {
    print: 'Print the sign-in slip',
    first: 'First name',
    last: 'Last name',
    mobileGroup: 'Mobile number',
    number: 'Number',
    email: 'Email',
    consent: 'I agree to my details being kept in this way.',
    signUp: 'Create the account',
    newRecord: 'Create a new record',
    saveRecord: 'Create the record',
    issue: 'New one-time password',
    issueDo: 'Make a one-time password',
    ownLogin: 'Make an account for the patient',
    usersSearch: 'Name, number or email',
    show: 'Show',
    staffPassword: 'New password',
    names: [
      'First name in Persian',
      'Last name in Persian',
      'First name in English',
      'Last name in English',
    ],
    assistantRole: 'Assistant',
    createStaff: 'Create the account and show the one-time password',
  },
  fa: {
    print: 'چاپ برگهٔ ورود',
    first: 'نام',
    last: 'نام خانوادگی',
    mobileGroup: 'شمارهٔ موبایل',
    number: 'شماره',
    email: 'ایمیل',
    consent: 'با این شیوهٔ نگهداری اطلاعاتم موافقم.',
    signUp: 'ساختن حساب',
    newRecord: 'ساختن پروندهٔ تازه',
    saveRecord: 'ساختن پرونده',
    issue: 'رمز یک‌بارمصرف تازه',
    issueDo: 'ساختن رمز یک‌بارمصرف',
    ownLogin: 'ساختن حساب برای خود بیمار',
    usersSearch: 'نام، شماره یا ایمیل',
    show: 'نمایش',
    staffPassword: 'رمز تازه',
    names: ['نام', 'نام خانوادگی', 'نام به انگلیسی', 'نام خانوادگی به انگلیسی'],
    assistantRole: 'منشی',
    createStaff: 'ساختن حساب و نشان دادن رمز یک‌بارمصرف',
  },
} as const

/** What the sheet says in each language, whoever it is for (R51a). */
const SHEET = [
  'برگهٔ ورود',
  'رمز یک‌بارمصرف',
  'این رمز یک بار کار می‌کند',
  'Sign-in slip',
  'One-time password',
  'This password works once. At your first sign-in, choose one that only you know.',
  'Until then, anyone who has this slip can sign in with it. Keep it safe.',
  'tear this slip up.',
]

/** Who the page was made for: what must be on the sheet and what must not. */
interface Holder {
  /** The sign-in number; null for a staff login, whose sheet does not give the email. */
  number: string | null
  signIn: string
  never: string[]
  /** The login's id, for the date the password stops working. */
  login: () => number
}

/** The page that has just been answered with a one-time password: the sheet, the button, and the
 *  password gone on reload and on going back. */
async function sheet(page: Page, lang: Lang, who: Holder) {
  const t = W[lang]
  const password = (await page.locator('dd[data-otp]').innerText()).trim()
  expect(password, 'ten characters without a space').toMatch(/^[^\s0O1lI]{10}$/)
  const url = page.url()
  expect(url).not.toContain(password)
  if (who.number !== null) expect(url).not.toContain(who.number)

  const button = page.getByRole('button', { name: t.print, exact: true })
  await button.click()
  expect(await page.evaluate(() => (window as unknown as { prints: number }).prints)).toBe(1)

  // What prints: the page as the print style sheet lays it out, and the PDF made from it.
  const paper = await printed(page)
  expect(paper.pages, 'one page').toBe(1)
  expect(paper.a4).toBe(true)
  await page.emulateMedia({ media: 'print' })
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
  await page.emulateMedia({ media: null })
  for (const words of SHEET) expect(text, 'on the sheet').toContain(words)
  // The Latin words are also read back from the PDF itself. Persian is shaped glyph by glyph and
  // cannot be read back reliably from every font, so of it only two words are.
  const on = (words: string) => {
    expect(paper.has(words), `in the PDF: ${words}`).toBe(true)
  }
  for (const words of ['ورود', 'بارمصرف', ...SHEET.filter((w) => /^[ -~]+$/.test(w))]) on(words)
  for (const address of ['drferdousi.com/sign-in', 'drferdousi.com/en/sign-in', password]) {
    expect(text, 'on the sheet').toContain(address)
    on(address)
  }
  if (who.number !== null) {
    expect(text).toContain(who.number)
    expect(text).toContain(faDigits(who.number))
    on(who.number)
  }
  const expires = Number(
    must(
      sql(`SELECT otp_expires_at AS at FROM login WHERE id = ${String(who.login())}`)[0],
      'login',
    ).at,
  )
  const day = (locale: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tehran', ...options }).format(expires * 1000)
  const english = `${day('en-GB', { day: 'numeric', month: 'long' })} ${day('en-GB', { year: 'numeric' })}`
  expect(text, 'the day it stops working').toContain(english)
  on(english)
  expect(text).toContain(`${day('fa-IR', { day: 'numeric' })} ${day('fa-IR', { month: 'long' })}`)
  // The office's phone: the number the site's own pages ring.
  const home = await (await page.request.get('/en/')).text()
  const office = must(/href="tel:(\+?\d+)"/.exec(home)?.[1], 'the office phone').slice(-4)
  expect(text).toContain(office)
  expect(text).toContain(faDigits(office))
  on(office)
  for (const words of who.never) {
    expect(text, 'not on the sheet').not.toContain(words)
    expect(paper.has(words), `not in the PDF: ${words}`).toBe(false)
  }

  // Reload, then away and back: the password is shown and printed no more.
  const gone = async (how: string) => {
    await expect(page.locator('[data-otp]'), how).toHaveCount(0)
    expect(await page.content(), how).not.toContain(password)
    await expect(page.getByRole('button', { name: t.print }), how).toHaveCount(0)
  }
  const hash = () =>
    sql(`SELECT password_hash FROM login WHERE id = ${String(who.login())}`)[0]?.password_hash
  const before = hash()
  await page.reload()
  await gone('after a reload')
  expect(hash(), 'a reload makes no new password').toBe(before)
  await page.goto(`${pre(lang)}/`)
  // Going back to a sent form can end in the browser's own error page, which holds nothing either.
  await page.goBack().catch(() => null)
  await gone('after going back')
  expect(hash(), 'going back makes no new password').toBe(before)

  // What is on the paper signs in, and once.
  const first = await Actor.make()
  const entered = await first.signIn(who.signIn, password)
  expect([entered.status(), entered.headers().location], 'the first sign-in').toEqual([
    303,
    '/password/',
  ])
  const second = await Actor.make()
  expect((await second.signIn(who.signIn, password)).status(), 'a second sign-in').not.toBe(303)
  await Promise.all([first.close(), second.close()])
}

async function signedInStaff(page: Page, lang: Lang, user: string) {
  await uiSignIn(page, user, SEED_PASSWORD, pre(lang))
  await expect(page).toHaveURL(new RegExp(`${pre(lang)}/staff/`))
}

// ---------- The five moments ----------

async function signUp(page: Page, lang: Lang): Promise<Holder> {
  const t = W[lang]
  const last = word()
  const tel = mobile()
  const email = `${word()}@example.com`
  await page.goto(`${pre(lang)}/sign-up/`)
  const main = page.getByRole('main')
  await main.getByRole('textbox', { name: t.first, exact: true }).fill('Sample')
  await main.getByRole('textbox', { name: t.last, exact: true }).fill(last)
  await main
    .getByRole('group', { name: t.mobileGroup })
    .getByRole('textbox', { name: t.number, exact: true })
    .fill(tel)
  await main.getByRole('textbox', { name: t.email }).fill(email)
  await main.getByLabel(t.consent).check()
  await main.getByRole('button', { name: t.signUp, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  const made = () =>
    must(
      sql(
        `SELECT n.number FROM patient p JOIN issued_number n ON n.patient_id = p.id WHERE p.last_name = ${q(last)}`,
      )[0],
      'the new record',
    )
  const number = String(made().number)
  return {
    number,
    signIn: number,
    never: [last, email, tel.slice(1)],
    login: () => loginIdOf(number),
  }
}

async function atCheckIn(page: Page, lang: Lang): Promise<Holder> {
  const t = W[lang]
  const last = word()
  const booking = await officeBooking(`Sample ${last}`)
  await signedInStaff(page, lang, SEEDED.assistant)
  await page.goto(`${pre(lang)}/staff/bookings/${String(booking.id)}/link/`)
  await page.getByRole('button', { name: t.newRecord, exact: true }).click()
  await page.getByRole('button', { name: t.saveRecord, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  const number = String(
    must(
      sql(
        `SELECT n.number FROM booking b JOIN issued_number n ON n.patient_id = b.patient_id WHERE b.id = ${String(booking.id)}`,
      )[0],
      'the record of the visit',
    ).number,
  )
  return {
    number,
    signIn: number,
    never: [last, booking.tel.slice(1)],
    login: () => loginIdOf(number),
  }
}

async function newForPatient(page: Page, lang: Lang, who: string): Promise<Holder> {
  const t = W[lang]
  const desk = await assistant()
  const email = `${word()}@example.com`
  const p = await patientWithLogin(desk)
  sql(`UPDATE patient SET email = ${q(email)} WHERE id = ${String(p.id)}`)
  await desk.close()
  await signedInStaff(page, lang, who)
  await page.goto(`${pre(lang)}/staff/patients/${String(p.id)}/links/`)
  const account = page
    .getByRole('main')
    .getByRole('listitem')
    .filter({ has: page.locator('summary') })
  await account.locator('summary').filter({ hasText: t.issue }).click()
  await account.getByRole('checkbox').check()
  await account.getByRole('button', { name: t.issueDo, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  return {
    number: p.number,
    signIn: p.number,
    never: [p.last, email, p.tel.slice(1)],
    login: () => loginIdOf(p.number),
  }
}

async function ownForChild(page: Page, lang: Lang, who: string): Promise<Holder> {
  const t = W[lang]
  const desk = await assistant()
  const mother = await patientWithLogin(desk)
  const child = await newPatient(desk)
  const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: mother.number,
    rel: 'mother',
  })
  expect(linked.status()).toBe(303)
  await desk.close()
  await signedInStaff(page, lang, who)
  await page.goto(`${pre(lang)}/staff/patients/${String(child.id)}/links/`)
  await page.getByRole('button', { name: t.ownLogin, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  return {
    number: child.number,
    signIn: child.number,
    never: [child.last, mother.last, child.tel.slice(1)],
    login: () => loginIdOf(child.number),
  }
}

async function newStaffLogin(page: Page, lang: Lang): Promise<Holder> {
  const t = W[lang]
  const name = word()
  const email = `${word()}@example.com`
  await signedInStaff(page, lang, SEEDED.admin)
  await page.goto(`${pre(lang)}/staff/admin/users/new/`)
  const main = page.getByRole('main')
  // The names are Persian letters in the Persian pair and Latin ones in the English pair.
  const persian = 'نمونه'
  const values = [persian, persian, 'Sample', name]
  for (const [i, label] of t.names.entries())
    await main.getByRole('textbox', { name: label, exact: true }).fill(values[i] ?? '')
  await main.getByRole('radio', { name: t.assistantRole, exact: true }).check()
  await main.getByRole('textbox', { name: t.email }).fill(email)
  await main.getByRole('button', { name: t.createStaff, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  return {
    number: null,
    signIn: email,
    never: [email, name, 'Assistant', 'منشی'],
    login: () => loginIdOf(email),
  }
}

async function newForStaff(page: Page, lang: Lang): Promise<Holder> {
  const t = W[lang]
  const staff = await newStaff('doctor')
  await staff.actor.close()
  await signedInStaff(page, lang, SEEDED.admin)
  await page.goto(`${pre(lang)}/staff/admin/users/`)
  await page.getByLabel(t.usersSearch).fill(staff.email)
  await page.getByRole('button', { name: t.show, exact: true }).click()
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader') })
  await expect(row).toHaveCount(1)
  await row.locator('summary').filter({ hasText: t.staffPassword }).click()
  await row.getByRole('checkbox').check()
  await row.getByRole('button', { name: t.issueDo, exact: true }).click()
  await expect(page.locator('dd[data-otp]')).toBeVisible()
  return {
    number: null,
    signIn: staff.email,
    never: [staff.email, staff.name, 'Doctor', 'دکتر نمونه'],
    login: () => loginIdOf(staff.email),
  }
}

const MOMENTS: [string, (page: Page, lang: Lang) => Promise<Holder>][] = [
  ['a patient who signs up', signUp],
  ['a login made at check-in', atCheckIn],
  [
    'a new password for a patient, by the assistant',
    (p, l) => newForPatient(p, l, SEEDED.assistant),
  ],
  ['a new password for a patient, by the admin', (p, l) => newForPatient(p, l, SEEDED.admin)],
  ["a child's own login", (p, l) => ownForChild(p, l, SEEDED.assistant)],
  ['a new staff login', newStaffLogin],
  ['a new password for a staff login', newForStaff],
]

for (const [said, moment] of MOMENTS) {
  for (const [lang, view] of [
    ['fa', PHONE_VIEW],
    ['en', DESKTOP_VIEW],
  ] as const) {
    test(`BA-142, R51a (${lang}, ${String(view.width)} px): ${said}: one sheet with the number, password, date and office phone and nobody's name; gone on reload and back; signs in once`, async ({
      page,
    }) => {
      await page.setViewportSize(view)
      const who = await moment(page, lang)
      await sheet(page, lang, who)
    })
  }
}

// ---------- Without script, and who is offered nothing ----------

test.describe('without script', () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of ['fa', 'en'] as const) {
    test(`BA-142 (${lang}): with JavaScript off there is no print button, and the password can still be read`, async ({
      page,
    }) => {
      for (const moment of [signUp, newStaffLogin]) {
        await moment(page, lang)
        await expect(page.locator('dd[data-otp]')).toBeVisible()
        await expect(page.locator('dd[data-otp]')).toHaveText(/^\S{10}$/)
        await expect(page.getByRole('button', { name: W[lang].print })).toHaveCount(0)
        await page.context().clearCookies()
      }
    })
  }
})

test('BA-142, R51a: no doctor or patient page offers to issue or print a password for someone else, and a direct request is refused', async ({
  page,
}) => {
  const desk = await assistant()
  const mother = await patientWithLogin(desk)
  const child = await newPatient(desk)
  await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: mother.number,
    rel: 'mother',
  })
  await desk.close()
  const offered = async (path: string) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const name of [W.en.issue, W.en.issueDo, W.en.ownLogin, W.en.print])
      await expect(page.getByText(name, { exact: true }), `${path}: ${name}`).toHaveCount(0)
  }

  await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  for (const id of [mother.id, child.id]) await offered(`/en/staff/patients/${String(id)}/links/`)
  await page.context().clearCookies()
  await uiSignIn(page, mother.number, mother.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  for (const path of ['/en/portal/', '/en/portal/details/', '/en/portal/add/']) await offered(path)

  const hash = () =>
    sql(`SELECT password_hash FROM login WHERE id = ${String(loginIdOf(mother.number))}`)[0]
      ?.password_hash
  const before = hash()
  const doc = await doctor()
  for (const who of [doc, mother.actor]) {
    const issue = await who.post(`/staff/logins/${String(loginIdOf(mother.number))}/password/`, {
      checked: 'yes',
      form_token: word() + word(),
    })
    expect(issue.status()).toBe(403)
    const own = await who.post(`/staff/patients/${String(child.id)}/links/`, {
      op: 'own_login',
      form_token: word() + word(),
    })
    expect(own.status()).toBe(403)
  }
  expect(hash()).toBe(before)
  await Promise.all([doc.close(), mother.actor.close()])
})
