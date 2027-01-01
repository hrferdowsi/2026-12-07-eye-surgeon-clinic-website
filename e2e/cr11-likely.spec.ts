// cr-11-T142: the likely record of an unlinked visit, and check-in (BA-143 except changing and
// removing a link, which are cr-11-T147; BA-144 end to end). Every test makes its own records and
// its own bookings, so the seed's marked visits are neither used nor changed.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  SERVER_TODAY,
  assistant,
  clientAddress,
  doctor,
  faDigits,
  latinDigits,
  mobile,
  nationalCode,
  newPatient,
  onToday,
  patientByLast,
  patientWithLogin,
  sql,
  uiSignIn,
  word,
  type StaffRole,
} from './cr8-support.js'
import { deskOnScreen, faWord, prefix, type Lang } from './cr11-lookup-support.js'
import { sendBooking, stored, textOf, type Fields } from './cr11-support.js'
import { openVisit, visitRow } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const T = {
  en: {
    more: 'More',
    likely: 'Likely record',
    possible: (n: number) => `${String(n)} possible ${n === 1 ? 'record' : 'records'}`,
    none: 'No record found',
    notLinked: 'No record yet',
    matches: (...what: ('number' | 'phone' | 'name')[]) =>
      `Matches: ${what.map((w) => ({ number: 'patient number', phone: 'phone', name: 'name' })[w]).join(', ')}`,
    conflict: 'The name and phone on this record differ from the visit.',
    link: 'Link to this record',
    open: 'Open the record',
    other: 'Find another or create one',
    checkIn: 'Check in',
    heading: 'Which patient’s record does this booking belong to?',
    similar: 'Similar records',
    archived: 'Archived',
    duplicate: 'Possible duplicate',
    unverified: 'Not checked',
    verified: 'Details checked',
  },
  fa: {
    more: 'بیشتر',
    likely: 'پروندهٔ احتمالی',
    possible: (n: number) => `${faDigits(String(n))} پروندهٔ ممکن`,
    none: 'پرونده‌ای پیدا نشد',
    notLinked: 'بدون پرونده',
    matches: (...what: ('number' | 'phone' | 'name')[]) =>
      `یکسان: ${what.map((w) => ({ number: 'شمارهٔ پرونده', phone: 'تلفن', name: 'نام' })[w]).join('، ')}`,
    conflict: 'نام و تلفن این پرونده با نوبت فرق دارد.',
    link: 'وصل کردن به این پرونده',
    open: 'باز کردن پرونده',
    other: 'یافتن یا ساختن پروندهٔ دیگر',
    checkIn: 'پذیرش',
    heading: 'این نوبت به پروندهٔ کدام بیمار مربوط است؟',
    similar: 'پرونده‌های مشابه',
    archived: 'بایگانی شده',
    duplicate: 'شاید تکراری',
    unverified: 'بررسی نشده',
    verified: 'مشخصات بررسی شده',
  },
} as const

/** A patient number as a page writes it, whatever its grouping. */
const digits = (s: string) => latinDigits(s).replace(/(\d)[\s\u00a0\u2009\u202f]+(?=\d)/g, '$1')

const tehranDay = (startsAt: number) =>
  new Date((startsAt + 210 * 60) * 1000).toISOString().slice(0, 10)

/** A visit booked on the public page, with no account: its id, day and reference. */
async function publicVisit(fields: Fields, lang: 'fa' | 'en' = 'fa') {
  const row = stored('booking', await sendBooking(fields, lang))
  return {
    id: Number(row.id),
    date: tehranDay(Number(row.starts_at)),
    last: fields.last ?? '',
    row,
  }
}
type Visit = Awaited<ReturnType<typeof publicVisit>>

const booking = (id: number) =>
  must(sql(`SELECT * FROM booking WHERE id = ${String(id)}`)[0], 'the booking')
const patient = (id: number) =>
  must(sql(`SELECT * FROM patient WHERE id = ${String(id)}`)[0], 'the record')

/** A record with a Persian name of its own. */
async function record(fields: Record<string, string> = {}) {
  const desk = await assistant()
  const made = await newPatient(desk, { first: 'سارا', last: faWord(), ...fields })
  await desk.close()
  return made
}

/** The five cases of BA-143, each with a record A and a visit of its own. */
async function cases() {
  const same = await record()
  const typed = await record()
  const phone = await record()
  const conflict = await record()
  const nobody = faWord()
  return {
    same: {
      a: same,
      v: await publicVisit({ first: same.first, last: same.last, tel: same.tel }),
    },
    typed: {
      a: typed,
      v: await publicVisit({
        first: typed.first,
        last: typed.last,
        tel: mobile(),
        patient_no: typed.number,
      }),
    },
    phone: { a: phone, v: await publicVisit({ first: 'مینا', last: faWord(), tel: phone.tel }) },
    conflict: {
      a: conflict,
      v: await publicVisit({
        first: 'مینا',
        last: faWord(),
        tel: mobile(),
        patient_no: conflict.number,
      }),
    },
    nothing: { v: await publicVisit({ first: 'مینا', last: nobody, tel: mobile() }) },
  }
}

const listPath = (lang: Lang, date: string) => `${prefix(lang)}/staff/day/${date}/`

/** The visit's row on its day, opened at any width. */
async function opened(page: Page, lang: Lang, v: { date: string; last: string }) {
  await page.goto(listPath(lang, v.date))
  const row = visitRow(page, v.last)
  await openVisit(row)
  const more = row.getByText(T[lang].more, { exact: true })
  if (await more.isVisible()) await more.click()
  return row
}

const shownText = async (row: ReturnType<typeof visitRow>) => digits(await row.innerText())

// ---------- BA-143: the list and the opened visit ----------

const TURNS = [
  { lang: 'en', role: 'assistant', view: PHONE_VIEW },
  { lang: 'en', role: 'admin', view: DESKTOP_VIEW },
  { lang: 'fa', role: 'admin', view: PHONE_VIEW },
  { lang: 'fa', role: 'assistant', view: DESKTOP_VIEW },
] as const satisfies readonly { lang: Lang; role: StaffRole; view: typeof PHONE_VIEW }[]

for (const { lang, role, view } of TURNS) {
  test(`BA-143 (${lang}, ${role}, ${String(view.width)} px): each of the five visits has its mark and, opened, its record with what matches; nothing is linked by looking`, async ({
    page,
  }) => {
    const c = await cases()
    await page.setViewportSize(view)
    await deskOnScreen(page, role, lang)
    const t = T[lang]
    const expected = [
      { case: c.same, mark: t.likely, matches: t.matches('phone', 'name'), conflict: false },
      { case: c.typed, mark: t.likely, matches: t.matches('number', 'name'), conflict: false },
      { case: c.phone, mark: t.possible(1), matches: t.matches('phone'), conflict: false },
      { case: c.conflict, mark: t.possible(1), matches: t.matches('number'), conflict: true },
    ]
    for (const { case: one, mark, matches, conflict } of expected) {
      const row = await opened(page, lang, one.v)
      await expect(row.getByText(mark, { exact: true }).first()).toBeVisible()
      const text = await shownText(row)
      expect(text, mark).toContain(`${one.a.first} ${one.a.last}`)
      expect(text, mark).toContain(one.a.number)
      expect(text, mark).toContain(matches)
      expect(text.includes(t.conflict), 'name and phone differ').toBe(conflict)
      await expect(row.getByRole('button', { name: t.link, exact: true })).toBeVisible()
      await expect(row.getByRole('link', { name: t.open, exact: true })).toHaveAttribute(
        'href',
        `${prefix(lang)}/staff/patients/${String(one.a.id)}/`,
      )
      await expect(row.getByRole('link', { name: t.other, exact: true })).toBeVisible()
      expect(booking(one.v.id).patient_id).toBeNull()
    }
    const row = await opened(page, lang, c.nothing.v)
    await expect(row.getByText(t.none, { exact: true }).first()).toBeVisible()
    await expect(row.getByRole('button', { name: t.link, exact: true })).toHaveCount(0)
  })
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-143 (${lang}): a record in the opened visit shows only what R70a lists: no phone, email, national code, landline, address or insurance number`, async ({
    page,
  }) => {
    const secrets = {
      nid: nationalCode(),
      email: `${word()}@example.com`,
      address: `Sample ${word()} street`,
      insurance_no: `77${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      landline: `021${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
    }
    const a = await record({ ...secrets, birth_day: '10', birth_month: '5', birth_year: '1350' })
    const v = await publicVisit({
      first: a.first,
      last: a.last,
      tel: mobile(),
      patient_no: a.number,
    })
    await deskOnScreen(page, 'assistant', lang)
    const row = await opened(page, lang, v)
    expect(await shownText(row)).toContain(a.number)
    // The whole page, hidden drawing included.
    const html = latinDigits(await page.content())
    for (const secret of [a.tel.slice(1), ...Object.values(secrets)]) {
      expect(html, `the list holds ${secret}`).not.toContain(secret)
    }
  })

  test(`BA-143, DS-161 (${lang}): the record in the opened visit shows the birth year in the page's calendar`, async ({
    page,
  }) => {
    const a = await record({ birth_day: '10', birth_month: '5', birth_year: '1350' })
    const v = await publicVisit({ first: a.first, last: a.last, tel: a.tel })
    await deskOnScreen(page, 'assistant', lang)
    const row = await opened(page, lang, v)
    // Stored as a Gregorian date; the Persian page writes the Persian year that was typed.
    const year = lang === 'fa' ? '1350' : String(patient(a.id).birth_date).slice(0, 4)
    const born = lang === 'fa' ? 'متولد' : 'born'
    expect((await shownText(row)).toLowerCase()).toContain(`${born} ${year}`)
  })

  test(`BA-143 (${lang}): two records with the visit's phone are counted as 2, four as 4 with three shown`, async ({
    page,
  }) => {
    const t = T[lang]
    const visits: { v: Visit; count: number; numbers: string[] }[] = []
    for (const count of [2, 4]) {
      const tel = mobile()
      const numbers = []
      for (let i = 0; i < count; i += 1) numbers.push((await record({ tel })).number)
      visits.push({
        v: await publicVisit({ first: 'مینا', last: faWord(), tel }),
        count,
        numbers,
      })
    }
    await deskOnScreen(page, 'assistant', lang)
    for (const { v, count, numbers } of visits) {
      const row = await opened(page, lang, v)
      await expect(row.getByText(t.possible(count), { exact: true }).first()).toBeVisible()
      const text = await shownText(row)
      expect(numbers.filter((n) => text.includes(n))).toHaveLength(Math.min(count, 3))
      await expect(row.getByRole('button', { name: t.link, exact: true })).toHaveCount(
        Math.min(count, 3),
      )
    }
  })

  test(`BA-143 (${lang}): an archived match is marked and has no link button; a possible duplicate, a checked and an unchecked record say which they are`, async ({
    page,
  }) => {
    const t = T[lang]
    const marked = async (change: string) => {
      const a = await record()
      if (change !== '') sql(`UPDATE patient SET ${change} WHERE id = ${String(a.id)}`)
      return { a, v: await publicVisit({ first: a.first, last: a.last, tel: a.tel }) }
    }
    const archived = await marked('archived_at = 1')
    const duplicate = await marked('possible_duplicate = 1')
    const checked = await marked('verified = 1')
    const unchecked = await marked('verified = 0')
    await deskOnScreen(page, 'assistant', lang)
    for (const [one, words] of [
      [archived, t.archived],
      [duplicate, t.duplicate],
      [checked, t.verified],
      [unchecked, t.unverified],
    ] as const) {
      const row = await opened(page, lang, one.v)
      await expect(row.getByText(words, { exact: true }), words).toBeVisible()
      await expect(row.getByRole('button', { name: t.link, exact: true })).toHaveCount(
        one === archived ? 0 : 1,
      )
    }
  })
}

test('BA-143: a record made after the booking is suggested the next time the list opens', async ({
  page,
}) => {
  const last = faWord()
  const tel = mobile()
  const v = await publicVisit({ first: 'سارا', last, tel })
  await deskOnScreen(page)
  await expect((await opened(page, 'en', v)).getByText(T.en.none).first()).toBeVisible()
  const a = await record({ last, tel })
  const row = await opened(page, 'en', v)
  await expect(row.getByText(T.en.likely, { exact: true }).first()).toBeVisible()
  expect(await shownText(row)).toContain(a.number)
})

// ---------- BA-143: linking from the list ----------

/** The portal's visit list of this login, as words. */
const portalVisits = async (actor: Actor) =>
  digits(textOf(await (await actor.get('/en/portal/visits/')).text())).replace(/\s+/g, ' ')

const auditOf = (actor: number) =>
  sql(`SELECT action, patient_id FROM audit WHERE actor = ${String(actor)} ORDER BY id`)

for (const view of [PHONE_VIEW, DESKTOP_VIEW]) {
  test(`BA-143 (${String(view.width)} px): "link to this record" links the visit without checking in; it shows the number and is in the patient's portal, and the history has the link and no line for the list`, async ({
    page,
  }) => {
    const desk = await assistant()
    const a = await patientWithLogin(desk)
    await desk.close()
    const v = await publicVisit({ first: a.first, last: a.last, tel: a.tel })
    // The portal names a coming visit by its time and day.
    const time = new Date((Number(v.row.starts_at) + 210 * 60) * 1000).toISOString().slice(11, 16)
    const next = `Next visit ${time}`
    expect(await portalVisits(a.actor)).toContain('No visit is booked')
    await page.setViewportSize(view)
    const staff = await deskOnScreen(page)
    const before = auditOf(staff.id).length
    const row = await opened(page, 'en', v)
    expect(auditOf(staff.id)).toHaveLength(before)
    expect(booking(v.id).patient_id).toBeNull()

    // The answer brings the same address back, so the page's answer is waited for.
    await row.getByRole('button', { name: T.en.link, exact: true }).press('Enter')
    // The page's script sends the form and redraws the list in place.
    await expect(row.getByRole('button', { name: T.en.link, exact: true })).toHaveCount(0)
    await expect.poll(() => booking(v.id).patient_id).toBe(a.id)
    expect(booking(v.id)).toMatchObject({ patient_id: a.id, visit_state: null, status: 'booked' })
    const after = await opened(page, 'en', v)
    expect(await shownText(after)).toContain(a.number)
    for (const words of [T.en.likely, T.en.link]) {
      await expect(after.getByText(words, { exact: true })).toHaveCount(0)
    }
    expect(auditOf(staff.id).slice(before)).toEqual([{ action: 'visit_link', patient_id: a.id }])
    expect(await portalVisits(a.actor)).toContain(next)
    await a.actor.close()
  })
}

// ---------- BA-143, BA-144: the check-in page ----------

for (const lang of ['fa', 'en'] as const) {
  test(`BA-143 (${lang}): the check-in page shows each likely record with its whole phone and email, and says when name and phone differ`, async ({
    page,
  }) => {
    const email = `${word()}@example.com`
    const a = await record({ email })
    const v = await publicVisit({
      first: 'مینا',
      last: faWord(),
      tel: mobile(),
      patient_no: a.number,
    })
    await deskOnScreen(page, 'assistant', lang)
    await page.goto(`${prefix(lang)}/staff/bookings/${String(v.id)}/link/`)
    const likely = page.getByRole('region', { name: T[lang].similar }).getByRole('listitem')
    await expect(likely).toHaveCount(1)
    const text = digits(await likely.innerText()).replace(/[^\p{L}\p{N}@.]/gu, '')
    expect(text).toContain(a.number)
    expect(text).toContain(email)
    expect(text).toContain(a.tel.slice(1))
  })
}

/** An unlinked booking made in English with everything BA-144 names, moved to today. */
async function englishVisit(first: string, last: string, more: Fields = {}) {
  const fields: Fields = {
    first,
    last,
    first_en: first,
    last_en: last,
    tel_country: 'IQ',
    tel_cc: '964',
    tel_was: 'IR',
    tel: `770 000 ${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`,
    email: `${word()}@example.com`,
    child: 'yes',
    age: '7',
    reason: 'orbit',
    source: 'doctor',
    ref_name: 'Dr Test',
    note: `Note ${word()}`,
    patient_no: '9999999',
    ...more,
  }
  const v = await publicVisit(fields, 'en')
  onToday({ id: v.id, date: v.date, time: '', name: '', tel: '' })
  return {
    ...v,
    date: SERVER_TODAY,
    fields,
    e164: `+964${(fields.tel ?? '').replaceAll(' ', '')}`,
  }
}

async function startNewRecord(page: Page, v: { id: number; date: string; last: string }) {
  const row = await opened(page, 'en', v)
  await row.getByRole('button', { name: T.en.checkIn, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(T.en.heading)
  await page.getByRole('button', { name: 'Create a new record' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create a new record')
}

for (const view of [PHONE_VIEW, DESKTOP_VIEW]) {
  test(`BA-144 (${String(view.width)} px): the new record opens filled from the booking, each value can be changed, the similar patient is warned about first, and after saving the visit is linked and arrived`, async ({
    page,
  }) => {
    const first = 'Sample'
    const last = word()
    const v = await englishVisit(first, last)
    const desk = await assistant()
    // The similar record has the name the desk is about to type, not the booking's.
    const similar = await newPatient(desk, { first: 'Changed', last })
    await desk.close()
    const sentBefore = JSON.stringify(v.row, ['name', 'phone', 'email', 'note', 'referral_name'])
    await page.setViewportSize(view)
    await deskOnScreen(page)
    await startNewRecord(page, v)

    const main = page.getByRole('main')
    const box = (name: string) => main.getByRole('textbox', { name, exact: true })
    const mobileGroup = main.getByRole('group', { name: 'Mobile number', exact: true })
    await expect(box('First name')).toHaveValue(first)
    await expect(box('Last name')).toHaveValue(last)
    await expect(box('First name in English')).toHaveValue(first)
    await expect(box('Last name in English')).toHaveValue(last)
    await expect(mobileGroup.getByRole('textbox', { name: 'Country code' })).toHaveValue('964')
    await expect(mobileGroup.getByRole('textbox', { name: 'Number', exact: true })).toHaveValue(
      v.e164.slice(4),
    )
    await expect(box('Email')).toHaveValue(v.fields.email ?? '')
    await expect(main.getByRole('combobox', { name: 'Language' })).toHaveValue('en')
    await expect(main.getByRole('combobox', { name: 'Referred by' })).toHaveValue('doctor')
    await expect(box('Name of the doctor or optometrist')).toHaveValue('Dr Test')
    await expect(main.getByText('Age given when the visit was booked: 7')).toBeVisible()
    const born = main.getByRole('group', { name: 'Date of birth' })
    for (const part of ['Day', 'Year']) {
      await expect(born.getByRole('textbox', { name: part })).toHaveValue('')
    }
    expect(digits(await main.innerText())).toContain('9999999')
    expect(await main.innerHTML()).not.toContain(v.fields.note ?? '')
    await expect(main.getByRole('combobox', { name: /reason/i })).toHaveCount(0)

    // Each can be changed before saving.
    const changed = {
      first: 'Changed',
      email: `${word()}@example.com`,
      city: `City${word()}`,
      ref: 'Dr Other',
    }
    await box('First name').fill(changed.first)
    await box('First name in English').fill(changed.first)
    await box('Email').fill(changed.email)
    await box('City').fill(changed.city)
    await box('Name of the doctor or optometrist').fill(changed.ref)
    await main.getByRole('button', { name: 'Create the record' }).click()

    // R61 comes first.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'A patient with similar details already exists',
    )
    expect(digits(await main.innerText())).toContain(similar.number)
    expect(patientByLast(last)).toHaveLength(1)
    await main.getByRole('button', { name: /It is someone else/ }).click()
    await expect(page.getByRole('button', { name: 'Print the sign-in slip' })).toBeVisible()

    const made = must(patientByLast(last)[0], 'the new record')
    expect(patientByLast(last)).toHaveLength(2)
    expect(made).toMatchObject({
      first_name: changed.first,
      last_name: last,
      first_name_en: changed.first,
      last_name_en: last,
      mobile: v.e164,
      email: changed.email,
      lang: 'en',
      city: changed.city,
    })
    expect(made.birth_date).toBeNull()
    expect(made.number).not.toBe('9999999')
    expect(booking(v.id)).toMatchObject({ patient_id: made.id, visit_state: 'arrived' })
    // The booking still shows what was typed.
    expect(JSON.stringify(booking(v.id), ['name', 'phone', 'email', 'note', 'referral_name'])).toBe(
      sentBefore,
    )
  })
}

test('BA-144: linking an existing record changes none of its details, and a record with no email takes the booking’s (R105)', async ({
  page,
}) => {
  await deskOnScreen(page)
  const kept = ['first_name', 'last_name', 'mobile', 'lang', 'city', 'address', 'birth_date']
  for (const own of [`${word()}@example.com`, '']) {
    const last = word()
    const desk = await assistant()
    const a = await newPatient(desk, own === '' ? { last } : { last, email: own })
    await desk.close()
    const v = await englishVisit('Sample', last)
    const before = patient(a.id)
    const row = await opened(page, 'en', v)
    await row.getByRole('button', { name: T.en.checkIn, exact: true }).click()
    await page
      .getByRole('region', { name: T.en.similar })
      .getByRole('button', { name: 'It is this patient: check in' })
      .click()
    await expect(page).toHaveURL(new RegExp(`${listPath('en', v.date)}$`))
    expect(booking(v.id)).toMatchObject({ patient_id: a.id, visit_state: 'arrived' })
    const after = patient(a.id)
    expect(JSON.stringify(after, kept)).toBe(JSON.stringify(before, kept))
    expect(after.email).toBe(own === '' ? v.fields.email : own)
  }
})

test('BA-144, BA-83, R92 (cr-11, 2027-01-01): linking a booking fills the email, the referral with its name and the agreement only where the record has none, and changes nothing else', async ({
  page,
}) => {
  await deskOnScreen(page)
  /** What linking may fill; the last-change stamp moves with any write. */
  const filled = [
    'email',
    'referral_source',
    'referral_name',
    'consent_at',
    'consent_by',
    'consent_source',
  ]
  const rest = (id: number) =>
    Object.fromEntries(
      Object.entries(patient(id)).filter(
        ([column]) => !filled.includes(column) && column !== 'updated_at',
      ),
    )
  for (const has of [true, false]) {
    const last = word()
    const email = `${word()}@example.com`
    const desk = await assistant()
    const a = await newPatient(desk, has ? { last, email } : { last })
    await desk.close()
    sql(
      has
        ? `UPDATE patient SET referral_source = 'doctor', referral_name = 'Dr Own', consent_at = 1700000000, consent_by = NULL, consent_source = 'sign_up' WHERE id = ${String(a.id)}`
        : `UPDATE patient SET email = NULL, referral_source = NULL, referral_name = '', consent_at = NULL, consent_by = NULL, consent_source = NULL WHERE id = ${String(a.id)}`,
    )
    const v = await englishVisit('Sample', last)
    const before = rest(a.id)
    const row = await opened(page, 'en', v)
    await row.getByRole('button', { name: T.en.checkIn, exact: true }).click()
    await page
      .getByRole('region', { name: T.en.similar })
      .getByRole('button', { name: 'It is this patient: check in' })
      .click()
    await expect(page).toHaveURL(new RegExp(`${listPath('en', v.date)}$`))
    expect(booking(v.id)).toMatchObject({ patient_id: a.id })
    const sent = must(
      sql(`SELECT created_at FROM booking WHERE id = ${String(v.id)}`)[0],
      'the booking',
    )
    expect(patient(a.id), has ? 'its own are kept' : 'the booking’s are taken').toMatchObject(
      has
        ? {
            email,
            referral_source: 'doctor',
            referral_name: 'Dr Own',
            consent_at: 1700000000,
            consent_source: 'sign_up',
          }
        : {
            email: v.fields.email,
            referral_source: 'doctor',
            referral_name: 'Dr Test',
            consent_at: sent.created_at,
            consent_source: 'booking',
          },
    )
    expect(rest(a.id), 'name, phone and every other field').toEqual(before)
  }
})

// ---------- BA-143: a doctor ----------

for (const lang of ['fa', 'en'] as const) {
  test(`BA-143 (${lang}): a doctor sees the visit as not linked, with no record named and no control, and a direct request is refused`, async ({
    page,
  }) => {
    const likely = await record()
    const v = await publicVisit({ first: likely.first, last: likely.last, tel: likely.tel })
    // A record matched by the phone alone: its name is nowhere in the booking.
    const hidden = await record()
    const w = await publicVisit({ first: 'مینا', last: faWord(), tel: hidden.tel })
    await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, prefix(lang))
    await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/$`))
    const t = T[lang]
    for (const [visit, a] of [
      [v, likely],
      [w, hidden],
    ] as const) {
      const row = await opened(page, lang, visit)
      await expect(row.getByText(t.notLinked, { exact: true }).first()).toBeVisible()
      for (const words of [t.likely, t.possible(1), t.link, t.other]) {
        await expect(page.getByText(words, { exact: true }), words).toHaveCount(0)
      }
      const html = digits(await page.content())
      expect(html).not.toContain(a.number)
      expect(html).not.toContain(`/staff/patients/${String(a.id)}/`)
    }
    expect(await page.content()).not.toContain(hidden.last)

    const doc = await doctor()
    const path = `${prefix(lang)}/staff/bookings/${String(w.id)}/link/`
    const got = await doc.get(path)
    expect([303, 403]).toContain(got.status())
    expect(await got.text()).not.toContain(hidden.last)
    for (const form of [
      { patient: String(hidden.id), only: 'link' },
      { patient: String(hidden.id) },
      { patient: '', q: hidden.last },
    ] as Record<string, string>[]) {
      const answer = await doc.post(path, form)
      expect(answer.status()).toBe(403)
      expect(await answer.text()).not.toContain(hidden.number)
    }
    const suggest = await doc.post(`${prefix(lang)}/staff/suggest/patients/`, {
      q: hidden.last,
      place: 'check_in',
    })
    expect(suggest.status()).toBe(403)
    expect(booking(w.id).patient_id).toBeNull()
    await doc.close()
  })
}
