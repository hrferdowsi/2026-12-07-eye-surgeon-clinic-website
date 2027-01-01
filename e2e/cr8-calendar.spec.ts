// cr-8-T29 part 1, design flow F14 on screen (cr-8-T19's pages): a calendar for each doctor, the
// day's list, check-in with linking and with a new record, the reasons and the referrer (R68 to
// R70, R91, R92; BA-60 to BA-63, BA-82, BA-83). The server's refusals of the same flows are in
// cr8-calendars.spec.ts. Not here: the payment state of BA-61 (part 2), and what the record's and
// the portal's pages show (placeholders until cr-8-T15b and cr-8-T27; cr-8-T37).
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  KEPT_DESKTOP,
  KEPT_PHONE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  Actor,
  assistant,
  clientAddress,
  freeSlot,
  handBackWebPlaces,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  onToday,
  patientByLast,
  patientWithLogin,
  q,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  word,
  type Booking,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import { fillName } from './names.js'
import { openTimes, openVisit, visitRow } from './portal-page.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const deskOnScreen = async (page: Page) => {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  // (cr-11, Q9) Staff sign in to their home of cards; the day list is one step on.
  await expect(page).toHaveURL(/\/en\/staff\/$/)
  await page.goto('/en/staff/day/')
}

const rowOf = visitRow
/** Check in, the next step of a booked visit; on a phone the row is opened first. */
async function checkIn(page: Page, name: string) {
  await openVisit(rowOf(page, name))
  await rowOf(page, name).getByRole('button', { name: 'Check in' }).click()
}

const visit = (id: number) =>
  sql(`SELECT visit_state, patient_id, arrived_at FROM booking WHERE id = ${String(id)}`)[0]

/** A booking on the public page's address at a free time of Dr Ferdousi's, with `fields` added to
 *  the form; gives its day. Its place under the daily ceiling (R26a) is given back. */
async function publicBooking(fields: Record<string, string>): Promise<string> {
  const guest = await Actor.make()
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const html = await (await guest.get('/booking/')).text()
    const slot = freeSlot(html)
    const answer = await guest.send('/booking/', {
      form_token: tokenIn(html),
      slot,
      child: 'no',
      reason: 'orbit',
      consent: 'on',
      ...fields,
    })
    if (answer.status() === 409) continue
    expect(answer.status(), 'the public booking').toBe(303)
    expect(answer.headers().location, 'the ticket').toContain('/booking/done/')
    handBackWebPlaces()
    await guest.close()
    return slot.slice(0, 10)
  }
  throw new Error('no free time after 12 tries')
}

// ---------- BA-60 ----------

/** Saves a new doctor's Saturday hours on the Hours page. */
async function saveSaturday(page: Page, doctor: string) {
  await page.goto('/en/staff/doctors/')
  const line = page.getByRole('row').filter({ hasText: doctor })
  await expect(line).toContainText('No hours recorded')
  await line.getByRole('link', { name: 'Record working hours' }).click()
  await expect(page).toHaveURL(/\/staff\/doctors\/\d+\/hours\/$/)
  await page.getByRole('checkbox', { name: 'Saturday' }).check()
  await page.locator('select[name="sat_opens"]').selectOption('16:00')
  await page.locator('select[name="sat_closes"]').selectOption('17:00')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  // the doctor's name stands in it once the server sends it (cr-11-sit3-functional-3)
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    /The weekly hours (of .+ )?are saved\./,
  )
  return line
}

test('BA-60: the Hours page shows the hours just saved for a second doctor', async ({ page }) => {
  const second = await newStaff('doctor')
  await deskOnScreen(page)
  const line = await saveSaturday(page, second.name)
  await expect(line).toContainText('16:00 to 17:00')
  await second.actor.close()
})

/** One doctor's list of a date, reached with the list's date and doctor fields. */
async function openDoctorDay(page: Page, date: string, doctor: string) {
  const [year = '', month = '', day = ''] = date.split('-')
  await page.goto('/en/staff/day/')
  await page.getByLabel('Day', { exact: true }).fill(String(Number(day)))
  await page.getByLabel('Month').fill(String(Number(month)))
  await page.getByLabel('Year').fill(year)
  await page.getByRole('combobox', { name: 'Doctor', exact: true }).selectOption({ label: doctor })
  await page.getByRole('button', { name: 'Show' }).click()
  await expect(page).toHaveURL(new RegExp(`/en/staff/day/${date}/\\d+/$`))
  await openTimes(page)
}

async function fillBooking(page: Page, name: string) {
  await fillName(page, name)
  await page.locator('#n-tel').fill(mobile())
  await page.getByRole('group', { name: 'Is this booking for a child?' }).getByLabel('No').check()
  await page.getByLabel('Reason for the visit').selectOption('orbit')
}

const save = (page: Page) => page.getByRole('button', { name: 'Save the booking' }).click()

const at1600 = (page: Page) => visitRow(page, '16:00')

for (const view of VIEWS) {
  const date = view.viewport.width < 600 ? KEPT_PHONE : KEPT_DESKTOP

  test(`BA-60: a second doctor's hours; 16:00 is booked with both doctors and a third booking is refused, ${view.name}`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(view.viewport)
    const second = await newStaff('doctor')
    await deskOnScreen(page)
    await saveSaturday(page, second.name)

    await openDoctorDay(page, date, second.name)
    for (const time of ['16:00', '16:15', '16:30', '16:45']) {
      await expect(rowOf(page, time)).toContainText('Open')
    }
    await expect(rowOf(page, '17:00')).toHaveCount(0)
    const did = /\/(\d+)\/$/.exec(page.url())?.[1] ?? ''
    expect(await sideways(page)).toBe(0)

    // Dr Ferdousi at 16:00, from the list of every doctor.
    const first = `Sample ${word()}`
    await page.goto(`/en/staff/day/${date}/`)
    await openTimes(page)
    await at1600(page).getByRole('link', { name: 'Enter a phone booking' }).click()
    await fillBooking(page, first)
    await save(page)
    await expect(rowOf(page, first)).toContainText('Booked')

    // The second doctor at 16:00, the form opened in two windows before either is saved.
    const form = `/en/staff/bookings/new/${date}/1600/${did}/`
    const other = await context.newPage()
    const names = [`Sample ${word()}`, `Sample ${word()}`] as const
    await page.goto(form)
    await fillBooking(page, names[0])
    await other.goto(form)
    await fillBooking(other, names[1])
    await save(page)
    await save(other)
    await expect(other.getByRole('alert')).toContainText('This time was taken')

    await page.goto(`/en/staff/day/${date}/${did}/`)
    await expect(rowOf(page, names[0])).toContainText('Booked')
    await expect(rowOf(page, names[1])).toHaveCount(0)
    await expect(rowOf(page, first)).toHaveCount(0)
    await page.goto(`/en/staff/day/${date}/`)
    await expect(rowOf(page, names[0])).toBeVisible()
    await expect(rowOf(page, first)).toBeVisible()
    await other.close()
    await second.actor.close()
  })
}

test('BA-60: "Enter a phone booking" on the second doctor’s own list books that doctor', async ({
  page,
}) => {
  const second = await newStaff('doctor')
  await deskOnScreen(page)
  await saveSaturday(page, second.name)
  // Nothing is saved, so this test shares its date.
  await openDoctorDay(page, KEPT_PHONE, second.name)
  await rowOf(page, '16:45').getByRole('link', { name: 'Enter a phone booking' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Enter a phone booking')
  await expect(page.getByRole('main')).toContainText(`Doctor: ${second.name}`)
  await second.actor.close()
})

// ---------- BA-61 ----------

/** A patient number as a page shows it: grouped, "200 0011". */
const shownNumber = (number: string) => new RegExp(`${number.slice(0, 3)}\\s?${number.slice(3)}`)

/** A booking of the seeded scenario, with its Tehran date. */
function seeded(key: string) {
  const [row] = sql(
    `SELECT b.name AS name, b.starts_at AS at, b.patient_id AS patient, n.number AS number FROM booking b LEFT JOIN issued_number n ON n.patient_id = b.patient_id WHERE b.view_key = ${q(`seed-view-key-${key}`)}`,
  )
  const at = (Number(row?.at) + 210 * 60) * 1000
  expect(at, `the seeded booking ${key}`).toBeGreaterThan(0)
  const iso = new Date(at).toISOString()
  return {
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    name: String(row?.name),
    patient: row?.patient === null ? null : Number(row?.patient),
    number: (row?.number as string | null | undefined) ?? '',
  }
}

const seededRow = (page: Page, b: { time: string; name: string }) =>
  visitRow(page, b.time).filter({ hasText: b.name })

/** Who a seeded row names on the list of every doctor, where it is not Dr Ferdousi. */
const OTHER_DOCTOR: Record<string, string> = {
  routineToday: 'Sample Optometrist',
  secondDoctorToday: 'Dr Sample',
}

const SHOWN: [key: string, status: RegExp][] = [
  ['seenYesterday', /Seen/],
  ['noShowYesterday', /Did not attend/],
  ['cancelledYesterday', /Cancelled/],
  ['bookedToday', /Booked/],
  ['arrivedToday', /In the office/],
  ['inExamToday', /In examination/],
  ['seenToday', /Seen/],
  ['routineToday', /Booked/],
  ['secondDoctorToday', /Booked/],
  ['nextMonth', /Booked/],
]

for (const view of VIEWS) {
  test(`BA-61: a doctor reads yesterday, today and next month, all six statuses, one doctor or all, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(/\/en\/staff\/$/)
    await page.goto('/en/staff/day/')

    for (const [key, status] of SHOWN) {
      const b = seeded(key)
      await page.goto(`/en/staff/day/${b.date}/`)
      // Two doctors' guests share a time, so a row is told apart by the doctor it names.
      const row = seededRow(page, b).filter({
        hasText: OTHER_DOCTOR[key] ?? 'Dr Ahmadali Ferdousi',
      })
      await expect(row, key).toHaveCount(1)
      await expect(row.getByText(status).filter({ visible: true }), key).toHaveCount(1)
      if (b.patient === null) {
        await expect(row.getByRole('link', { name: b.name }), key).toHaveCount(0)
        // A cancelled row carries no such mark in the mockup.
        if (key !== 'cancelledYesterday') {
          // A doctor is told no likely record (R70a).
          await expect(row, key).toContainText('No record yet')
        }
      } else {
        await expect(row, key).toContainText(shownNumber(b.number))
      }
    }
    expect(await sideways(page)).toBe(0)

    // One doctor or all.
    const own = seeded('bookedToday')
    const theirs = seeded('secondDoctorToday')
    const routine = seeded('routineToday')
    await page.goto(`/en/staff/day/${own.date}/1/`)
    await expect(seededRow(page, own)).toHaveCount(1)
    await expect(seededRow(page, own)).not.toContainText('Eye socket')
    await expect(seededRow(page, routine)).toHaveCount(0)
    await page.goto(`/en/staff/day/${theirs.date}/2/`)
    await expect(seededRow(page, theirs)).toHaveCount(1)
    await expect(seededRow(page, theirs)).toContainText('Eye socket')
    await page.goto(`/en/staff/day/${routine.date}/3/`)
    await expect(seededRow(page, routine)).toHaveCount(1)
    await expect(seededRow(page, own)).toHaveCount(0)

    // The mark for a possible operation (R91).
    await page.goto(`/en/staff/day/${own.date}/1/`)
    await expect(seededRow(page, own)).toContainText('Possible operation')

    // A doctor checks nobody in (BA-46) and opens the record from the row.
    await expect(page.getByRole('button', { name: 'Check in' })).toHaveCount(0)
    const linked = seeded('seenToday')
    await openVisit(seededRow(page, linked))
    await seededRow(page, linked)
      .getByRole('link', { name: view.viewport.width < 1024 ? 'Open the record' : linked.name })
      .click()
    await expect(page).toHaveURL(
      new RegExp(`/en/staff/patients/${String(linked.patient)}/(details/)?$`),
    )
  })
}

// ---------- BA-62 ----------

for (const view of VIEWS) {
  test(`BA-62: check-in of an unlinked booking offers the record with that phone first; linked, it has arrived with a time, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const b = await officeBooking()
    const byName = await newPatient(desk, {
      first: 'Sample',
      last: b.name.split(' ')[1] ?? '',
    })
    const byPhone = await newPatient(desk, { tel: b.tel, login: 'new' })
    await desk.close()

    await deskOnScreen(page)
    await page.goto(`/en/staff/day/${b.date}/`)
    // One record by the name, one by the phone (R70a).
    await expect(rowOf(page, b.name)).toContainText('2 possible records')
    await expect(rowOf(page, b.name).getByRole('button', { name: 'Seen' })).toHaveCount(0)
    await checkIn(page, b.name)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Which patient’s record does this booking belong to?',
    )
    const likely = page.getByRole('region', { name: 'Similar records' }).getByRole('listitem')
    await expect(likely).toHaveCount(2)
    await expect(likely.first()).toContainText(shownNumber(byPhone.number))
    await expect(likely.first()).toContainText('phone')
    await expect(likely.nth(1)).toContainText(shownNumber(byName.number))
    expect(await sideways(page)).toBe(0)
    // R70 (1.14.0): before the booking's own day it is only linked and stays booked.
    await likely.first().getByRole('button', { name: 'It is this patient: link' }).click()

    await expect(page).toHaveURL(new RegExp(`/en/staff/day/${b.date}/$`))
    const full = `${byPhone.first} ${byPhone.last}`
    await expect(rowOf(page, full)).not.toContainText(/In the office/)
    expect(visit(b.id)).toMatchObject({ visit_state: null, patient_id: byPhone.id })
    await checkIn(page, full)
    await expect(rowOf(page, full)).toContainText(/arrived \d{1,2}:\d{2}/)
    await expect(rowOf(page, full).filter({ hasText: 'In the office' })).toHaveCount(1)
    await expect(
      rowOf(page, full)
        .locator(`a[href="/en/staff/patients/${String(byPhone.id)}/"]`)
        .filter({ visible: true })
        .first(),
    ).toBeVisible()
    // The record's and the portal's pages are placeholders in this build (cr-8-T37): the visit is
    // read where both take it from.
    expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: byPhone.id })
    expect(Number(visit(b.id)?.arrived_at)).toBeGreaterThan(0)
  })
}

// ---------- BA-63 ----------

/** Check in on the day list, then "Create a new record" on the link page. */
async function createFromCheckIn(page: Page, b: Booking) {
  await page.goto(`/en/staff/day/${b.date}/`)
  await checkIn(page, b.name)
  await expect(page.getByRole('region', { name: 'Similar records' })).toBeVisible()
  await page.getByRole('button', { name: 'Create a new record' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create a new record')
}

const create = (page: Page) => page.getByRole('button', { name: 'Create the record' }).click()

for (const view of VIEWS) {
  test(`BA-63: a booking that matches nothing gets a new, prefilled record and a one-time password shown once, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const last = word()
    const b = onToday(await officeBooking(`Sample ${last}`))
    await deskOnScreen(page)
    await createFromCheckIn(page, b)

    await expect(page.getByLabel('First name', { exact: true })).toHaveValue('Sample')
    await expect(page.getByLabel('Last name', { exact: true })).toHaveValue(last)
    expect((await page.locator('#p-tel').inputValue()).replace(/\D/g, '')).toMatch(
      new RegExp(`${b.tel.slice(1)}$`),
    )
    expect(await sideways(page)).toBe(0)
    await page.getByLabel('Create an account for this patient').check()
    await create(page)

    // The number and the password, once.
    const shown = page.getByRole('definition')
    await expect(shown).toHaveCount(2)
    const record = patientByLast(last)[0]
    await expect(shown.first()).toContainText(shownNumber(String(record?.number)))
    const password = (await shown.nth(1).innerText()).replace(/\s/g, '')
    expect(password.length).toBeGreaterThanOrEqual(8)
    // The slip's mark, so that its absence below means something.
    await expect(page.locator('[data-otp]')).toHaveCount(1)
    expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: record?.id })

    await page.goto(`/en/staff/day/${b.date}/`)
    await expect(rowOf(page, b.name)).toContainText(/In the office/)
    // Neither the form's own address nor the record's shows it again.
    for (const path of [
      `/en/staff/bookings/${String(b.id)}/new-patient/`,
      `/en/staff/patients/${String(record?.id)}/`,
    ]) {
      await page.goto(path)
      await expect(page.getByText(password), path).toHaveCount(0)
      await expect(page.locator('[data-otp]'), path).toHaveCount(0)
    }
    expect(patientByLast(last)).toHaveLength(1)
  })
}

test('BA-63: a similar record is warned about before a second one is made (R61)', async ({
  page,
}) => {
  const desk = await assistant()
  const old = await newPatient(desk)
  await desk.close()
  const last = word()
  const b = await officeBooking(`Sample ${last}`, old.tel)
  await deskOnScreen(page)
  await createFromCheckIn(page, b)
  await create(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'A patient with similar details already exists',
  )
  await expect(page.getByRole('main')).toContainText(shownNumber(old.number))
  expect(patientByLast(last)).toHaveLength(0)
  expect(visit(b.id)?.visit_state).toBeNull()
})

test('BA-63: for a child, the new record is linked to the guardian’s login', async ({ page }) => {
  const desk = await assistant()
  const parent = await newPatient(desk, { login: 'new' })
  await desk.close()
  const last = word()
  const b = onToday(await officeBooking(`Sample ${last}`))
  await deskOnScreen(page)
  await createFromCheckIn(page, b)
  await page.getByLabel('Link to a guardian’s or companion’s account').check()
  await page.getByLabel('Patient number or email of the guardian’s account').fill(parent.number)
  await page.getByLabel('Guardian’s relationship to the patient').selectOption('mother')
  await create(page)

  await expect(page).not.toHaveURL(/new-patient/)
  await expect(page.locator('[data-otp]')).toHaveCount(0)
  const record = patientByLast(last)[0]
  expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: record?.id })
  expect(
    sql(
      `SELECT l.sign_in AS login, x.relationship AS rel FROM login_patient x JOIN login l ON l.id = x.login_id WHERE x.patient_id = ${String(record?.id)}`,
    ),
  ).toEqual([{ login: parent.number, rel: 'mother' }])
})

// ---------- BA-61, BA-82: reasons ----------

test('BA-61, BA-82: the day list names the routine and the post-operation reason, not "Something else"', async ({
  page,
}) => {
  await deskOnScreen(page)
  for (const [key, doctor] of [
    ['routineToday', 3],
    ['arrivedToday', 1],
  ] as const) {
    const b = seeded(key)
    await page.goto(`/en/staff/day/${b.date}/${String(doctor)}/`)
    const row = seededRow(page, b)
    await expect(row).toHaveCount(1)
    await expect.soft(row.getByText('Something else', { exact: true }), key).toHaveCount(0, {
      timeout: 2_000,
    })
  }
})

/** The words the routine reason could appear under, in both languages. */
const ROUTINE = /routine|eye (check|test)|glasses|معاینهٔ معمول|عینک/i
/** The top-level pages that are not an area. */
const OTHER_PAGES = [
  'en',
  'ar',
  'tg',
  'about',
  'abroad',
  'articles',
  'booking',
  'check',
  'office',
  'privacy',
  'questions',
  'request',
  'sign-in',
  // The Persian home (cr-11-T118).
  'fa',
]

for (const prefix of ['', '/en']) {
  test(`BA-82: the routine reason is no area on the home page or in the menu (${prefix === '' ? 'fa' : 'en'})`, async ({
    page,
  }) => {
    for (const view of VIEWS) {
      await page.setViewportSize(view.viewport)
      await page.goto(`${prefix}/`)
      // The menu may be folded at this width: its links are read whether shown or not. An area's
      // page is at the top level, so the top-level pages that are not one of the others are areas.
      const links = await page
        .locator('header a, nav a, main a')
        .evaluateAll((all) =>
          all.map((a) => ({ text: a.textContent, href: a.getAttribute('href') ?? '' })),
        )
      const areas = new Set(
        links
          .flatMap((l) => /^(?:\/en)?\/([a-z-]+)\/$/.exec(l.href)?.[1] ?? [])
          .filter((page) => !OTHER_PAGES.includes(page)),
      )
      expect([...areas].sort(), view.name).toEqual([
        'cataract-lasik-glaucoma',
        'eyelids',
        'laser-vision',
        'orbit',
        'strabismus',
        'tear-ducts',
      ])
      expect(
        links.filter((l) => ROUTINE.test(l.text)),
        view.name,
      ).toEqual([])
    }
    expect((await page.goto(`${prefix}/routine/`))?.status()).toBe(404)
  })
}

// ---------- BA-83 ----------

/** A term and its value among the visit's facts. */
const REFERRED = /Referred by\s*Dr Test/

test('BA-83: a booking referred by "Dr Test" shows the referrer on its row, before and after check-in', async ({
  page,
}) => {
  // The public form's referrer field is cr-8-T20: the fields are sent as it will send them.
  const name = `Sample ${word()}`
  const tel = mobile()
  const date = await publicBooking({ name, tel, source: 'doctor', ref_name: 'Dr Test' })
  const desk = await assistant()
  const p = await newPatient(desk, { tel })
  await desk.close()

  await deskOnScreen(page)
  await page.goto(`/en/staff/day/${date}/`)
  await expect(rowOf(page, name)).toContainText(REFERRED)
  await checkIn(page, name)
  // R70 (1.14.0): before the booking's own day it is only linked; then checked in.
  // Another test's record may agree with this booking too: the button of this test's own record.
  await page
    .getByRole('button', {
      name: 'It is this patient: link',
      description: new RegExp(`Patient number ${p.number}`),
    })
    .click()
  await expect(rowOf(page, `${p.first} ${p.last}`)).toContainText(REFERRED)
  await checkIn(page, `${p.first} ${p.last}`)
  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.goto(`/en/staff/day/${date}/`)
    await expect(rowOf(page, `${p.first} ${p.last}`), view.name).toContainText(REFERRED)
  }
})

// ---------- BA-64 ----------

/** A well-formed patient number that no record has. */
function unknownNumber(): string {
  for (;;) {
    const n = String(1_000_000 + Math.floor(Math.random() * 9_000_000))
    if (sql(`SELECT 1 AS x FROM issued_number WHERE number = ${q(n)}`).length === 0) return n
  }
}

// The optional field itself and the sign-in offer are cr-8-T20's: the field is sent as it will
// send it.
test('BA-64, BA-81: a patient number typed on a booking without an account shows on the staff row as a hint and links nothing; "yes" or "not sure" to the operation question marks the row', async ({
  page,
}) => {
  const desk = await assistant()
  const record = await newPatient(desk)
  await desk.close()
  const unknown = unknownNumber()
  // Another phone than the record's, so only the number could tie them.
  const made = [
    { name: `Sample ${word()}`, patient_no: record.number, op: 'yes' },
    { name: `Sample ${word()}`, patient_no: unknown, op: 'unsure', reason: 'post-op' },
  ]
  const days: string[] = []
  for (const fields of made) days.push(await publicBooking({ ...fields, tel: mobile() }))

  await deskOnScreen(page)
  for (const [i, { name, patient_no }] of made.entries()) {
    for (const view of VIEWS) {
      await page.setViewportSize(view.viewport)
      // Doctor 1's list: the check-up after an operation is offered his times (R91).
      await page.goto(`/en/staff/day/${must(days[i], 'the day')}/1/`)
      const row = rowOf(page, name)
      await expect(row, view.name).toContainText(
        new RegExp(`Patient number the patient typed\\s*${patient_no} \\(not checked\\)`),
      )
      // The number of a record is a likely one; a number nobody has is none (R70a).
      await expect(row, view.name).toContainText(i === 0 ? '1 possible record' : 'No record found')
      await expect(row, view.name).toContainText('Possible operation')
      await expect(row.getByRole('link', { name })).toHaveCount(0)
    }
    expect(sql(`SELECT patient_id FROM booking WHERE name = ${q(name)}`)).toEqual([
      { patient_id: null },
    ])
  }
})

// ---------- BA-81 ----------

for (const [nth, view] of VIEWS.entries()) {
  test(`BA-81 (${view.name}): a time booked on the routine page goes to the optometrist, not to Dr Ferdousi; "no" to the operation question leaves no mark`, async ({
    page,
  }) => {
    const name = `Sample ${word()}`
    await page.setViewportSize(view.viewport)
    await page.goto('/en/booking/routine/')
    const form = page.locator('[data-form-region="booking"]')
    // The two widths run side by side: each takes its own time.
    const time = form.locator('input[name="slot"]:enabled').nth(nth)
    const [date = '', clock = ''] = must(await time.getAttribute('value'), 'a time').split('T')
    // The optometrist's seeded hours: Sunday and Tuesday mornings.
    expect([0, 2], date).toContain(new Date(`${date}T12:00:00Z`).getUTCDay())
    expect(clock >= '10:00' && clock < '12:00', clock).toBe(true)
    await form.locator(`label.slot:has(input[value="${date}T${clock}"])`).click()
    const next = form.getByRole('link', { name: 'Continue' })
    if (await next.isVisible()) await next.click()
    await form.locator('input[name="first"]').fill('Sample')
    await form.locator('input[name="last"]').fill(name.replace('Sample ', ''))
    await form.getByLabel('Number', { exact: true }).fill(mobile())
    await form.getByRole('group', { name: /child/i }).getByLabel('No').check()
    // The public page's own routine reason and question are cr-8-T20's: the server books the
    // routine reason whatever is picked here.
    await form.getByRole('checkbox').check()
    await form.getByRole('button', { name: /send|book/i }).click()
    await expect(page).toHaveURL(/\/en\/booking\/done\//)

    await deskOnScreen(page)
    await page.goto(`/en/staff/day/${date}/3/`)
    await expect(rowOf(page, name)).toContainText(clock)
    await expect(rowOf(page, name)).not.toContainText('Possible operation')
    await page.goto(`/en/staff/day/${date}/1/`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(rowOf(page, name)).toHaveCount(0)
  })
}

test('BA-81: a signed-in patient is routed by the reason: a routine check to the optometrist, a check-up after an operation to Dr Ferdousi; "yes" marks the staff row', async ({
  page,
}) => {
  const desk = await assistant()
  const patient = await patientWithLogin(desk)
  await desk.close()
  const who = { who: String(patient.id) }

  // The portal's own pages are cr-8-T27's (placeholders): the steps are sent to the server, and
  // the free times are read from the public pages, which show the same two calendars.
  const book = async (from: string, fields: Record<string, string>) => {
    const step = await patient.actor.post('/en/portal/book/', { ...who, ...fields })
    expect(step.status(), 'the step with the times').toBe(200)
    for (let attempt = 0; attempt < 12; attempt += 1) {
      // Not the routine page's first week, whose first times the tests above take on screen.
      const html = await (await patient.actor.get(from)).text()
      const slot = freeSlot(html.replace(/<input[^>]*value="2026-12-1[0-9]T[^>]*>/g, ''))
      const answer = await patient.actor.post('/en/portal/book/confirm/', {
        ...who,
        ...fields,
        slot,
      })
      if (answer.status() === 409) continue
      expect(answer.status(), 'the portal booking').toBe(303)
      handBackWebPlaces()
      return slot.slice(0, 10)
    }
    throw new Error('no free time after 12 tries')
  }
  await book('/en/booking/routine/', { reason: 'routine' })
  const date = await book('/booking/', { reason: 'post-op', op: 'yes' })
  await patient.actor.close()
  const rows = sql(
    `SELECT doctor_id, reason, surgery_hint FROM booking WHERE patient_id = ${String(patient.id)} ORDER BY id`,
  )
  expect(rows).toEqual([
    { doctor_id: 3, reason: 'routine', surgery_hint: null },
    { doctor_id: 1, reason: 'post-op', surgery_hint: 'yes' },
  ])

  await deskOnScreen(page)
  await page.goto(`/en/staff/day/${date}/1/`)
  await expect(rowOf(page, `${patient.first} ${patient.last}`)).toContainText('Possible operation')
})

// ---------- Reflow ----------

test('BA-62, DS-52: a day with an arrived visit does not scroll sideways at 320 px and 200% text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await deskOnScreen(page)
  const b = seeded('arrivedToday')
  await gotoInSiteFont(page, `/en/staff/day/${b.date}/`)
  await expect(seededRow(page, b)).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
  expect(await sideways(page)).toBe(0)
})
