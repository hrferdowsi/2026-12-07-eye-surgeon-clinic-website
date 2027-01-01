// cr-11-T71: one email for a patient and their own account (R104, R105; BA-114 a to g, BA-115)
// and names written in Arabic or Persian spelling (R2b, R61, R62; BA-116), through the browser as
// admin, assistant, doctor and patient. Every test makes its own records and logins; the seeded
// staff logins only sign in. No test depends on another's booking. Sign-in is always tried on the
// sign-in page, each time as a new visitor. The differing pair of BA-114 (c) is the state of a
// record that existed before the rule, so it is written to the database; the migration itself
// (BA-114 h) is the Worker suite's (backend/worker/test/migration-0015.test.ts).
import { expect, test, type Browser, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  Actor,
  assistant,
  clientAddress,
  firstSignIn,
  guestBooking,
  handBackSearches,
  latinDigits,
  mobile,
  newPatient,
  patientByLast,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const L = {
  fa: {
    prefix: '',
    email: 'ایمیل',
    recordEmail: 'ایمیل پرونده',
    accountEmail: 'ایمیل حساب',
    address: 'نشانی',
    edit: 'اصلاح مشخصات',
    save: 'ثبت اصلاح',
    both: 'استفاده از این برای هر دو',
    set: 'این ایمیل برای پرونده و حساب ثبت شد.',
    recordOnly: 'حساب دیگری این ایمیل را دارد؛ برای همین فقط در پرونده ثبت شد.',
    notRecorded: 'ثبت نشده',
    noEmail: 'ایمیل: ثبت نشده',
    emailLine: 'ایمیل:',
    change: 'فرستادن درخواست',
    approve: 'تأیید: مشخصات تغییر کند',
    openIt: /همین بیمار است: باز کردن پرونده/,
    openAndAdd: 'باز کردن پرونده و افزودن ایمیل',
    added: 'ایمیل به پرونده افزوده شد.',
    similar: /بیماری با مشخصات مشابه هست/,
    first: 'نام',
    last: 'نام خانوادگی',
    mobile: 'شمارهٔ موبایل',
    number: 'شماره',
    submit: 'ساختن پرونده',
    link: /همین بیمار است: (پذیرش|وصل به پرونده)/,
    findLabel: 'جست‌وجوی بیمار',
    search: 'جست‌وجو',
  },
  en: {
    prefix: '/en',
    email: 'Email',
    recordEmail: 'Record email',
    accountEmail: 'Account email',
    address: 'Address',
    edit: 'Edit details',
    save: 'Save changes',
    both: 'Use this for both',
    set: 'This email is now on the record and the account.',
    recordOnly: 'Another account already uses this email, so it is saved on the record only.',
    notRecorded: 'Not recorded',
    noEmail: 'Email: not recorded',
    emailLine: 'Email:',
    change: 'Send the request',
    approve: 'Approve: change the details',
    openIt: /It is this patient: open the record/,
    openAndAdd: 'Open the record and add the email',
    added: 'The email is added to the record.',
    similar: /similar details already exists/,
    first: 'First name',
    last: 'Last name',
    mobile: 'Mobile number',
    number: 'Number',
    submit: 'Create the record',
    link: /It is this patient: (check in|link)/,
    findLabel: 'Find a patient',
    search: 'Search',
  },
} as const
type Lang = keyof typeof L
const LANGS: Lang[] = ['fa', 'en']

const mailbox = () => `${word()}@example.com`

const recordEmail = (id: number) =>
  String(sql(`SELECT coalesce(email, '') AS e FROM patient WHERE id = ${String(id)}`)[0]?.e)
const loginOf = (signIn: string) =>
  must(
    sql(
      `SELECT coalesce(email, '') AS email, password_hash FROM login WHERE sign_in = ${q(signIn)}`,
    )[0],
    'the login',
  )
const emailsOf = (id: number, signIn: string, record: string | null, account: string | null) => {
  const v = (x: string | null) => (x === null ? 'NULL' : q(x))
  sql(`UPDATE patient SET email = ${v(record)} WHERE id = ${String(id)}`)
  sql(`UPDATE login SET email = ${v(account)} WHERE sign_in = ${q(signIn)}`)
}

/** A patient with a login and its own password, made at the desk with any fields of the form. */
async function withLogin(fields: Record<string, string> = {}) {
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new', ...fields })
  const own = await firstSignIn(p.number, must(p.otp, 'a one-time password').password)
  await desk.close()
  await own.actor.close()
  return { ...p, password: own.password }
}

async function plain(fields: Record<string, string> = {}) {
  const desk = await assistant()
  const p = await newPatient(desk, fields)
  await desk.close()
  return p
}

async function openRecord(page: Page, lang: Lang, id: number, user = SEEDED.assistant) {
  const { prefix } = L[lang]
  await uiSignIn(page, user, SEED_PASSWORD, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/$`))
  await page.goto(`${prefix}/staff/patients/${String(id)}/details/`)
}

const term = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${name}$`) })
const fact = (page: Page, name: string) => term(page, name).locator('xpath=following-sibling::*[1]')

/** Signs in on the sign-in page as a new visitor; true when it lets the person in. */
async function signsIn(browser: Browser, user: string, password: string): Promise<boolean> {
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  await uiSignIn(page, user, password, '/en')
  // Either the person is taken away from the form, or the form says why not.
  await expect
    .poll(
      async () => !page.url().endsWith('/sign-in/') || (await page.getByRole('alert').count()) > 0,
    )
    .toBe(true)
  const ok = !page.url().endsWith('/sign-in/')
  await context.close()
  return ok
}

/** Changes the record's email (or address) with the correction form, and waits for the answer. */
async function correct(page: Page, lang: Lang, label: string, value: string) {
  const t = L[lang]
  await page.getByRole('main').getByText(t.edit, { exact: true }).click()
  await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByRole('button', { name: t.save, exact: true }).click()
  await expect(page.getByRole('button', { name: t.save, exact: true })).toBeHidden()
}

// ---------- BA-114 ----------

for (const lang of LANGS) {
  const t = L[lang]
  test(`BA-114 (a) (${lang}): an account with an email, linked as "self" to a record without one, fills it, and the record shows one email`, async ({
    page,
    browser,
  }) => {
    const email = mailbox()
    const donor = await withLogin({ email })
    const target = await plain()
    // The links page offers no "self" (design staff.fa.html#link), so the link is sent directly.
    const desk = await assistant()
    const links = (id: number) => `/staff/patients/${String(id)}/links/`
    const loginId = Number(sql(`SELECT id FROM login WHERE sign_in = ${q(donor.number)}`)[0]?.id)
    expect(
      (await desk.post(links(donor.id), { op: 'remove', login: String(loginId) })).status(),
    ).toBe(303)
    expect(recordEmail(target.id)).toBe('')
    expect(
      (await desk.post(links(target.id), { op: 'add', login: donor.number, rel: 'self' })).status(),
    ).toBe(303)
    await desk.close()

    await openRecord(page, lang, target.id)
    await expect(fact(page, t.email)).toContainText(email)
    await expect(term(page, t.recordEmail)).toHaveCount(0)
    await expect(term(page, t.accountEmail)).toHaveCount(0)
    expect(await signsIn(browser, email, donor.password)).toBe(true)
  })

  test(`BA-114 (b) (${lang}): a record with an email given its own account signs in with that email`, async ({
    page,
    browser,
  }) => {
    const email = mailbox()
    const p = await plain({ email })
    await openRecord(page, lang, p.id)
    await page.goto(`${t.prefix}/staff/patients/${String(p.id)}/links/`)
    await page
      .getByRole('button', {
        name: lang === 'fa' ? 'ساختن حساب برای خود بیمار' : 'Make an account for the patient',
      })
      .click()
    const password = latinDigits(await page.locator('[data-otp]').first().innerText()).replace(
      /\s/g,
      '',
    )
    expect(loginOf(p.number).email).toBe(email)
    expect(await signsIn(browser, email, password)).toBe(true)
  })

  for (const view of VIEWS) {
    test(`BA-114 (c) (${lang}, ${view.name}): two different emails stand labelled and only the account's signs in; "use this for both" moves the sign-in, with the same password and number`, async ({
      page,
      browser,
    }) => {
      await page.setViewportSize(view.viewport)
      const p = await withLogin()
      const [account, record] = [mailbox(), mailbox()]
      emailsOf(p.id, p.number, record, account)
      const hash = loginOf(p.number).password_hash

      await openRecord(page, lang, p.id)
      await expect(fact(page, t.recordEmail)).toContainText(record)
      await expect(fact(page, t.accountEmail)).toContainText(account)
      expect(await signsIn(browser, account, p.password), 'the account email, before').toBe(true)
      expect(await signsIn(browser, record, p.password), 'the record email, before').toBe(false)

      await fact(page, t.recordEmail).getByRole('button', { name: t.both }).click()
      await expect(page.getByText(t.set, { exact: false })).toBeVisible()
      await expect(fact(page, t.email)).toContainText(record)
      await expect(term(page, t.recordEmail)).toHaveCount(0)
      await expect(term(page, t.accountEmail)).toHaveCount(0)
      await expect(page.getByRole('main')).not.toContainText(account)
      expect(await sideways(page)).toBe(0)

      expect(await signsIn(browser, record, p.password), 'the new email').toBe(true)
      expect(await signsIn(browser, account, p.password), 'the old email').toBe(false)
      expect(await signsIn(browser, p.number, p.password), 'the patient number').toBe(true)
      expect(loginOf(p.number).password_hash).toBe(hash)
    })
  }

  test(`BA-114 (d) (${lang}): a changed email changes both and a removed one leaves both empty, and the history names the field, not the address`, async ({
    page,
    browser,
  }) => {
    const old = mailbox()
    const p = await withLogin({ email: old })
    const next = mailbox()
    await openRecord(page, lang, p.id)
    await correct(page, lang, t.email, next)
    await expect(fact(page, t.email)).toContainText(next)
    expect(loginOf(p.number).email).toBe(next)
    expect(await signsIn(browser, next, p.password), 'the new email').toBe(true)
    expect(await signsIn(browser, old, p.password), 'the old email').toBe(false)

    await correct(page, lang, t.email, '')
    await expect(fact(page, t.email)).toHaveText(t.notRecorded)
    expect(recordEmail(p.id)).toBe('')
    expect(loginOf(p.number).email).toBe('')
    expect(await signsIn(browser, next, p.password), 'the removed email').toBe(false)
    expect(await signsIn(browser, p.number, p.password), 'the patient number').toBe(true)

    // (BA-114 h, second sentence) The admin's history of this record.
    const context = await browser.newContext(visitor())
    const boss = await context.newPage()
    await uiSignIn(boss, SEEDED.admin, SEED_PASSWORD, t.prefix)
    await expect(boss).toHaveURL(new RegExp(`${t.prefix}/staff/admin/$`))
    await boss.goto(`${t.prefix}/staff/admin/audit/`)
    await boss
      .getByLabel(lang === 'fa' ? 'شمارهٔ پرونده' : 'Patient number', { exact: true })
      .fill(p.number)
    await boss.getByRole('button', { name: lang === 'fa' ? 'نمایش' : 'Show', exact: true }).click()
    const changed = lang === 'fa' ? 'تغییر مشخصات' : 'Details changed'
    const lines = boss.getByRole('row').filter({ hasText: changed }).filter({ hasText: t.email })
    await expect(lines.first()).toBeVisible()
    const table = boss.getByRole('table')
    await expect(table).not.toContainText(old)
    await expect(table).not.toContainText(next)
    await context.close()
  })

  test(`BA-114 (d) (${lang}): changing only the address leaves the account's email as it was`, async ({
    page,
    browser,
  }) => {
    const p = await withLogin()
    const [account, record] = [mailbox(), mailbox()]
    emailsOf(p.id, p.number, record, account)
    await openRecord(page, lang, p.id)
    const street = `Street ${word()}`
    await correct(page, lang, t.address, street)
    await expect(fact(page, t.address)).toContainText(street)
    expect(loginOf(p.number).email).toBe(account)
    expect(recordEmail(p.id)).toBe(record)
    expect(await signsIn(browser, account, p.password)).toBe(true)
  })

  test(`BA-114 (d) (${lang}): a patient's change request for the email, approved, changes both`, async ({
    page,
    browser,
  }) => {
    const old = mailbox()
    const p = await withLogin({ email: old })
    const next = mailbox()
    await uiSignIn(page, p.number, p.password, t.prefix)
    await expect(page).toHaveURL(new RegExp(`${t.prefix}/portal/$`))
    await page.goto(`${t.prefix}/portal/details/change/`)
    await page.getByRole('textbox', { name: t.email, exact: true }).fill(next)
    await page.getByRole('button', { name: t.change, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${t.prefix}/portal/details/#done$`))
    expect(loginOf(p.number).email, 'nothing changes before the decision').toBe(old)

    const context = await browser.newContext(visitor())
    const desk = await context.newPage()
    await uiSignIn(desk, SEEDED.assistant, SEED_PASSWORD, t.prefix)
    await expect(desk).toHaveURL(new RegExp(`${t.prefix}/staff/$`))
    await desk.goto(`${t.prefix}/staff/change-requests/`)
    const card = desk.getByRole('region', { name: new RegExp(p.last) }).first()
    await card.getByRole('button', { name: t.approve }).click()
    await expect(desk.getByRole('region', { name: new RegExp(p.last) })).toHaveCount(0)
    await context.close()

    expect(recordEmail(p.id)).toBe(next)
    expect(loginOf(p.number).email).toBe(next)
    expect(await signsIn(browser, next, p.password), 'the new email').toBe(true)
    expect(await signsIn(browser, old, p.password), 'the old email').toBe(false)
  })

  test(`BA-114 (e) (${lang}): an email another account uses is saved on the record only, the account keeps its own, and staff are told why`, async ({
    page,
    browser,
  }) => {
    const taken = mailbox()
    const other = await withLogin({ email: taken })
    const old = mailbox()
    const p = await withLogin({ email: old })
    await openRecord(page, lang, p.id)
    await correct(page, lang, t.email, taken)
    await expect(page.getByText(t.recordOnly, { exact: false }).first()).toBeVisible()
    await expect(fact(page, t.recordEmail)).toContainText(taken)
    await expect(fact(page, t.accountEmail)).toContainText(old)
    expect(loginOf(p.number).email).toBe(old)
    expect(loginOf(other.number).email).toBe(taken)
    expect(await signsIn(browser, old, p.password), 'the email it had').toBe(true)
    expect(await signsIn(browser, taken, p.password), "another account's email").toBe(false)
  })

  test(`BA-114 (f) (${lang}): a mother's email is not on her son's record, and his is not on her account`, async ({
    page,
    browser,
  }) => {
    const hers = mailbox()
    const mother = await withLogin({ email: hers })
    const son = await plain({
      login: 'guardian',
      guardian: mother.number,
      rel: 'mother',
      tel: mother.tel,
    })
    await openRecord(page, lang, son.id)
    await expect(fact(page, t.email)).toHaveText(t.notRecorded)
    const his = mailbox()
    await correct(page, lang, t.email, his)
    await expect(fact(page, t.email)).toContainText(his)
    expect(loginOf(mother.number).email).toBe(hers)
    expect(recordEmail(mother.id)).toBe(hers)
    expect(await signsIn(browser, hers, mother.password), 'her email').toBe(true)
    expect(await signsIn(browser, his, mother.password), 'his email').toBe(false)
  })

  test(`BA-114 (g) (${lang}): a doctor sees both emails and has no control for them, and a direct request is refused`, async ({
    page,
  }) => {
    const p = await withLogin()
    const [account, record] = [mailbox(), mailbox()]
    emailsOf(p.id, p.number, record, account)
    await openRecord(page, lang, p.id, SEEDED.doctor)
    await expect(fact(page, t.recordEmail)).toContainText(record)
    await expect(fact(page, t.accountEmail)).toContainText(account)
    await expect(page.getByRole('button', { name: t.both })).toHaveCount(0)

    const doc = await Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)
    for (const op of ['both', 'add']) {
      const answer = await doc.post(`${t.prefix}/staff/patients/${String(p.id)}/details/email/`, {
        op,
        email: record,
      })
      expect(answer.status(), op).toBe(403)
    }
    await doc.close()
    expect(recordEmail(p.id)).toBe(record)
    expect(loginOf(p.number).email).toBe(account)
  })
}

// ---------- BA-115 ----------

/** The new-record form as an assistant, filled with a name, a phone and an email, and sent. */
async function fillNew(page: Page, lang: Lang, last: string, tel: string, email: string) {
  const t = L[lang]
  await page.goto(`${t.prefix}/staff/patients/new/`)
  await page.getByLabel(t.first, { exact: true }).fill('Sample')
  await page.getByLabel(t.last, { exact: true }).fill(last)
  await page
    .getByRole('group', { name: t.mobile, exact: true })
    .getByLabel(t.number, { exact: true })
    .fill(tel)
  await page.getByLabel(t.email, { exact: true }).fill(email)
  await page.getByRole('button', { name: t.submit, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: t.similar })).toBeVisible()
}

for (const lang of LANGS) {
  const t = L[lang]
  for (const view of VIEWS) {
    test(`BA-115 (${lang}, ${view.name}): the similar page shows each record's email or "no email"; opening changes nothing, and only a record without one offers to add the typed email`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const tel = mobile()
      const without = await plain({ tel })
      const theirs = mailbox()
      const withOne = await plain({ tel, email: theirs })
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, t.prefix)
      await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/$`))
      const typed = mailbox()
      const last = word()
      await fillNew(page, lang, last, tel, typed)
      const bare = page.getByRole('listitem').filter({ hasText: without.last })
      const held = page.getByRole('listitem').filter({ hasText: withOne.last })
      await expect(bare).toContainText(t.noEmail)
      await expect(held).toContainText(theirs)
      await expect(held.getByRole('button', { name: t.openAndAdd })).toHaveCount(0)
      await expect(bare.getByRole('button', { name: t.openAndAdd })).toBeVisible()
      expect(await sideways(page)).toBe(0)

      await bare.getByRole('link', { name: t.openIt }).click()
      await expect(page).toHaveURL(new RegExp(`/staff/patients/${String(without.id)}/details/$`))
      await expect(fact(page, t.email)).toHaveText(t.notRecorded)
      expect(recordEmail(without.id)).toBe('')

      await fillNew(page, lang, last, tel, typed)
      await bare.getByRole('button', { name: t.openAndAdd }).click()
      await expect(page).toHaveURL(new RegExp(`/staff/patients/${String(without.id)}/details/$`))
      await expect(page.getByText(t.added, { exact: true })).toBeVisible()
      await expect(fact(page, t.email)).toContainText(typed)
      expect(recordEmail(withOne.id)).toBe(theirs)
      expect(patientByLast(last), 'no new record').toHaveLength(0)
    })
  }

  for (const has of ['no email', 'another email'] as const) {
    test(`BA-115 (${lang}): at check-in, a booking with an email linked to a record with ${has} ${has === 'no email' ? 'fills it' : "leaves the record's, and the booking shows its own"}`, async ({
      page,
    }) => {
      const tel = mobile()
      const theirs = has === 'no email' ? '' : mailbox()
      const record = await plain({ tel, email: theirs })
      const booked = mailbox()
      const b = await guestBooking(`Sample ${word()}`, tel, { email: booked })
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, t.prefix)
      await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/$`))
      await page.goto(`${t.prefix}/staff/bookings/${String(b.id)}/link/`)
      const row = page.getByRole('listitem').filter({ hasText: record.last })
      await expect(row).toContainText(theirs === '' ? t.noEmail : theirs)
      await row.getByRole('button', { name: t.link }).click()
      await expect(page).toHaveURL(new RegExp(`/staff/day/${b.date}/`))
      expect(recordEmail(record.id)).toBe(theirs === '' ? booked : theirs)
      await expect(page.getByRole('main')).toContainText(booked)
      await page.goto(`${t.prefix}/staff/patients/${String(record.id)}/details/`)
      await expect(fact(page, t.email)).toContainText(theirs === '' ? booked : theirs)
    })
  }
}

// ---------- BA-116 ----------

// Escapes, because the repository's scan refuses some literal Arabic letters. The criterion's
// names, stored in Arabic spelling and typed in Persian spelling.
const ARABIC = {
  first: '\u0623\u0645\u064a\u0646\u0629',
  last: '\u0627\u0644\u0637\u0627\u0626\u064a',
}
const PERSIAN = {
  first: '\u0627\u0645\u06cc\u0646\u0647',
  last: '\u0627\u0644\u0637\u0627\u06cc\u06cc',
}
/** A second word of the last name, so two tests' records are never each other's. */
const persianWord = () =>
  Array.from({ length: 8 }, () =>
    '\u0628\u062a\u0633\u0646\u0644\u0645\u062f\u0631'.charAt(Math.floor(Math.random() * 8)),
  ).join('')

for (const lang of LANGS) {
  const t = L[lang]
  for (const view of VIEWS) {
    test(`BA-116 (${lang}, ${view.name}): a name stored in Arabic spelling is found by the Persian spelling, and creating it with another phone lists it as similar`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const tail = persianWord()
      const desk = await assistant()
      const made = await desk.post('/staff/patients/new/', {
        first: ARABIC.first,
        last: `${ARABIC.last} ${tail}`,
        tel: mobile(),
        consent: 'on',
        anyway: 'yes',
      })
      expect(made.status(), 'the record in Arabic spelling').toBe(303)
      await desk.close()
      const id = Number(sql(`SELECT id FROM patient WHERE last_name LIKE ${q(`%${tail}`)}`)[0]?.id)
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, t.prefix)
      await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/$`))

      await page.goto(`${t.prefix}/staff/find/`)
      handBackSearches()
      await page
        .getByRole('combobox', { name: t.findLabel })
        .fill(`${PERSIAN.first} ${PERSIAN.last} ${tail}`)
      await page.getByRole('button', { name: t.search, exact: true }).click()
      const found = page.getByRole('main').getByRole('listitem').filter({ hasText: tail })
      await expect(found).toHaveCount(1)
      await expect(found).toContainText(ARABIC.first.replaceAll('\u064a', '\u06cc'))

      await page.goto(`${t.prefix}/staff/patients/new/`)
      await page.getByLabel(t.first, { exact: true }).fill(PERSIAN.first)
      await page.getByLabel(t.last, { exact: true }).fill(`${PERSIAN.last} ${tail}`)
      await page
        .getByRole('group', { name: t.mobile, exact: true })
        .getByLabel(t.number, { exact: true })
        .fill(mobile())
      await page.getByRole('button', { name: t.submit, exact: true }).click()
      await expect(page.getByRole('heading', { level: 1, name: t.similar })).toBeVisible()
      const row = page.getByRole('listitem').filter({ hasText: tail })
      await expect(row).toHaveCount(1)
      await expect(row.getByRole('link', { name: t.openIt })).toHaveAttribute(
        'href',
        `${t.prefix}/staff/patients/${String(id)}/`,
      )
      expect(patientByLast(`${PERSIAN.last} ${tail}`), 'nothing saved yet').toHaveLength(0)
      expect(await sideways(page)).toBe(0)
    })
  }
}
