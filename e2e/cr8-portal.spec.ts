// cr-8, design flow F15, the patient portal's pages on the server (cr-8-T23): BA-47, BA-65,
// BA-75, BA-78, BA-80 (R57, R72, R82, R86, R90), DS-87. The pages' content is a placeholder in
// this build (cr-8-T27), so these tests read the status of each page and form, the records, and
// that no answer holds what a patient must not see. Each test makes its own patient and bookings.
import { expect, test } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  officeBooking,
  newPatient,
  patientWithLogin,
  q,
  sql,
  word,
} from './cr8-support.js'

const GUARDIAN = SEEDED.guardianNumber

const PAGES = ['/portal/', '/portal/visits/', '/portal/details/', '/portal/details/change/']
const visit = (id: number) =>
  must(sql(`SELECT status, visit_state, patient_id FROM booking WHERE id = ${String(id)}`)[0], 'b')
const requests = (patient: number) =>
  sql(
    `SELECT * FROM admin_request WHERE kind = 'detail_change' AND patient_id = ${String(patient)}`,
  )

async function booked(patient: number) {
  const b = await officeBooking()
  sql(`UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(b.id)}`)
  return b
}

test('BA-78, BA-80: the portal pages open for a patient in fa and en with the test-portal line, and staff and strangers are not let in', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  for (const prefix of ['', '/en']) {
    for (const path of PAGES) {
      const res = await p.actor.get(`${prefix}${path}`)
      expect(res.status(), `${prefix}${path}`).toBe(200)
      expect(await res.text(), `${prefix}${path}`).toContain(prefix === '' ? 'آزمایشی' : 'test')
    }
  }
  for (const path of PAGES) {
    // P8: a refused GET goes to the session's own home.
    const res = await desk.get(path)
    expect([res.status(), res.headers().location], `staff ${path}`).toEqual([303, '/staff/'])
  }
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-47: another patient’s booking is not found for cancel, and another record cannot be opened', async () => {
  const desk = await assistant()
  const mine = await patientWithLogin(desk)
  const theirs = await newPatient(desk)
  const b = await booked(theirs.id)
  const cancel = await mine.actor.post('/portal/visits/cancel/', {
    booking: String(b.id),
    confirm: 'yes',
  })
  expect(cancel.status()).toBe(404)
  expect(visit(b.id).status).toBe('booked')
  const swap = await mine.actor.post('/portal/switch/', {
    patient: String(theirs.id),
    back: 'details',
  })
  expect(swap.status()).toBe(404)
  const details = await (await mine.actor.get('/portal/details/')).text()
  expect(details).not.toContain(theirs.last)
  await Promise.all([desk.close(), mine.actor.close()])
})

test('BA-47: a login with two records opens both and no third; a removed link closes that record', async () => {
  const desk = await assistant()
  const a = await patientWithLogin(desk)
  const b = await newPatient(desk)
  const c = await newPatient(desk)
  const links = `/staff/patients/${String(b.id)}/links/`
  const linked = await desk.post(links, { op: 'add', login: a.number, rel: 'child' })
  expect(linked.status()).toBe(303)
  const visits = {
    a: await booked(a.id),
    b: await booked(b.id),
    c: await booked(c.id),
  }
  // The portal pages are placeholders (cr-8-T27), so "opens" is read from the two requests that
  // name a record or its booking: the switcher, and the "cancel this visit?" question.
  const switchTo = async (patient: number) =>
    (await a.actor.post('/portal/switch/', { patient: String(patient) })).status()
  const askCancel = async (id: number) =>
    (await a.actor.post('/portal/visits/cancel/', { booking: String(id) })).status()

  expect([await switchTo(a.id), await switchTo(b.id), await switchTo(c.id)]).toEqual([
    303, 303, 404,
  ])
  expect([
    await askCancel(visits.a.id),
    await askCancel(visits.b.id),
    await askCancel(visits.c.id),
  ]).toEqual([200, 200, 404])

  const [login] = sql(`SELECT id FROM login WHERE sign_in = ${q(a.number)}`)
  const removed = await desk.post(links, { op: 'remove', login: String(login?.id) })
  expect(removed.status()).toBe(303)
  // The record that was open when the link went is closed too.
  expect((await a.actor.get('/portal/visits/')).status()).toBe(200)
  expect([await switchTo(a.id), await switchTo(b.id)]).toEqual([303, 404])
  expect([await askCancel(visits.a.id), await askCancel(visits.b.id)]).toEqual([200, 404])
  expect(visit(visits.b.id).status).toBe('booked')
  await Promise.all([desk.close(), a.actor.close()])
})

test('BA-57: a guardian with no record of their own signs in and opens only the linked record', async () => {
  // The seeded guardian-only login. Signing in and switching change nothing but its session.
  const own = sql(
    `SELECT l.sign_in AS signIn, x.patient_id AS patient, x.relationship AS rel FROM login l JOIN login_patient x ON x.login_id = l.id JOIN issued_number n ON n.number = l.sign_in WHERE l.sign_in = ${q(GUARDIAN)}`,
  )
  expect(own).toHaveLength(1)
  expect(own[0]?.rel).toBe('guardian')
  const desk = await assistant()
  const other = await newPatient(desk)
  const guardian = await Actor.signedIn(GUARDIAN, SEED_PASSWORD)
  expect((await guardian.get('/portal/')).status()).toBe(200)
  const switchTo = async (patient: number) =>
    (await guardian.post('/portal/switch/', { patient: String(patient) })).status()
  expect([await switchTo(Number(own[0]?.patient)), await switchTo(other.id)]).toEqual([303, 404])
  await Promise.all([desk.close(), guardian.close()])
})

test('BA-65: a patient cancels their own visit after confirming; within 2 hours it is refused', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const b = await booked(p.id)
  const ask = await p.actor.post('/portal/visits/cancel/', { booking: String(b.id) })
  expect(ask.status()).toBe(200)
  expect(visit(b.id).status).toBe('booked')
  const done = await p.actor.post('/portal/visits/cancel/', {
    booking: String(b.id),
    confirm: 'yes',
  })
  expect([done.status(), done.headers().location]).toEqual([303, '/portal/visits/'])
  expect(visit(b.id).status).toBe('cancelled')

  const soon = await booked(p.id)
  // The server's clock is fixed at 2026-12-12 08:00 Tehran: the visit is moved to 09:00.
  const nine = Date.parse('2026-12-12T09:00:00+03:30') / 1000
  sql(
    `UPDATE booking SET starts_at = ${String(nine)} + ${String(soon.id)}, ends_at = ${String(nine + 900)} + ${String(soon.id)} WHERE id = ${String(soon.id)}`,
  )
  const late = await p.actor.post('/portal/visits/cancel/', {
    booking: String(soon.id),
    confirm: 'yes',
  })
  expect(late.status()).toBe(409)
  expect(visit(soon.id).status).toBe('booked')
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-75: a change of landline and insurer makes one request with those two fields; the record keeps the old values, and a second request waits', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const landline = '02188000000'
  const sent = await p.actor.post('/portal/details/change/', {
    landline,
    insurer: 'other',
    number: '1234567',
  })
  expect([sent.status(), sent.headers().location]).toEqual([303, '/portal/details/'])
  const made = requests(p.id)
  expect(made).toHaveLength(1)
  const fields = (JSON.parse(String(made[0]?.proposed)) as { field: string }[]).map((r) => r.field)
  expect(fields.sort()).toEqual(['insurer', 'landline'])
  expect(sql(`SELECT landline, insurer FROM patient WHERE id = ${String(p.id)}`)[0]).toMatchObject({
    landline: null,
    insurer: '',
  })
  const again = await p.actor.post('/portal/details/change/', { city: word() })
  expect(again.status()).toBe(409)
  expect(requests(p.id)).toHaveLength(1)
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-75: a form that changes nothing makes no request', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const none = await p.actor.post('/portal/details/change/', {})
  expect(none.status()).toBe(409)
  expect(requests(p.id)).toHaveLength(0)
  await Promise.all([desk.close(), p.actor.close()])
})

test('BA-57: a patient adds a person, who becomes the open record; a second "self" is refused', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const last = word()
  const birth = { birth_year: '1395', birth_month: '2', birth_day: '10' }
  const form = { first: 'Sample', last, rel: 'child', ...birth }
  const added = await p.actor.post('/portal/people/new/', form)
  expect([added.status(), added.headers().location]).toEqual([303, '/portal/'])
  const child = must(sql(`SELECT id, verified FROM patient WHERE last_name = ${q(last)}`)[0], 'c')
  expect(child.verified).toBe(0)
  const self = await p.actor.post('/portal/people/new/', { ...form, last: word(), rel: 'self' })
  expect(self.status()).toBe(409)
  await Promise.all([desk.close(), p.actor.close()])
})
