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
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  patientByLast,
  q,
  sideways,
  sql,
  tokenIn,
  uiSignIn,
  word,
  type Booking,
} from './cr8-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const deskOnScreen = async (page: Page) => {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/day\/$/)
}

const rowOf = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name })
/** The row's first line: the name and the status. */
const headOf = (page: Page, name: string) => rowOf(page, name).getByRole('paragraph').first()

const visit = (id: number) =>
  sql(`SELECT visit_state, patient_id, arrived_at FROM booking WHERE id = ${String(id)}`)[0]

// ---------- BA-60 ----------

/** Saves a new doctor's Saturday hours on the Hours page. */
async function saveSaturday(page: Page, doctor: string) {
  await page.goto('/en/staff/doctors/')
  const line = page.getByRole('row').filter({ hasText: doctor })
  await expect(line).toContainText('No hours recorded')
  await page.getByText(`Record working hours: ${doctor}`).click()
  const saturday = page.getByRole('group', { name: 'Saturday' }).filter({ visible: true })
  await saturday.getByLabel('From').fill('16:00')
  await saturday.getByLabel('To').fill('17:00')
  await page.getByRole('button', { name: 'Save the hours' }).filter({ visible: true }).click()
  await expect(page.getByRole('main').getByRole('status')).toContainText('Saved')
  return line
}

test('BA-60: the Hours page shows the hours just saved for a second doctor', async ({ page }) => {
  const second = await newStaff('doctor')
  await deskOnScreen(page)
  const line = await saveSaturday(page, second.name)
  await expect(line).toContainText('16:00 to 17:00')
  await second.actor.close()
})

/** One doctor's list of a date, reached with "Another date or doctor". */
async function openDoctorDay(page: Page, date: string, doctor: string) {
  const [year = '', month = '', day = ''] = date.split('-')
  await page.goto('/en/staff/day/')
  await page.getByText('Another date or doctor').click()
  await page.getByLabel('Day', { exact: true }).fill(String(Number(day)))
  await page.getByLabel('Month').fill(String(Number(month)))
  await page.getByLabel('Year').fill(year)
  await page.getByLabel('Doctor').selectOption({ label: doctor })
  await page.getByRole('button', { name: 'Show' }).click()
  await expect(page).toHaveURL(new RegExp(`/en/staff/day/${date}/\\d+/$`))
}

async function fillBooking(page: Page, name: string) {
  await page.getByLabel('Patient’s full name').fill(name)
  await page.getByLabel('Phone number').fill(mobile())
  await page.getByRole('group', { name: 'Is this booking for a child?' }).getByLabel('No').check()
  await page.getByLabel('Reason for the visit').selectOption('orbit')
}

const save = (page: Page) => page.getByRole('button', { name: 'Save the booking' }).click()

const at1600 = (page: Page) => page.getByRole('listitem').filter({ hasText: '16:00' })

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
    await at1600(page).getByRole('link', { name: 'Enter a phone booking' }).click()
    await fillBooking(page, first)
    await save(page)
    await expect(headOf(page, first)).toContainText('Booked')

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
    await expect(headOf(page, names[0])).toContainText('Booked')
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
  page.getByRole('listitem').filter({ hasText: b.time }).filter({ hasText: b.name })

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
  ['arrivedToday', /Arrived, since \d{1,2}:\d{2}/],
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
    await expect(page).toHaveURL(/\/en\/staff\/day\/$/)

    for (const [key, status] of SHOWN) {
      const b = seeded(key)
      await page.goto(`/en/staff/day/${b.date}/`)
      // Two doctors' guests share a time, so a row is told apart by the doctor it names.
      const row = seededRow(page, b).filter({
        hasText: `Doctor: ${OTHER_DOCTOR[key] ?? 'Dr Ahmadali Ferdousi'}`,
      })
      await expect(row, key).toHaveCount(1)
      await expect(row.getByRole('paragraph').first(), key).toContainText(status)
      if (b.patient === null) {
        await expect(row.getByRole('link', { name: b.name }), key).toHaveCount(0)
        // A cancelled row carries no such mark in the mockup.
        if (key !== 'cancelledYesterday') {
          await expect(row, key).toContainText('Not linked to a record')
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
    await seededRow(page, linked).getByRole('link').first().click()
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
    await expect(headOf(page, b.name)).toContainText('Not linked to a record')
    await expect(rowOf(page, b.name).getByRole('button', { name: 'Seen' })).toHaveCount(0)
    await rowOf(page, b.name).getByRole('button', { name: 'Check in' }).click()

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
    await expect(headOf(page, full)).not.toContainText(/Arrived/)
    expect(visit(b.id)).toMatchObject({ visit_state: 'booked', patient_id: byPhone.id })
    await rowOf(page, full).getByRole('button', { name: 'Check in' }).click()
    await expect(headOf(page, full)).toContainText(/Arrived, since \d{1,2}:\d{2}/)
    await expect(rowOf(page, full).getByRole('link', { name: full })).toHaveAttribute(
      'href',
      `/en/staff/patients/${String(byPhone.id)}/`,
    )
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
  await rowOf(page, b.name).getByRole('button', { name: 'Check in' }).click()
  await expect(page.getByRole('region', { name: 'Similar records' })).toBeVisible()
  await page.getByRole('link', { name: 'Create a new record' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create a new record')
}

const consent = (page: Page) =>
  page.getByLabel('The patient agrees to the office keeping these details in their record.')
const create = (page: Page) => page.getByRole('button', { name: 'Create the record' }).click()

for (const view of VIEWS) {
  test(`BA-63: a booking that matches nothing gets a new, prefilled record and a one-time password shown once, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const last = word()
    const b = await officeBooking(`Sample ${last}`)
    await deskOnScreen(page)
    await createFromCheckIn(page, b)

    await expect(page.getByLabel('First name')).toHaveValue('Sample')
    await expect(page.getByLabel('Last name')).toHaveValue(last)
    expect(
      (await page.getByLabel('Mobile number').first().inputValue()).replace(/\D/g, ''),
    ).toMatch(new RegExp(`${b.tel.slice(1)}$`))
    expect(await sideways(page)).toBe(0)
    await page.getByLabel('Create an account for this patient').check()
    await consent(page).check()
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
    await expect(headOf(page, b.name)).toContainText(/Arrived, since/)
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
  await consent(page).check()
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
  const b = await officeBooking(`Sample ${last}`)
  await deskOnScreen(page)
  await createFromCheckIn(page, b)
  await page.getByLabel('Link to a guardian’s or companion’s account').check()
  await page.getByLabel('Patient number or email of the guardian’s account').fill(parent.number)
  await page.getByLabel('Guardian’s relationship to the patient').selectOption('mother')
  await consent(page).check()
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
  'sign-in',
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

test('BA-83: a booking referred by "Dr Test" shows the referrer on its row, before and after check-in', async ({
  page,
}) => {
  // The public form's referrer field is cr-8-T20 (BA-81, part 2): the fields are sent as it will
  // send them.
  const guest = await Actor.make()
  const name = `Sample ${word()}`
  const tel = mobile()
  let date = ''
  for (let attempt = 0; attempt < 12 && date === ''; attempt += 1) {
    const html = await (await guest.get('/booking/')).text()
    const free = [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => !tag.includes('disabled'))
      .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
      .filter((v) => v !== '' && v.slice(0, 10) !== KEPT_PHONE && v.slice(0, 10) !== KEPT_DESKTOP)
    const slot = must(free[Math.floor(Math.random() * free.length)], 'a free time')
    const answer = await guest.send('/booking/', {
      form_token: tokenIn(html),
      slot,
      name,
      tel,
      child: 'no',
      reason: 'orbit',
      source: 'doctor',
      ref_name: 'Dr Test',
      consent: 'on',
    })
    if (answer.status() === 409) continue
    expect(answer.status(), 'the public booking').toBe(303)
    date = slot.slice(0, 10)
  }
  await guest.close()
  const desk = await assistant()
  const p = await newPatient(desk, { tel })
  await desk.close()

  await deskOnScreen(page)
  await page.goto(`/en/staff/day/${date}/`)
  await expect(rowOf(page, name)).toContainText('Referred by: Dr Test')
  await rowOf(page, name).getByRole('button', { name: 'Check in' }).click()
  // R70 (1.14.0): before the booking's own day it is only linked; then checked in.
  await page.getByRole('button', { name: 'It is this patient: link' }).click()
  await expect(rowOf(page, `${p.first} ${p.last}`)).toContainText('Referred by: Dr Test')
  await rowOf(page, `${p.first} ${p.last}`).getByRole('button', { name: 'Check in' }).click()
  for (const view of VIEWS) {
    await page.setViewportSize(view.viewport)
    await page.goto(`/en/staff/day/${date}/`)
    await expect(rowOf(page, `${p.first} ${p.last}`), view.name).toContainText(
      'Referred by: Dr Test',
    )
  }
})

// ---------- Reflow ----------

test('BA-62, DS-52: a day with an arrived visit does not scroll sideways at 320 px and 200% text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await deskOnScreen(page)
  const b = seeded('arrivedToday')
  await page.goto(`/en/staff/day/${b.date}/`)
  await expect(seededRow(page, b)).toBeVisible()
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  })
  expect(await sideways(page)).toBe(0)
})
