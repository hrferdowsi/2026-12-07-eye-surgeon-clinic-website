// cr-11-T162: the record pages after T48 and T49 (#182). The details say what is recorded and
// nothing else (bug cr-11-25, R104, BA-114): address and postal code under their own labels, one
// email or two, the patient's agreement (BA-110) and "check the name" (BA-93), in Persian and
// English; actions are buttons (BA-107); a refused correction comes back open with every entry.
// (cr-11-T68) "Use this for both": who is offered it, when it is not offered and the three refusals
// without script; what a press does to the sign-in is cr11-email.spec.ts's. No test books a visit.
// Every test makes its own records; the seeded staff logins only sign in.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  firstSignIn,
  latinDigits,
  newPatient,
  patientByLast,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { reloadInSiteFont } from './site-font.js'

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
    postal: 'کد پستی',
    agreement: 'موافقت بیمار',
    name: 'نام و نام خانوادگی',
    checkName: 'نام را بررسی کنید',
    notSet: 'ثبت نشده',
    mobile: 'شمارهٔ موبایل',
    edit: 'اصلاح مشخصات',
    save: 'ثبت اصلاح',
    verify: 'مشخصات بررسی شد',
    both: 'استفاده از این برای هر دو',
    changed: 'این ایمیل در این فاصله تغییر کرده است.',
    inUse: 'حساب دیگری این ایمیل را دارد؛ برای همین نمی‌توان آن را برای این حساب ثبت کرد.',
    has: 'این ایمیل از قبل در این پرونده ثبت شده است.',
    openAndAdd: 'باز کردن پرونده و افزودن ایمیل',
    number: 'شماره',
    submit: 'ساختن پرونده',
    city: 'شهر',
    nid: 'کد ملی',
    first: 'نام',
    last: 'نام خانوادگی',
  },
  en: {
    prefix: '/en',
    email: 'Email',
    recordEmail: 'Record email',
    accountEmail: 'Account email',
    address: 'Address',
    postal: 'Postal code',
    agreement: 'Patient’s agreement',
    name: 'First and last name',
    checkName: 'Check the name',
    notSet: 'Not recorded',
    mobile: 'Mobile number',
    edit: 'Edit details',
    save: 'Save changes',
    verify: 'Details checked',
    both: 'Use this for both',
    changed: 'This email has changed since you opened the page.',
    inUse: 'Another account already uses this email, so it cannot be used for this account.',
    has: 'This record already has this email.',
    openAndAdd: 'Open the record and add the email',
    number: 'Number',
    submit: 'Create the record',
    city: 'City',
    nid: 'National code',
    first: 'First name',
    last: 'Last name',
  },
} as const

const mailbox = () => `${word()}@example.com`

/** A record made at the desk, with any fields of the form. */
async function made(fields: Record<string, string> = {}) {
  const desk = await assistant()
  const p = await newPatient(desk, fields)
  await desk.close()
  return p
}

async function openRecord(page: Page, lang: 'fa' | 'en', id: number, user = SEEDED.assistant) {
  const { prefix } = L[lang]
  await uiSignIn(page, user, SEED_PASSWORD, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/staff/$`))
  await page.goto(`${prefix}/staff/patients/${String(id)}/details/`)
}

/** The value beside one term of the details list. */
const fact = (page: Page, term: string) =>
  page
    .getByRole('main')
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${term}$`) })
    .locator('xpath=following-sibling::*[1]')
const term = (page: Page, name: string) =>
  page
    .getByRole('main')
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${name}$`) })

const emailsOf = (id: number, record: string | null, account: string | null) => {
  const v = (x: string | null) => (x === null ? 'NULL' : q(x))
  sql(`UPDATE patient SET email = ${v(record)} WHERE id = ${String(id)}`)
  sql(
    `UPDATE login SET email = ${v(account)} WHERE id = (SELECT login_id FROM login_patient WHERE patient_id = ${String(id)} AND relationship = 'self')`,
  )
}

for (const lang of ['fa', 'en'] as const) {
  const t = L[lang]
  for (const view of VIEWS) {
    test(`BA-95, BA-110, BA-114: the details (${lang}, ${view.name}) show the phone with its code, the postal code under its own label, one email, and no agreement until the patient gives it`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const email = mailbox()
      const p = await made({ login: 'new', email, postal: '1234567890' })
      await openRecord(page, lang, p.id)
      const phone = latinDigits(await fact(page, t.mobile).innerText()).replace(/\s/g, '')
      expect(phone).toBe(`+98${p.tel.slice(1)}`)
      expect(latinDigits(await fact(page, t.postal).innerText())).toBe('1234567890')
      // Only the postal code is known: the address says it is not recorded.
      await expect(fact(page, t.address)).toHaveText(t.notSet)
      await expect(fact(page, t.email)).toContainText(email)
      await expect(term(page, t.recordEmail)).toHaveCount(0)
      await expect(term(page, t.accountEmail)).toHaveCount(0)
      await expect(fact(page, t.agreement)).toHaveText(t.notSet)
      expect(await sideways(page)).toBe(0)

      const own = await firstSignIn(p.number, must(p.otp, 'a one-time password').password)
      await own.actor.close()
      await page.reload()
      await expect(fact(page, t.agreement)).not.toHaveText(t.notSet)
      // The server's day is fixed: 21 Azar 1405, 12 December 2026.
      const day = latinDigits(await fact(page, t.agreement).innerText())
      expect(day).toContain(lang === 'fa' ? '1405' : '2026')
    })

    test(`BA-114, R104: two emails that differ stand under a label each (${lang}, ${view.name}), and wrap at 320 px with 200% text`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const p = await made({ login: 'new', email: mailbox() })
      const record = `${word()}.${word()}.${word()}@example.com`
      const account = `${word()}.${word()}.${word()}@example.org`
      emailsOf(p.id, record, account)
      await openRecord(page, lang, p.id)
      await expect(fact(page, t.recordEmail)).toContainText(record)
      await expect(fact(page, t.accountEmail)).toContainText(account)
      await expect(term(page, t.email)).toHaveCount(0)
      await reloadInSiteFont(page)
      expect(await sideways(page)).toBe(0)
      await page.setViewportSize({ width: 320, height: 640 })
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      expect(await sideways(page), '320 px, 200%').toBe(0)
    })
  }

  test(`BA-114 (cr-11-25): an email held only by the patient's own account is shown (${lang}), never "not recorded"`, async ({
    page,
  }) => {
    const p = await made({ login: 'new' })
    const account = mailbox()
    emailsOf(p.id, null, account)
    await openRecord(page, lang, p.id)
    // (cr-11-T68, R104) Only one is filled: it stands under its own label.
    await expect(fact(page, t.accountEmail)).toContainText(account)
    await expect(term(page, t.email)).toHaveCount(0)
  })

  test(`BA-114: with only a parent's account linked (${lang}) the child's email is not recorded, and the parent's stands among the accounts`, async ({
    page,
  }) => {
    const email = mailbox()
    const parent = await made({ login: 'new', email })
    const child = await made({
      login: 'guardian',
      guardian: parent.number,
      rel: 'mother',
      tel: parent.tel,
    })
    await openRecord(page, lang, child.id)
    await expect(fact(page, t.email)).toHaveText(t.notSet)
    await page.goto(`${t.prefix}/staff/patients/${String(child.id)}/links/`)
    await expect(page.getByRole('main')).toContainText(email)
  })

  test(`BA-93, BA-107: a name to check (${lang}) offers "details checked" as a button, and a save of the details clears the mark`, async ({
    page,
  }) => {
    const p = await made()
    sql(`UPDATE patient SET name_check = 1, verified = 0 WHERE id = ${String(p.id)}`)
    await openRecord(page, lang, p.id)
    await expect(fact(page, t.name)).toContainText(p.last)
    await expect(fact(page, t.name)).toContainText(t.checkName)
    await expect(page.getByRole('main').getByRole('button', { name: t.verify })).toBeVisible()

    // Saving the correction form is a staff member reading the name: the mark goes.
    await page.getByRole('main').getByText(t.edit, { exact: true }).click()
    await expect(page.getByLabel(t.first, { exact: true })).toHaveValue(p.first)
    await expect(page.getByLabel(t.last, { exact: true })).toHaveValue(p.last)
    await page.getByRole('button', { name: t.save, exact: true }).click()
    await expect(page.getByRole('button', { name: t.save, exact: true })).toBeHidden()
    await expect(term(page, t.name)).toHaveCount(0)
    expect(patientByLast(p.last)[0]?.name_check).toBe(0)
  })

  for (const view of VIEWS) {
    test(`BA-95: a refused correction (${lang}, ${view.name}) comes back open with every entry and changes nothing`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const p = await made()
      await openRecord(page, lang, p.id)
      await page.getByRole('main').getByText(t.edit, { exact: true }).click()
      const city = `City ${word()}`
      const address = `Street ${word()}`
      await page.getByLabel(t.city, { exact: true }).fill(city)
      await page.getByLabel(t.address, { exact: true }).fill(address)
      await page.getByLabel(t.postal, { exact: true }).fill('123')
      await page.getByRole('button', { name: t.save, exact: true }).click()
      await expect(page.getByRole('alert')).toBeFocused()
      await expect(page.getByLabel(t.postal, { exact: true })).toHaveAttribute(
        'aria-invalid',
        'true',
      )
      await expect(page.getByLabel(t.postal, { exact: true })).toHaveValue('123')
      await expect(page.getByLabel(t.city, { exact: true })).toHaveValue(city)
      await expect(page.getByLabel(t.address, { exact: true })).toHaveValue(address)
      await expect(page.getByLabel(t.first, { exact: true })).toHaveValue(p.first)
      expect(await sideways(page)).toBe(0)
      expect(patientByLast(p.last)[0]?.city).toBe('')

      await page.getByLabel(t.postal, { exact: true }).fill('1234567890')
      await page.getByRole('button', { name: t.save, exact: true }).click()
      await expect(fact(page, t.address)).toContainText(city)
      await expect(fact(page, t.address)).toContainText(address)
    })
  }
}

// ---------- cr-11-T68: "use this for both" (R104, BA-114) ----------

/** A patient with a login whose record's email and account's email differ. */
async function twoEmails() {
  const p = await made({ login: 'new' })
  const [record, account] = [mailbox(), mailbox()]
  emailsOf(p.id, record, account)
  return { ...p, record, account }
}
/** Another patient's login takes `email`. */
const takenBy = async (email: string) => {
  const other = await made({ login: 'new' })
  emailsOf(other.id, null, email)
}

for (const lang of ['fa', 'en'] as const) {
  const t = L[lang]
  for (const who of ['assistant', 'admin'] as const) {
    test(`BA-114, R104: the ${who} has "use this for both" beside each of two emails (${lang})`, async ({
      page,
    }) => {
      const p = await twoEmails()
      await uiSignIn(page, SEEDED[who], SEED_PASSWORD, t.prefix)
      await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/(admin/)?$`))
      await page.goto(`${t.prefix}/staff/patients/${String(p.id)}/details/`)
      for (const name of [t.recordEmail, t.accountEmail]) {
        await expect(fact(page, name).getByRole('button', { name: t.both })).toBeVisible()
      }
    })
  }

  test(`BA-114 (e): a record's email that another account uses has no button, and says why (${lang})`, async ({
    page,
  }) => {
    const p = await twoEmails()
    await takenBy(p.record)
    await openRecord(page, lang, p.id)
    await expect(fact(page, t.recordEmail).getByRole('button')).toHaveCount(0)
    await expect(fact(page, t.recordEmail)).toContainText(t.inUse)
    await expect(fact(page, t.accountEmail).getByRole('button', { name: t.both })).toBeVisible()
  })

  test.describe(`script off (${lang})`, () => {
    test.use({ javaScriptEnabled: false })

    test(`BA-114: an email changed after the page was opened is refused with its reason (${lang})`, async ({
      page,
    }) => {
      const p = await twoEmails()
      await openRecord(page, lang, p.id)
      const newer = mailbox()
      emailsOf(p.id, newer, p.account)
      await fact(page, t.recordEmail).getByRole('button', { name: t.both }).click()
      await expect(page.getByRole('alert')).toContainText(t.changed)
      await expect(fact(page, t.recordEmail)).toContainText(newer)
      await expect(fact(page, t.accountEmail)).toContainText(p.account)
    })

    test(`BA-114 (e): an email another account took meanwhile is refused with its reason (${lang})`, async ({
      page,
    }) => {
      const p = await twoEmails()
      await openRecord(page, lang, p.id)
      await takenBy(p.record)
      await fact(page, t.recordEmail).getByRole('button', { name: t.both }).click()
      await expect(page.getByRole('alert')).toContainText(t.inUse)
      await expect(fact(page, t.accountEmail)).toContainText(p.account)
    })

    test(`BA-115: adding the email to a record that got it meanwhile says it already has it (${lang})`, async ({
      page,
    }) => {
      const old = await made()
      const email = mailbox()
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, t.prefix)
      await expect(page).toHaveURL(new RegExp(`${t.prefix}/staff/$`))
      await page.goto(`${t.prefix}/staff/patients/new/`)
      await page.getByLabel(t.first, { exact: true }).fill('Sample')
      await page.getByLabel(t.last, { exact: true }).fill(word())
      await page
        .getByRole('group', { name: t.mobile, exact: true })
        .getByLabel(t.number, { exact: true })
        .fill(old.tel)
      await page.getByLabel(t.email, { exact: true }).fill(email)
      await page.getByRole('button', { name: t.submit, exact: true }).click()
      const row = page.getByRole('listitem').filter({ hasText: old.last })
      await expect(row.getByRole('button', { name: t.openAndAdd })).toBeVisible()
      sql(`UPDATE patient SET email = ${q(email)} WHERE id = ${String(old.id)}`)
      await row.getByRole('button', { name: t.openAndAdd }).click()
      await expect(page.getByRole('alert')).toContainText(t.has)
      await expect(fact(page, t.email)).toContainText(email)
    })
  })
}
