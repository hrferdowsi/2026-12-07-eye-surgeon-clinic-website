// cr-11-T147: changing and removing a wrong link between a visit and a record (BA-143's last part,
// R70a, DS-161; contract Q23). Every test makes its own two patients with their own logins and its
// own booking from the public page, so nothing of the seed is used or changed.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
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
  csrfIn,
  doctor,
  firstSignIn,
  latinDigits,
  mobile,
  newPatient,
  onToday,
  settled,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { sendBooking, stored, textOf } from './cr11-support.js'
import { openVisit, visitRow } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const WORDS = {
  en: {
    prefix: '/en',
    more: 'More',
    another: 'Link to another record',
    remove: 'Remove the link',
    cancel: 'Cancel',
    link: 'Link to this record',
    now: 'Linked to this record now',
    linkHeading: 'Which patient’s record does this booking belong to?',
    question: /^Remove the link between this visit and the record of /,
    stays: 'The visit is not cancelled, but it no longer shows on this patient’s page.',
    again:
      'This visit goes back to “Booked”. After linking it to the right record, check the patient in again.',
    changed: /This visit is now linked to the record of /,
    sameEmail: /has the same email as this visit/,
    checkEmail: 'Check the email on the record',
    seen: 'This visit is already “seen”. Its record can no longer be changed.',
    already: 'This booking is already linked to a record.',
    // (bug cr-11-sit5-functional-03) true also of a visit linked to another record meanwhile
    notLinked: 'this visit’s link to a record is no longer as the page showed it',
    search: 'Search',
    next: 'Next visit',
    past: 'Past visits',
    noNext: 'No visit is booked.',
    noPast: 'No visit to the office is recorded yet.',
    visited: 'Visited',
  },
  fa: {
    prefix: '',
    more: 'بیشتر',
    another: 'وصل کردن به پروندهٔ دیگر',
    remove: 'برداشتن اتصال',
    cancel: 'انصراف',
    link: 'وصل کردن به این پرونده',
    now: 'اکنون به این پرونده وصل است',
    linkHeading: 'این نوبت به پروندهٔ کدام بیمار مربوط است؟',
    question: /^اتصال این نوبت به پروندهٔ /,
    stays: 'نوبت لغو نمی‌شود، ولی دیگر در صفحهٔ این بیمار دیده نمی‌شود.',
    again:
      'وضعیت این نوبت به «ثبت شده» برمی‌گردد. پس از وصل کردن به پروندهٔ درست، بیمار را دوباره پذیرش کنید.',
    changed: /این نوبت به پروندهٔ .* وصل شد/,
    sameEmail: /همان ایمیل این نوبت است/,
    checkEmail: 'بررسی ایمیل پرونده',
    seen: 'این نوبت دیگر «ویزیت شد» است؛ پروندهٔ وصل به آن عوض نمی‌شود.',
    already: 'این نوبت پیش‌تر به پرونده‌ای وصل شده است.',
    notLinked: 'اتصال این نوبت به پرونده دیگر آن‌طور نیست که صفحه نشان می‌داد',
    search: 'جست‌وجو',
    next: 'نوبت بعدی',
    past: 'نوبت‌های گذشته',
    noNext: 'نوبتی ثبت نشده است.',
    noPast: 'هنوز مراجعه‌ای ثبت نشده است.',
    visited: 'مراجعه کردید',
  },
} as const
type Lang = keyof typeof WORDS
type State = 'booked' | 'arrived' | 'in_exam'

const TEHRAN_DAY = (startsAt: number) =>
  new Date((startsAt + 210 * 60) * 1000).toISOString().slice(0, 10)
/** A patient number as a page writes it, whatever its grouping and digits. */
const plain = (s: string) => latinDigits(s).replace(/(\d)[\s\u00a0\u2009\u202f]+(?=\d)/g, '$1')
const address = () => `${word()}@example.com`

interface Person {
  id: number
  number: string
  name: string
  tel: string
  email: string
  password: string
}

/** A record with its own login that has its own password (R61, R52). */
async function person(desk: Actor, email: string, tel = mobile()): Promise<Person> {
  const made = await newPatient(desk, { login: 'new', email, tel })
  const own = await firstSignIn(made.number, must(made.otp, 'a one-time password').password)
  await own.actor.close()
  return {
    id: made.id,
    number: made.number,
    name: `${made.first} ${made.last}`,
    tel: made.tel,
    email,
    password: own.password,
  }
}

interface Case {
  desk: Actor
  a: Person
  b: Person
  visit: { id: number; date: string; last: string }
}

const booking = (id: number) =>
  must(sql(`SELECT * FROM booking WHERE id = ${String(id)}`)[0], 'the booking')
const record = (id: number) =>
  must(sql(`SELECT * FROM patient WHERE id = ${String(id)}`)[0], 'the record')

/** Records A and B and a web booking carrying B's phone, linked to A (the wrong one), in `state`.
 *  `consent`: where A's agreement comes from. `sameEmail`: the booking's email is A's. */
async function wrongLink(
  state: State,
  {
    consent = 'desk',
    sameEmail = false,
  }: { consent?: 'desk' | 'booking'; sameEmail?: boolean } = {},
): Promise<Case> {
  const desk = await assistant()
  const a = await person(desk, address())
  const b = await person(desk, address())
  // Only a record without an agreement takes the booking's (the sign-in above may have given one).
  if (consent === 'booking')
    sql(
      `UPDATE patient SET consent_at = NULL, consent_by = NULL, consent_source = NULL WHERE id = ${String(a.id)}`,
    )
  const last = word()
  const row = stored(
    'booking',
    await sendBooking({
      first: 'Sample',
      last,
      tel: b.tel,
      email: sameEmail ? a.email : address(),
    }),
  )
  const id = Number(row.id)
  let date = TEHRAN_DAY(Number(row.starts_at))
  if (state !== 'booked')
    date = onToday({ id, date, time: '', name: `Sample ${last}`, tel: b.tel }).date
  const linked = await desk.post(`/staff/bookings/${String(id)}/link/`, { patient: String(a.id) })
  expect(linked.status(), 'the wrong link').toBe(303)
  if (state === 'in_exam')
    expect(
      (await desk.post(`/staff/bookings/${String(id)}/state/`, { state: 'in_exam' })).status(),
    ).toBe(303)
  expect(booking(id)).toMatchObject({
    patient_id: a.id,
    visit_state: state === 'booked' ? null : state,
  })
  if (consent === 'booking')
    expect(record(a.id).consent_source, "A's agreement is this booking's").toBe('booking')
  else expect(record(a.id).consent_at, 'A has an agreement of its own').not.toBeNull()
  return { desk, a, b, visit: { id, date, last } }
}

// ---------- What each side sees ----------

/** The patient's own "my visits": where the one visit of these tests stands, or nowhere. */
async function portalShows(
  browser: Browser,
  who: Person,
  where: 'next' | 'past' | 'nowhere',
  lang: Lang = 'en',
) {
  const t = WORDS[lang]
  const context = await browser.newContext({ ...visitor(), viewport: PHONE_VIEW })
  const page = await context.newPage()
  await uiSignIn(page, who.number, who.password, t.prefix)
  await expect(page).toHaveURL(new RegExp(`${t.prefix}/portal/$`))
  await page.goto(`${t.prefix}/portal/visits/`)
  const next = page.getByRole('region', { name: t.next, exact: true })
  const past = page.getByRole('region', { name: t.past, exact: true })
  await expect(next.getByRole('listitem'), `${who.name}: next`).toHaveCount(
    where === 'next' ? 1 : 0,
  )
  await expect(past.getByRole('listitem'), `${who.name}: past`).toHaveCount(
    where === 'past' ? 1 : 0,
  )
  if (where !== 'next') await expect(next.getByText(t.noNext)).toBeVisible()
  if (where !== 'past') await expect(past.getByText(t.noPast)).toBeVisible()
  else await expect(past.getByText(t.visited, { exact: true })).toBeVisible()
  await context.close()
}

async function deskOn(page: Page, lang: Lang = 'en', user: string = SEEDED.assistant) {
  await uiSignIn(page, user, SEED_PASSWORD, WORDS[lang].prefix)
  await expect(page).toHaveURL(new RegExp(`${WORDS[lang].prefix}/staff/`))
}

/** The visit's row on its day, found by the name the list must show now (a linked visit goes by
 *  its record's name, an unlinked one by the booking's), opened at any width. */
async function opened(page: Page, c: Case, name: string, lang: Lang = 'en') {
  await page.goto(`${WORDS[lang].prefix}/staff/day/${c.visit.date}/`)
  const row = visitRow(page, name)
  await openVisit(row)
  const more = row.getByText(WORDS[lang].more, { exact: true })
  if (await more.isVisible()) await more.click()
  return row
}

const anotherLink = (row: Locator, lang: Lang = 'en') =>
  row.getByRole('link', { name: WORDS[lang].another, exact: true })
const removeLink = (row: Locator, lang: Lang = 'en') =>
  row.getByRole('link', { name: WORDS[lang].remove, exact: true })

/** A record's row on the link page. */
const candidate = (page: Page, who: Person) =>
  page.getByRole('listitem').filter({ hasText: who.name }).first()

/** The history of one record, as the admin reads it (R88, BA-79): the words of its lines. */
async function history(browser: Browser, who: Person) {
  const context = await browser.newContext({ ...visitor(), viewport: DESKTOP_VIEW })
  const page = await context.newPage()
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/admin/audit/')
  await page.getByLabel('Patient number', { exact: true }).fill(who.number)
  await page.getByRole('button', { name: 'Show', exact: true }).click()
  await expect(page.getByRole('table')).toBeVisible()
  const text = await page.getByRole('table').innerText()
  await context.close()
  return text
}

/** The record's details as staff read them: the agreement, in words or as a date. */
async function agreementOf(page: Page, who: Person, lang: Lang = 'en') {
  await page.goto(`${WORDS[lang].prefix}/staff/patients/${String(who.id)}/`)
  const term = page
    .getByRole('main')
    .getByRole('term')
    .filter({ hasText: lang === 'en' ? /^Patient’s agreement$/ : /^موافقت بیمار$/ })
  return (await term.locator('xpath=following-sibling::dd[1]').innerText()).trim()
}

const payments = (id: number) => sql(`SELECT * FROM payment WHERE booking_id = ${String(id)}`)

async function pay(desk: Actor, id: number) {
  const paid = await desk.post(`/en/staff/bookings/${String(id)}/payment/`, {
    paid: 'paid',
    amount: '900000',
    pay_method: 'cash',
  })
  expect(paid.status(), 'the payment').toBe(303)
}

// ---------- Changing and removing, from the visits list, read in both portals ----------

const STATES = [
  { state: 'booked', where: 'next', said: 'a visit not arrived' },
  { state: 'arrived', where: 'past', said: 'a patient who has arrived' },
  { state: 'in_exam', where: 'past', said: 'a visit in examination' },
] as const

for (const { state, where, said } of STATES) {
  test(`BA-143 change a link, ${said}: it leaves A's portal and is in B's, keeps its state and payment, and the history has it`, async ({
    page,
    browser,
  }) => {
    const c = await wrongLink(state)
    if (state !== 'booked') await pay(c.desk, c.visit.id)
    const before = booking(c.visit.id)
    await portalShows(browser, c.a, where)
    await portalShows(browser, c.b, 'nowhere')

    await page.setViewportSize(DESKTOP_VIEW)
    await deskOn(page)
    let row = await opened(page, c, c.a.name)
    await expect(row.getByText(c.a.name, { exact: true }).first()).toBeVisible()
    await anotherLink(row).click()
    await expect(page.getByRole('heading', { level: 1, name: WORDS.en.linkHeading })).toBeVisible()

    // Each record shows its phone and email; the one linked now is marked and has no link button.
    const current = candidate(page, c.a)
    await expect(current.getByText(WORDS.en.now)).toBeVisible()
    await expect(current.getByRole('button', { name: WORDS.en.link })).toHaveCount(0)
    await expect(current).toContainText(c.a.email)
    const other = candidate(page, c.b)
    await expect(other).toContainText(c.b.email)
    expect(plain(await other.innerText()).replace(/\D/g, '')).toContain(c.b.tel.slice(1))
    await other.getByRole('button', { name: WORDS.en.link }).click()

    await expect(page.getByRole('status').filter({ hasText: WORDS.en.changed })).toContainText(
      c.b.name,
    )
    // The booking's email is neither record's: no warning.
    await expect(page.getByText(WORDS.en.sameEmail)).toHaveCount(0)
    row = await opened(page, c, c.b.name)
    await expect(row.getByText(c.b.name, { exact: true }).first()).toBeVisible()
    await expect(row.getByText(c.a.name)).toHaveCount(0)
    if (state !== 'booked') await expect(row).toContainText('900,000')

    expect(booking(c.visit.id)).toMatchObject({
      patient_id: c.b.id,
      visit_state: before.visit_state,
      arrived_at: before.arrived_at,
      status: 'booked',
    })
    await portalShows(browser, c.a, 'nowhere')
    await portalShows(browser, c.b, where)
    if (state !== 'booked') {
      expect(payments(c.visit.id)).toHaveLength(1)
      await page.goto(`/en/staff/patients/${String(c.b.id)}/visits/`)
      await expect(page.getByRole('main')).toContainText('900,000')
      await page.goto(`/en/staff/patients/${String(c.a.id)}/visits/`)
      await expect(page.getByRole('main')).not.toContainText('900,000')
    }
    for (const who of [c.a, c.b])
      expect(await history(browser, who), who.name).toContain('Visit linked to another record')
    await c.desk.close()
  })

  test(`BA-143 remove a link, ${said}: the question names the record, then the visit is in nobody's portal, not cancelled, with its payment`, async ({
    page,
    browser,
  }) => {
    const c = await wrongLink(state)
    if (state !== 'booked') await pay(c.desk, c.visit.id)
    await portalShows(browser, c.a, where)

    await page.setViewportSize(PHONE_VIEW)
    await deskOn(page)
    await removeLink(await opened(page, c, c.a.name)).click()
    const question = page.getByRole('heading', { level: 1, name: WORDS.en.question })
    await expect(question).toContainText(c.a.name)
    expect(plain(await question.innerText())).toContain(c.a.number)
    await expect(page.getByText(WORDS.en.stays)).toBeVisible()
    await expect(page.getByText(WORDS.en.again)).toHaveCount(state === 'booked' ? 0 : 1)

    // "Cancel" goes back and changes nothing.
    await page.getByRole('link', { name: WORDS.en.cancel, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/en/staff/day/${c.visit.date}/$`))
    expect(booking(c.visit.id).patient_id).toBe(c.a.id)

    await removeLink(await opened(page, c, c.a.name)).click()
    await page.getByRole('button', { name: WORDS.en.remove, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/en/staff/day/${c.visit.date}/`))
    const row = await opened(page, c, `Sample ${c.visit.last}`)
    await expect(row.getByRole('link', { name: WORDS.en.another })).toHaveCount(0)
    await expect(row.getByRole('link', { name: WORDS.en.remove })).toHaveCount(0)

    expect(booking(c.visit.id)).toMatchObject({
      patient_id: null,
      visit_state: null,
      arrived_at: null,
      in_exam_at: null,
      status: 'booked',
    })
    if (state !== 'booked') {
      expect(payments(c.visit.id)).toHaveLength(1)
      await expect(row).toContainText('900,000')
    }
    await portalShows(browser, c.a, 'nowhere')
    await portalShows(browser, c.b, 'nowhere')
    expect(await history(browser, c.a)).toContain('Visit’s link to the record removed')
    await c.desk.close()
  })
}

// ---------- The earlier record's agreement and email (R70a: two conditions, neither on the other) ----------

for (const action of ['change', 'removal'] as const) {
  for (const consent of ['booking', 'desk'] as const) {
    for (const sameEmail of [true, false]) {
      const agreement = consent === 'booking' ? 'from this booking' : 'from elsewhere'
      const emails = sameEmail ? 'equal' : 'different'
      test(`BA-143, R70a after a ${action}: A's agreement ${agreement}, emails ${emails}: ${consent === 'booking' ? 'it is cleared' : 'it stays'}, ${sameEmail ? 'with' : 'without'} the warning`, async ({
        page,
      }) => {
        const c = await wrongLink('booked', { consent, sameEmail })
        const had = record(c.a.id)
        await deskOn(page)
        const at = `/en/staff/bookings/${String(c.visit.id)}`
        if (action === 'change') {
          await page.goto(`${at}/link/`)
          await candidate(page, c.b).getByRole('button', { name: WORDS.en.link }).click()
          await expect(page.getByRole('status').filter({ hasText: WORDS.en.changed })).toBeVisible()
        } else {
          await page.goto(`${at}/unlink/`)
          await page.getByRole('button', { name: WORDS.en.remove, exact: true }).click()
        }
        await expect(page).toHaveURL(new RegExp(`/en/staff/day/${c.visit.date}/`))

        const warning = page.getByRole('status').filter({ hasText: WORDS.en.sameEmail })
        if (sameEmail) {
          await expect(warning).toContainText(c.a.name)
          await warning.getByRole('link', { name: WORDS.en.checkEmail }).click()
          await expect(page).toHaveURL(new RegExp(`/en/staff/patients/${String(c.a.id)}/`))
          await expect(page.getByRole('main')).toContainText(c.a.email)
        } else {
          // The page has arrived (its h1) before the absence is read.
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          await expect(warning).toHaveCount(0)
        }

        const shown = await agreementOf(page, c.a)
        if (consent === 'booking') expect(shown).toBe('Not recorded')
        else {
          expect(shown).not.toBe('Not recorded')
          expect(record(c.a.id).consent_at).toBe(had.consent_at)
          expect(record(c.a.id).consent_source).toBe(had.consent_source)
        }
        expect(record(c.a.id).email, "A's email is never changed").toBe(c.a.email)
        await c.desk.close()
      })
    }
  }
}

// ---------- Refusals ----------

test('BA-143: after "seen" there is no control, the link page and the question lead to the day, and a sent form is refused', async ({
  page,
}) => {
  const c = await wrongLink('in_exam')
  const at = `/en/staff/bookings/${String(c.visit.id)}`
  await deskOn(page)
  await page.goto(`${at}/link/`)
  const stale = await page.context().newPage()
  await stale.goto(`${at}/unlink/`)
  const sent = await c.desk.post(`/staff/bookings/${String(c.visit.id)}/state/`, { state: 'seen' })
  expect(sent.status()).toBe(303)

  // Both pages were opened while the visit could still be corrected.
  await candidate(page, c.b).getByRole('button', { name: WORDS.en.link }).click()
  await expect(page.getByRole('alert')).toContainText(WORDS.en.seen)
  await expect(page.getByRole('button', { name: WORDS.en.link })).toHaveCount(0)
  await stale.getByRole('button', { name: WORDS.en.remove, exact: true }).click()
  await expect(stale.getByRole('alert')).toContainText(WORDS.en.seen)
  await stale.close()

  const row = await opened(page, c, c.a.name)
  await expect(anotherLink(row)).toHaveCount(0)
  await expect(removeLink(row)).toHaveCount(0)
  for (const path of [`${at}/link/`, `${at}/unlink/`]) {
    await page.goto(path)
    await expect(page).toHaveURL(new RegExp(`/en/staff/day/${c.visit.date}/`))
  }
  expect(
    (
      await c.desk.post(`${at}/link/`, { patient: String(c.b.id), replace: String(c.a.id) })
    ).status(),
  ).toBe(409)
  expect((await c.desk.post(`${at}/unlink/`, { patient: String(c.a.id) })).status()).toBe(409)
  expect(booking(c.visit.id)).toMatchObject({ patient_id: c.a.id, visit_state: 'seen' })
  await c.desk.close()
})

test('BA-143: a doctor has no control on the visit and every direct request is refused', async ({
  page,
}) => {
  const c = await wrongLink('booked')
  await deskOn(page, 'en', SEEDED.doctor)
  const row = await opened(page, c, c.a.name)
  await expect(anotherLink(row)).toHaveCount(0)
  await expect(removeLink(row)).toHaveCount(0)

  const doc = await doctor()
  const at = `/en/staff/bookings/${String(c.visit.id)}`
  // The doctor is sent home without the page; the same requests as a POST are refused with 403.
  for (const path of [`${at}/link/`, `${at}/unlink/`]) {
    const answer = await doc.get(path)
    expect([answer.status(), answer.headers().location], path).toEqual([303, '/en/staff/'])
    expect(await answer.text(), path).not.toContain(c.a.number)
  }
  expect(
    (await doc.post(`${at}/link/`, { patient: String(c.b.id), replace: String(c.a.id) })).status(),
  ).toBe(403)
  expect((await doc.post(`${at}/unlink/`, { patient: String(c.a.id) })).status()).toBe(403)
  expect(booking(c.visit.id).patient_id).toBe(c.a.id)
  await doc.close()
  await c.desk.close()
})

test('BA-143: a page opened before somebody else changed the link says so and changes nothing', async ({
  page,
}) => {
  const c = await wrongLink('booked')
  const third = await person(c.desk, address(), c.b.tel)
  const at = `/en/staff/bookings/${String(c.visit.id)}`
  await deskOn(page)
  await page.goto(`${at}/unlink/`)
  const linkPage = await page.context().newPage()
  await linkPage.goto(`${at}/link/`)
  const moved = await c.desk.post(`${at}/link/`, {
    patient: String(c.b.id),
    replace: String(c.a.id),
  })
  expect(moved.status()).toBe(303)

  await page.getByRole('button', { name: WORDS.en.remove, exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(WORDS.en.notLinked)
  await candidate(linkPage, third).getByRole('button', { name: WORDS.en.link }).click()
  await expect(linkPage.getByRole('alert')).toContainText(WORDS.en.already)
  await expect(candidate(linkPage, c.b).getByText(WORDS.en.now)).toBeVisible()
  expect(booking(c.visit.id).patient_id).toBe(c.b.id)
  await c.desk.close()
})

test('BA-143: a forged or foreign request changes no link', async () => {
  const c = await wrongLink('booked')
  const at = `/staff/bookings/${String(c.visit.id)}`
  const csrf = csrfIn(await (await c.desk.get('/password/')).text())
  const forms: [string, Record<string, string>][] = [
    [`${at}/link/`, { patient: String(c.b.id), replace: String(c.a.id) }],
    [`${at}/unlink/`, { patient: String(c.a.id) }],
  ]
  for (const [path, form] of forms) {
    expect((await c.desk.send(path, { ...form, csrf: 'forged' })).status(), path).toBe(403)
    const foreign = await c.desk.http.post(path, {
      form: { ...form, csrf },
      headers: { Origin: 'http://elsewhere.invalid' },
      maxRedirects: 0,
    })
    expect(foreign.status(), path).toBe(403)
  }
  // The other patient, signed in as themself, cannot take or free the visit.
  const patient = await Actor.signedIn(c.b.number, c.b.password)
  for (const [path, form] of forms)
    expect((await patient.post(path, form)).status(), path).toBe(403)
  expect(textOf(await (await patient.get('/portal/visits/')).text())).toContain(WORDS.fa.noNext)
  expect(booking(c.visit.id).patient_id).toBe(c.a.id)
  await patient.close()
  await c.desk.close()
})

// ---------- Keyboard, without script, axe and 320 px ----------

/** Presses Tab until this control has the focus. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 150; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab never reaches the control')
}

for (const script of [true, false]) {
  test.describe(script ? 'with script' : 'without script', () => {
    test.use({ javaScriptEnabled: script })

    test(`BA-143, DS-161: the link is changed (after a search) and then removed by keyboard alone, ${script ? 'with' : 'without'} script, in Persian`, async ({
      page,
    }) => {
      const c = await wrongLink('arrived')
      // A record that only a search finds: none of the visit's phone, name or number.
      const found = await person(c.desk, address())
      const t = WORDS.fa
      await deskOn(page, 'fa')
      await page.goto(`/staff/day/${c.visit.date}/`)
      const row = visitRow(page, c.a.name)
      const sum = row.locator('summary.v__sum')
      if (await sum.isVisible()) {
        await tabTo(page, sum)
        await page.keyboard.press('Enter')
      }
      const more = row.getByText(t.more, { exact: true })
      if (await more.isVisible()) {
        await tabTo(page, more)
        await page.keyboard.press('Enter')
      }
      await tabTo(page, anotherLink(row, 'fa'))
      await page.keyboard.press('Enter')
      await expect(page.getByRole('heading', { level: 1, name: t.linkHeading })).toBeVisible()

      const search = page.getByRole('search')
      const field = search.getByRole(script ? 'combobox' : 'textbox').first()
      await tabTo(page, field)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type(found.number)
      const press = search.getByRole('button', { name: t.search, exact: true })
      await tabTo(page, press)
      await page.keyboard.press('Enter')
      const results = page.getByRole('region', { name: 'نتیجهٔ جست‌وجو' })
      const link = results.getByRole('button', { name: t.link, exact: true })
      await tabTo(page, link)
      await page.keyboard.press('Enter')
      await expect(page.getByText(t.changed)).toBeVisible()
      expect(booking(c.visit.id)).toMatchObject({ patient_id: found.id, visit_state: 'arrived' })

      const again = await opened(page, c, found.name, 'fa')
      await tabTo(page, removeLink(again, 'fa'))
      await page.keyboard.press('Enter')
      await expect(page.getByText(t.again)).toBeVisible()
      await tabTo(page, page.getByRole('button', { name: t.remove, exact: true }))
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(new RegExp(`/staff/day/${c.visit.date}/`))
      expect(booking(c.visit.id)).toMatchObject({ patient_id: null, visit_state: null })
      await c.desk.close()
    })
  })
}

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function sound(page: Page, what: string) {
  await settled(page)
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    what,
  ).toEqual([])
  expect(await sideways(page), `${what}: no sideways scroll`).toBeLessThanOrEqual(0)
}

for (const lang of ['fa', 'en'] as const) {
  test(`DS-161 at 320 px (${lang}): the link page, the question and the day after each change pass axe and do not scroll sideways`, async ({
    page,
  }) => {
    const c = await wrongLink('arrived', { sameEmail: true })
    const t = WORDS[lang]
    const at = `${t.prefix}/staff/bookings/${String(c.visit.id)}`
    await page.setViewportSize({ width: 320, height: 640 })
    await deskOn(page, lang)
    const row = await opened(page, c, c.a.name, lang)
    await expect(anotherLink(row, lang)).toBeVisible()
    await sound(page, 'the opened visit')
    await page.goto(`${at}/link/`)
    await sound(page, 'the link page')
    await candidate(page, c.b).getByRole('button', { name: t.link }).click()
    await expect(page.getByText(t.sameEmail)).toBeVisible()
    await sound(page, 'the day after a change, with the warning')
    await page.goto(`${at}/unlink/`)
    // A change keeps the visit arrived, so the question still says that it goes back to "booked".
    await expect(page.getByText(t.again)).toBeVisible()
    await sound(page, 'the question')
    await page.getByRole('button', { name: t.remove, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/staff/day/${c.visit.date}/`))
    await sound(page, 'the day after a removal')
    expect(booking(c.visit.id).patient_id).toBeNull()
    await c.desk.close()
  })
}
