// cr-11-T95: the look-up inside two tasks, by keyboard, with scripts on and off, in Persian and
// English: check-in of an unlinked visit (/staff/bookings/{id}/link/, R70) and linking a record to
// an account (/staff/patients/{pid}/links/new/, R65). BA-123 (a guardian's login without a record),
// BA-125 and BA-126 (R106). Every test signs in a staff login of its own and makes the visits,
// records and logins it looks for. Elements are found by role and name.
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  VIEWS,
  assistant,
  clientAddress,
  faDigits,
  latinDigits,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  onToday,
  patientByLast,
  patientWithLogin,
  q,
  sql,
  word,
} from './cr8-support.js'
import {
  LANGS,
  WORDS,
  actorOfDesk,
  choose,
  deskOnScreen,
  prefix,
  type Lang,
} from './cr11-lookup-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const T = {
  en: {
    pick: 'Patient',
    holder: 'Account holder',
    users: 'Matching users',
    checkIn: 'It is this patient: check in',
    linkOnly: 'It is this patient: link',
    results: 'Search results',
    heading: 'Which patient’s record does this booking belong to?',
    newRecord: 'Create a new record',
    openLink: 'Link to another account',
    link: 'Link',
    rel: /^How they are related to/,
    chooseHolder: 'Choose the account holder from the list.',
    noUser: (t: string) =>
      `No user found for "${t}". Check the spelling, or search by sign-in number. A patient without an account is not listed here.`,
    noPatient: (t: string) => `No patient found for "${t}".`,
  },
  fa: {
    pick: 'بیمار',
    holder: 'صاحب حساب',
    users: 'کاربران پیداشده',
    checkIn: 'همین بیمار است: پذیرش',
    linkOnly: 'همین بیمار است: وصل به پرونده',
    results: 'نتیجهٔ جست‌وجو',
    heading: 'این نوبت به پروندهٔ کدام بیمار مربوط است؟',
    newRecord: 'ساختن پروندهٔ تازه',
    openLink: 'وصل کردن به حسابی دیگر',
    link: 'وصل کردن',
    rel: /^نسبت او با/,
    chooseHolder: 'صاحب حساب را از فهرست انتخاب کنید.',
    noUser: (t: string) =>
      `کاربری برای «${t}» پیدا نشد. املا را بررسی کنید یا با شمارهٔ ورود جست‌وجو کنید. بیماری که حساب ندارد در این فهرست نیست.`,
    noPatient: (t: string) => `بیماری برای «${t}» پیدا نشد`,
  },
} as const

const main = (page: Page) => page.getByRole('main')
const shown = (lang: Lang, s: string) => (lang === 'fa' ? faDigits(s) : s)
const linkPath = (lang: Lang, booking: number) =>
  `${prefix(lang)}/staff/bookings/${String(booking)}/link/`
const recordPath = (lang: Lang, pid: number) => `${prefix(lang)}/staff/patients/${String(pid)}/`

const combo = (page: Page, label: string, list: string) => {
  const options = page.getByRole('listbox', { name: list, exact: true })
  return {
    field: page.getByRole('combobox', { name: label, exact: true }),
    list: options,
    options: options.getByRole('option'),
    plain: page.getByRole('textbox', { name: label, exact: true }),
  }
}
const patientField = (page: Page, lang: Lang) => combo(page, T[lang].pick, WORDS[lang].list)
const holderField = (page: Page, lang: Lang) => combo(page, T[lang].holder, T[lang].users)
/** The person chosen, under the look-up's own label. */
const chosenGroup = (page: Page, label: string) =>
  page.getByRole('group', { name: label, exact: true })

const visit = (id: number) =>
  sql(`SELECT patient_id, visit_state, status FROM booking WHERE id = ${String(id)}`)[0]
const UNLINKED = { patient_id: null, visit_state: null, status: 'booked' }

const linksOf = (pid: number) =>
  sql(
    `SELECT l.sign_in AS login, x.relationship AS rel FROM login_patient x JOIN login l ON l.id = x.login_id WHERE x.patient_id = ${String(pid)} ORDER BY l.sign_in`,
  )

/** Two records with a surname of their own, and an unlinked visit under another name, so that the
 *  page's own "similar records" list is empty. */
async function checkInSetup(today = true) {
  const desk = await assistant()
  const last = word()
  const wanted = await newPatient(desk, { last })
  const other = await newPatient(desk, { last })
  await desk.close()
  const made = await officeBooking()
  const booking = today ? onToday(made) : made
  return { last, wanted, other, booking }
}

/** A guardian's login with a name, an email and no record of its own (R50, R65): a patient's login
 *  whose own link staff removed. No page names such a login, so the database does. */
async function guardian() {
  const desk = await assistant()
  const p = await newPatient(desk, { login: 'new' })
  const login = sql(`SELECT id FROM login WHERE sign_in = ${q(p.number)}`)[0]
  const removed = await desk.post(`/staff/patients/${String(p.id)}/links/`, {
    op: 'remove',
    login: String(login?.id),
  })
  expect(removed.status()).toBe(303)
  await desk.close()
  const name = `Guardian ${word()}`
  const email = `${word()}@example.com`
  sql(
    `UPDATE login SET name_fa = ${q(name)}, name_en = ${q(name)}, email = ${q(email)} WHERE id = ${String(login?.id)}`,
  )
  return { name, email, signIn: p.number }
}

async function child() {
  const desk = await assistant()
  const made = await newPatient(desk)
  await desk.close()
  return made
}

/** Types into the account holder's look-up and gives the server's answer to exactly that text. */
async function typeHolder(page: Page, field: Locator, text: string) {
  const answered = page.waitForResponse(
    (r) =>
      r.url().includes('/staff/suggest/logins/') &&
      new URLSearchParams(r.request().postData() ?? '').get('q') === text,
  )
  await field.fill(text)
  return (await answered).text()
}

/** The linking page, reached from the record's links section by keyboard. */
async function openLinkPage(page: Page, lang: Lang, pid: number) {
  await page.goto(`${recordPath(lang, pid)}links/`)
  await page.getByRole('link', { name: T[lang].openLink, exact: true }).press('Enter')
  await expect(page).toHaveURL(new RegExp(`${recordPath(lang, pid)}links/new/$`))
}

// ---------- BA-125: check-in ----------

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-125 (${lang}, ${view.name}): at check-in a suggestion fills the field with name and number, focus is on "change", change empties it, nobody is checked in until the button is pressed`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const { last, wanted, booking } = await checkInSetup()
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(linkPath(lang, booking.id))
      const { field, list, options } = patientField(page, lang)
      const change = page.getByRole('button', { name: WORDS[lang].change, exact: true })
      const chosen = chosenGroup(page, T[lang].pick)
      const number = shown(lang, wanted.number)
      // The field opens with the booking's name.
      await expect(field).toHaveValue(booking.name)

      await field.focus()
      await field.fill(last)
      await expect(options.filter({ hasText: last })).toHaveCount(2)
      await choose(page, field, list, number)
      await expect(change).toBeFocused()
      await expect(chosen).toContainText(`Sample ${last}`)
      await expect(chosen).toContainText(number)
      await expect(field).toBeHidden()
      expect(visit(booking.id)).toEqual(UNLINKED)

      await change.press('Enter')
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('')
      await expect(chosen).toBeHidden()

      await field.fill(last)
      await expect(options.filter({ hasText: last })).toHaveCount(2)
      await choose(page, field, list, number)
      await expect(change).toBeFocused()
      await page.keyboard.press('Tab')
      const checkIn = chosen.getByRole('button', { name: T[lang].checkIn, exact: true })
      await expect(checkIn).toBeFocused()
      await checkIn.press('Enter')
      await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/day/`))
      expect(visit(booking.id)).toEqual({
        patient_id: wanted.id,
        visit_state: 'arrived',
        status: 'booked',
      })
    })
  }

  test(`BA-125 (${lang}): before the visit's day the chosen record is linked and the visit has not arrived`, async ({
    page,
  }) => {
    const { last, wanted, booking } = await checkInSetup(false)
    await deskOnScreen(page, 'admin', lang)
    await page.goto(linkPath(lang, booking.id))
    const { field, list } = patientField(page, lang)
    await field.fill(last)
    await choose(page, field, list, shown(lang, wanted.number))
    const link = chosenGroup(page, T[lang].pick).getByRole('button', {
      name: T[lang].linkOnly,
      exact: true,
    })
    await link.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/day/`))
    expect(visit(booking.id)).toEqual({
      patient_id: wanted.id,
      visit_state: null,
      status: 'booked',
    })
  })

  test(`BA-125 (${lang}): at check-in Enter with nothing highlighted runs the search and chooses nobody, also with one suggestion`, async ({
    page,
  }) => {
    const { wanted, booking } = await checkInSetup()
    await deskOnScreen(page, 'assistant', lang)
    await page.goto(linkPath(lang, booking.id))
    const { field, options } = patientField(page, lang)
    await field.fill(wanted.number)
    await expect(options).toHaveCount(1)
    await field.press('Enter')
    // The results are a heading, which takes the focus (bug cr-11-sit2-accessibility-2-5).
    await expect(
      main(page).getByRole('heading', { name: T[lang].results, exact: true }),
    ).toBeFocused()
    await expect(
      main(page)
        .getByRole('listitem')
        .filter({ hasText: shown(lang, wanted.number) }),
    ).toHaveCount(1)
    await expect(page.getByRole('button', { name: WORDS[lang].change, exact: true })).toBeHidden()
    expect(visit(booking.id)).toEqual(UNLINKED)
    expect(decodeURIComponent(page.url())).not.toContain(wanted.number)
  })
}

test('BA-125: a check-in sent with a patient that does not exist is refused and links nothing', async ({
  page,
}) => {
  const { booking } = await checkInSetup()
  const actor = await actorOfDesk(await deskOnScreen(page))
  const answer = await actor.post(`/en/staff/bookings/${String(booking.id)}/link/`, {
    patient: '999999999',
  })
  expect(answer.status()).toBe(404)
  expect(visit(booking.id)).toEqual(UNLINKED)
  await actor.close()
})

// ---------- BA-126: check-in ----------

for (const lang of LANGS) {
  for (const role of ['admin', 'assistant'] as const) {
    test(`BA-126 (${lang}, ${role}): at check-in nobody found is said in words, and "create a new record" opens the form with the typed name, which is not in the address`, async ({
      page,
    }) => {
      const { booking } = await checkInSetup()
      await deskOnScreen(page, role, lang)
      await page.goto(linkPath(lang, booking.id))
      const { field, list, options } = patientField(page, lang)
      const family = word()
      const typed = `Zzqx ${family}`
      await field.fill(typed)
      await expect(main(page).getByText(T[lang].noPatient(typed)).first()).toBeVisible()
      await expect(options).toHaveCount(1)
      await choose(page, field, list, T[lang].newRecord)
      await expect(page).toHaveURL(
        new RegExp(`${prefix(lang)}/staff/bookings/${String(booking.id)}/new-patient/$`),
      )
      const values = await main(page)
        .getByRole('textbox')
        .evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value))
      expect(values).toContain(family)
      expect(values).toContain('Zzqx')
      expect(decodeURIComponent(page.url())).not.toContain(family)
      expect(patientByLast(family)).toHaveLength(0)
      expect(visit(booking.id)).toEqual(UNLINKED)
    })
  }
}

test('BA-126: a doctor has no check-in page, so no way to create a record from it', async () => {
  const { booking } = await checkInSetup()
  const staff = await newStaff('doctor')
  const answer = await staff.actor.get(`/en/staff/bookings/${String(booking.id)}/link/`)
  // A role that may not open a page is sent away from it, or refused.
  expect([303, 403]).toContain(answer.status())
  expect(answer.headers().location ?? '').not.toContain('/link/')
  expect(await answer.text()).not.toContain(T.en.newRecord)
  await staff.actor.close()
})

// ---------- BA-123: the account holder ----------

test('BA-123: the linking page suggests patient logins only; a guardian without a record is found by name, whole email and sign-in number, with no other detail', async ({
  page,
}) => {
  const parent = await guardian()
  const record = await child()
  const desk = await assistant()
  const tel = mobile()
  const noLogin = await newPatient(desk, { last: word(), tel })
  const patient = await patientWithLogin(desk)
  await desk.close()
  const staff = await newStaff('assistant')
  await staff.actor.close()

  await deskOnScreen(page)
  await openLinkPage(page, 'en', record.id)
  const { field, options } = holderField(page, 'en')

  for (const term of [parent.name, parent.email, parent.signIn]) {
    const body = await typeHolder(page, field, term)
    await expect(options, term).toHaveCount(1)
    await expect(options.first()).toHaveAccessibleName(
      new RegExp(`^${parent.name} Signs in with ${parent.signIn} Patient`),
    )
    // The answer repeats what was typed; the email stands nowhere else in it.
    if (term !== parent.email) expect(body).not.toContain(parent.email)
  }
  // An address one letter short is another address: the email is found only whole.
  await typeHolder(page, field, parent.email.slice(0, -1))
  await expect(options.filter({ hasText: parent.name })).toHaveCount(0)

  // A patient's own login is suggested by their record's name, without their phone.
  const body = await typeHolder(page, field, patient.last)
  await expect(options).toHaveCount(1)
  await expect(options.first()).toContainText(patient.number)
  expect(body).not.toContain(patient.tel)

  // Neither a patient without an account nor a staff login.
  for (const term of [noLogin.last, noLogin.number, staff.email, staff.name]) {
    const answer = await typeHolder(page, field, term)
    await expect(options, term).toHaveCount(0)
    expect(answer).not.toContain(tel)
  }
})

// ---------- BA-125: linking ----------

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-125, BA-123 (${lang}, ${view.name}): a guardian is chosen as account holder by keyboard, focus is on "change", change empties the field, and the link is saved`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const parent = await guardian()
      const record = await child()
      await deskOnScreen(page, 'assistant', lang)
      await openLinkPage(page, lang, record.id)
      const { field, list, options } = holderField(page, lang)
      const chosen = chosenGroup(page, T[lang].holder)
      const change = page.getByRole('button', { name: WORDS[lang].change, exact: true })
      const number = shown(lang, parent.signIn)

      await field.fill(parent.name)
      await expect(options).toHaveCount(1)
      await choose(page, field, list, number)
      await expect(change).toBeFocused()
      await expect(chosen).toContainText(parent.name)
      await expect(chosen).toContainText(number)
      await expect(field).toBeHidden()

      await change.press('Enter')
      await expect(field).toBeFocused()
      await expect(field).toHaveValue('')
      await expect(chosen).toBeHidden()

      await field.fill(parent.name)
      await expect(options).toHaveCount(1)
      await choose(page, field, list, number)
      await expect(change).toBeFocused()
      await page.keyboard.press('Tab')
      const rel = page.getByRole('combobox', { name: T[lang].rel })
      await expect(rel).toBeFocused()
      await rel.selectOption('mother')
      await page.keyboard.press('Tab')
      const link = page.getByRole('button', { name: T[lang].link, exact: true })
      await expect(link).toBeFocused()
      expect(linksOf(record.id)).toEqual([])
      await link.press('Enter')
      await expect(page).toHaveURL(new RegExp(`${recordPath(lang, record.id)}links/#done$`))
      expect(linksOf(record.id)).toEqual([{ login: parent.signIn, rel: 'mother' }])
    })
  }

  test(`BA-125 (${lang}): Enter with one suggestion chooses nobody, and text typed and not chosen is refused beside the field with the relationship kept`, async ({
    page,
  }) => {
    const parent = await guardian()
    const record = await child()
    await deskOnScreen(page, 'assistant', lang)
    await openLinkPage(page, lang, record.id)
    const { field, options } = holderField(page, lang)
    const change = page.getByRole('button', { name: WORDS[lang].change, exact: true })

    await field.fill(parent.name)
    await expect(options).toHaveCount(1)
    await field.press('Enter')
    const row = page.getByRole('radio', { name: new RegExp(parent.name) })
    await expect(row).toBeVisible()
    await expect(row).not.toBeChecked()
    await expect(change).toBeHidden()

    await openLinkPage(page, lang, record.id)
    await field.fill('zzqx')
    await page.getByRole('combobox', { name: T[lang].rel }).selectOption('father')
    await page.getByRole('button', { name: T[lang].link, exact: true }).press('Enter')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(new RegExp(T[lang].chooseHolder))
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('zzqx')
    await expect(page.getByRole('combobox', { name: T[lang].rel })).toHaveValue('father')
    expect(linksOf(record.id)).toEqual([])
    expect(decodeURIComponent(page.url())).not.toContain('zzqx')
  })
}

test('BA-125: a link sent directly to an account that does not exist, or to a staff login, is refused', async ({
  page,
}) => {
  const record = await child()
  const actor = await actorOfDesk(await deskOnScreen(page))
  for (const login of ['99999999', SEEDED.assistant]) {
    const answer = await actor.post(`/en/staff/patients/${String(record.id)}/links/new/`, {
      login,
      rel: 'mother',
    })
    expect(answer.status(), login).toBe(422)
  }
  expect(linksOf(record.id)).toEqual([])
  await actor.close()
})

// ---------- BA-126: linking ----------

for (const lang of LANGS) {
  for (const role of ['admin', 'assistant'] as const) {
    test(`BA-126 (${lang}, ${role}): the linking page says that nobody is found and that a patient without an account is not listed, and offers no new record`, async ({
      page,
    }) => {
      const record = await child()
      await deskOnScreen(page, role, lang)
      await openLinkPage(page, lang, record.id)
      const { field, options } = holderField(page, lang)
      await field.fill('zzqx')
      await expect(main(page).getByText(T[lang].noUser('zzqx')).first()).toBeVisible()
      await expect(options).toHaveCount(0)
      await expect(field).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('button', { name: T[lang].newRecord })).toBeHidden()
      await expect(page.getByRole('link', { name: T[lang].newRecord })).toHaveCount(0)
    })
  }
}

// ---------- BA-125, BA-126 without script ----------

test.describe('with scripts off', () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of LANGS) {
    test(`BA-125 (${lang}): at check-in Search lists the records, none chosen, and the button of one links it and checks it in, by keyboard`, async ({
      page,
    }) => {
      const { last, wanted, booking } = await checkInSetup()
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(linkPath(lang, booking.id))
      const { plain } = patientField(page, lang)
      await plain.fill(last)
      await plain.press('Tab')
      const search = main(page).getByRole('button', { name: WORDS[lang].search, exact: true })
      await expect(search).toBeFocused()
      await search.press('Enter')
      const rows = main(page).getByRole('listitem').filter({ hasText: last })
      await expect(rows).toHaveCount(2)
      expect(visit(booking.id)).toEqual(UNLINKED)
      await expect(plain).toHaveValue(last)
      await rows
        .filter({ hasText: shown(lang, wanted.number) })
        .getByRole('button', { name: T[lang].checkIn, exact: true })
        .press('Enter')
      await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/day/`))
      expect(visit(booking.id)).toEqual({
        patient_id: wanted.id,
        visit_state: 'arrived',
        status: 'booked',
      })
    })

    test(`BA-126 (${lang}): at check-in a search that finds nobody says so, and "create a new record" is still offered`, async ({
      page,
    }) => {
      const { booking } = await checkInSetup()
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(linkPath(lang, booking.id))
      const { plain } = patientField(page, lang)
      const typed = `zzqx ${word()}`
      await plain.fill(typed)
      await plain.press('Enter')
      await expect(main(page).getByText(T[lang].noPatient(typed))).toBeVisible()
      await main(page).getByRole('button', { name: T[lang].newRecord }).press('Enter')
      await expect(page).toHaveURL(new RegExp(`/new-patient/$`))
      expect(decodeURIComponent(page.url())).not.toContain('zzqx')
    })

    test(`BA-125, BA-123 (${lang}): on the linking page Search gives rows with none chosen, one is chosen by Space and linked`, async ({
      page,
    }) => {
      const parent = await guardian()
      const record = await child()
      await deskOnScreen(page, 'assistant', lang)
      await openLinkPage(page, lang, record.id)
      const { plain } = holderField(page, lang)
      await plain.fill(parent.name)
      await main(page).getByRole('button', { name: WORDS[lang].search, exact: true }).press('Enter')
      const row = page.getByRole('radio', { name: new RegExp(parent.name) })
      await expect(row).not.toBeChecked()
      expect(latinDigits(await main(page).innerText())).toContain(parent.signIn)
      await row.press('Space')
      await page.getByRole('combobox', { name: T[lang].rel }).selectOption('guardian')
      await page.getByRole('button', { name: T[lang].link, exact: true }).press('Enter')
      await expect(page).toHaveURL(new RegExp(`${recordPath(lang, record.id)}links/#done$`))
      expect(linksOf(record.id)).toEqual([{ login: parent.signIn, rel: 'guardian' }])
    })

    test(`BA-125, BA-126 (${lang}): on the linking page typed and not chosen is refused beside the field, and a search that finds nobody says who is not listed`, async ({
      page,
    }) => {
      const record = await child()
      await deskOnScreen(page, 'assistant', lang)
      await openLinkPage(page, lang, record.id)
      const { plain } = holderField(page, lang)
      await plain.fill('zzqx')
      await page.getByRole('combobox', { name: T[lang].rel }).selectOption('mother')
      await page.getByRole('button', { name: T[lang].link, exact: true }).press('Enter')
      await expect(plain).toHaveAttribute('aria-invalid', 'true')
      await expect(plain).toHaveAccessibleDescription(new RegExp(T[lang].chooseHolder))
      await expect(plain).toHaveValue('zzqx')
      await expect(main(page).getByText(T[lang].noUser('zzqx'))).toBeVisible()
      await expect(page.getByRole('link', { name: T[lang].newRecord })).toHaveCount(0)
      expect(linksOf(record.id)).toEqual([])
    })
  }
})
