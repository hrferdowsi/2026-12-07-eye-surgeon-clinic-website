// cr-8, design flow F14, the server side (calendars per doctor, the day for any date, check-in and
// visit states: R57, R68 to R72, R91; BA-46, BA-60 to BA-63). The check-in and new-record screens
// are placeholders in this build (cr-8-T19), so these tests send their forms and read the day list,
// the answers and the records.
import { expect, test, type Page } from '@playwright/test'
import {
  VIEWS,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  doctor,
  KEPT_DAY,
  faDigits,
  guestBooking,
  latinDigits,
  mobile,
  newPatient,
  newStaff,
  otpIn,
  patientByLast,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
  BASE,
  type Actor,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const visit = (id: number) =>
  sql(`SELECT status, visit_state, patient_id, arrived_at FROM booking WHERE id = ${String(id)}`)[0]
const checkIn = (actor: Actor, id: number) => actor.post(`/staff/bookings/${String(id)}/check-in/`)
const state = (actor: Actor, id: number, value: string, back = '') =>
  actor.post(`/staff/bookings/${String(id)}/state/`, { state: value, back })

test('BA-62: a booking without a record is sent to the link page, cannot be "seen", and once linked has arrived with a time', async () => {
  const desk = await assistant()
  const b = await guestBooking()
  const to = await checkIn(desk, b.id)
  expect([to.status(), to.headers().location]).toEqual([
    303,
    `/staff/bookings/${String(b.id)}/link/`,
  ])
  expect(visit(b.id)).toMatchObject({ visit_state: null, patient_id: null })

  for (const value of ['seen', 'in_exam']) {
    expect((await state(desk, b.id, value)).status(), value).toBe(409)
  }
  expect(visit(b.id)?.visit_state).toBeNull()

  const p = await newPatient(desk, { tel: b.tel })
  const linked = await desk.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })
  expect([linked.status(), linked.headers().location]).toEqual([303, `/staff/day/${b.date}/`])
  expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: p.id })
  expect(Number(visit(b.id)?.arrived_at)).toBeGreaterThan(0)
  // A second check-in changes nothing.
  expect((await checkIn(desk, b.id)).status()).toBe(409)

  const doc = await doctor()
  expect((await state(doc, b.id, 'in_exam')).status()).toBe(303)
  expect((await state(doc, b.id, 'seen')).status()).toBe(303)
  expect(visit(b.id)?.visit_state).toBe('seen')
  await Promise.all([desk.close(), doc.close()])
})

test('BA-63: the record made at check-in is linked, checked in and given a login shown once; a similar record is offered first', async () => {
  const desk = await assistant()
  const old = await newPatient(desk)
  const b = await guestBooking(`Sample ${word()}`, old.tel)
  const path = `/staff/bookings/${String(b.id)}/new-patient/`
  const last = b.name.split(' ')[1] ?? ''
  const fields = { first: 'Sample', last, tel: b.tel, consent: 'on', login: 'new' }

  const similar = await desk.post(path, fields)
  expect(similar.status()).toBe(200)
  expect(await similar.text()).not.toContain('data-otp=""')
  expect(patientByLast(last)).toHaveLength(0)
  expect(visit(b.id)?.visit_state).toBeNull()

  const made = await desk.post(path, { ...fields, anyway: 'yes' })
  expect(made.status()).toBe(200)
  const otp = otpIn(await made.text())
  const record = patientByLast(last)[0]
  expect(otp.signIn).toBe(String(record?.number))
  expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: record?.id })

  // Sent again, the booking is already linked: nothing more is made.
  expect((await desk.post(path, { ...fields, anyway: 'yes' })).status()).toBe(409)
  expect(patientByLast(last)).toHaveLength(1)
  await desk.close()
})

test('BA-63: for a child, the record made at check-in is linked to the guardian\u2019s login', async () => {
  const desk = await assistant()
  const parent = await newPatient(desk, { login: 'new' })
  const b = await guestBooking()
  const last = b.name.split(' ')[1] ?? ''
  const made = await desk.post(`/staff/bookings/${String(b.id)}/new-patient/`, {
    first: 'Sample',
    last,
    tel: b.tel,
    consent: 'on',
    login: 'guardian',
    guardian: parent.number,
    rel: 'mother',
  })
  expect(made.status()).toBe(303)
  const record = patientByLast(last)[0]
  expect(visit(b.id)).toMatchObject({ visit_state: 'arrived', patient_id: record?.id })
  expect(
    sql(
      `SELECT x.relationship AS rel FROM login_patient x JOIN login l ON l.id = x.login_id WHERE l.sign_in = ${q(parent.number)} AND x.patient_id = ${String(record?.id)}`,
    ),
  ).toEqual([{ rel: 'mother' }])
  await desk.close()
})

test('BA-46: a doctor cannot check in, link, mark no-show or move; "back" never leaves the day list', async () => {
  const doc = await doctor()
  const desk = await assistant()
  const b = await guestBooking()
  const p = await newPatient(desk)
  expect((await checkIn(doc, b.id)).status()).toBe(403)
  const link = await doc.post(`/staff/bookings/${String(b.id)}/link/`, { patient: String(p.id) })
  expect(link.status()).toBe(403)
  expect((await state(doc, b.id, 'no_show')).status()).toBe(403)
  expect(visit(b.id)).toMatchObject({ visit_state: null, patient_id: null })

  const away = await state(desk, b.id, 'no_show', 'https://evil.example/')
  expect([away.status(), away.headers().location]).toEqual([303, `/staff/day/${b.date}/`])
  expect(visit(b.id)?.visit_state).toBe('no_show')
  expect((await state(desk, b.id, 'booked')).status()).toBe(303)
  expect(visit(b.id)?.visit_state).toBeNull()
  await Promise.all([desk.close(), doc.close()])
})

test('BA-60: each doctor has their own hours and times; a doctor with no hours offers none; the same time is free with another doctor', async () => {
  const desk = await assistant()
  const second = await newStaff('doctor')
  const [row] = sql(
    `SELECT d.id AS id FROM doctor d JOIN login l ON l.id = d.login_id WHERE l.sign_in = ${q(second.email)}`,
  )
  const did = Number(row?.id)
  // A Saturday inside the staff's 45 days that guestBooking() leaves free for this test.
  const date = KEPT_DAY
  const own = `/staff/day/${date}/${String(did)}/`
  // The times of the doctor's list (its booking controls for other doctors are cr-8-T19).
  const times = async () => {
    const html = await (await desk.get(own)).text()
    return [...html.matchAll(/class="row__time">([^<]+)</g)].map((m) => latinDigits(m[1] ?? ''))
  }
  expect(await times()).toEqual([])

  const saved = await desk.post(`/staff/doctors/${String(did)}/hours/`, {
    sat_opens: faDigits('16:00'),
    sat_closes: '17:00',
    slot_minutes: '15',
  })
  expect(saved.status()).toBe(303)
  expect(await times()).toEqual(['16:00', '16:15', '16:30', '16:45'])

  // The seed dates some of Dr Ferdousi's bookings from the real calendar ("next month" is 30 days
  // on), so on some days they fall on this Saturday: take a time that is free for him.
  const taken = sql(
    `SELECT strftime('%H:%M', starts_at + 12600, 'unixepoch') AS t FROM booking WHERE doctor_id = 1 AND status <> 'cancelled' AND date(starts_at + 12600, 'unixepoch') = ${q(date)}`,
  ).map((r) => r.t)
  const time = ['16:00', '16:15', '16:30', '16:45'].find((t) => !taken.includes(t)) ?? '16:00'

  const book = (doctorId: number, name: string) =>
    desk.post('/staff/bookings/', {
      slot: `${date}T${time}`,
      doctor: String(doctorId),
      name,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
    })
  const names = [word(), word(), word()]
  const booked = (name: string) =>
    sql(`SELECT doctor_id FROM booking WHERE name = ${q(name)}`).map((r) => r.doctor_id)
  expect((await book(1, names[0] ?? '')).status()).toBe(303)
  expect((await book(did, names[1] ?? '')).status()).toBe(303)
  expect(booked(names[0] ?? '')).toEqual([1])
  expect(booked(names[1] ?? '')).toEqual([did])
  expect((await book(did, names[2] ?? '')).status()).toBe(409)
  expect(booked(names[2] ?? '')).toEqual([])

  // One doctor's list and every doctor's.
  const mine = await (await desk.get(own)).text()
  expect(mine).toContain(names[1])
  expect(mine).not.toContain(names[0])
  const all = await (await desk.get(`/staff/day/${date}/`)).text()
  expect(all).toContain(names[0])
  expect(all).toContain(names[1])
  expect((await desk.get(`/staff/day/${date}/999999/`)).status()).toBe(404)
  await Promise.all([desk.close(), second.actor.close()])
})

test('R91 (contract): a routine check with the surgeon\u2019s times is refused on the server', async ({
  request,
}) => {
  const page = await (await request.get('/booking/')).text()
  const slot = /name="slot"[^>]*value="([^"]+)"/.exec(page)?.[1] ?? ''
  const name = `Sample ${word()}`
  const answer = await request.post('/booking/', {
    headers: { Origin: BASE, 'X-Forwarded-For': clientAddress() },
    form: { slot, name, tel: mobile(), child: 'no', reason: 'routine', consent: 'on' },
    maxRedirects: 0,
  })
  expect(answer.status()).toBe(422)
  expect(sql(`SELECT id FROM booking WHERE name = ${q(name)}`)).toEqual([])
})

for (const view of VIEWS) {
  test(`BA-61 (${view.name}): a doctor opens the list of yesterday, today and a date next month, with that day's bookings`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    const b = await guestBooking()
    await uiSignIn(page, SEEDED.doctor, SEED_PASSWORD)
    await expect(page).toHaveURL(/\/staff\/day\/$/)
    const listed = (p: Page) => p.getByRole('listitem').filter({ hasText: b.name })
    await page.goto(`/staff/day/${b.date}/`)
    await expect(listed(page)).toBeVisible()
    await page.goto(`/staff/day/${b.date}/1/`)
    await expect(listed(page)).toBeVisible()
    // Yesterday, today and a date past the public page's window all open.
    for (const date of ['2026-12-11', '2026-12-12', '2027-03-15']) {
      const answer = await page.goto(`/staff/day/${date}/`)
      expect(answer?.status(), date).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    }
    expect(await sideways(page)).toBe(0)
  })
}

test('F14: the day list of a date that does not exist is not found', async () => {
  const desk = await assistant()
  expect((await desk.get('/staff/day/2027-02-30/')).status()).toBe(404)
  await desk.close()
})
