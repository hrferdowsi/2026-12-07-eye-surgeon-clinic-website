// cr-8: the permission table of business-plan.md section 4, F ("Who may do what"), BA-46, as one
// matrix. Every portal page is opened by each role and by a stranger, and every portal form is sent
// by direct request (with that session's own csrf value) by each role the table marks "no". The
// records the refused requests name are made here and read again afterwards: nothing changed.
import { expect, test } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  admin,
  assistant,
  doctor,
  loginIdOf,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sql,
  word,
} from './cr8-support.js'

type Role = 'admin' | 'doctor' | 'assistant' | 'patient'
const ROLES: Role[] = ['admin', 'doctor', 'assistant', 'patient']
const A: Role[] = ['admin']
const AD: Role[] = ['admin', 'doctor']
const AS: Role[] = ['admin', 'assistant']
const STAFF: Role[] = ['admin', 'doctor', 'assistant']
const P: Role[] = ['patient']

async function actors(): Promise<Record<Role, Actor> & { patientId: number }> {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await desk.close()
  return {
    admin: await admin(),
    doctor: await doctor(),
    assistant: await assistant(),
    patient: p.actor,
    patientId: p.id,
  }
}

/** The pages a role may open answer 200; every other role is sent away or refused, and a stranger
 *  is sent to sign in (P6, P8). */
test('BA-46, P6, P8: every portal page opens for the roles of the permission table and for no other, in fa and en', async () => {
  const who = await actors()
  const stranger = await Actor.make()
  const pid = String(who.patientId)
  const pages: [string, Role[]][] = [
    ['/portal/', P],
    ['/portal/visits/', P],
    ['/portal/record/', P],
    ['/portal/details/', P],
    ['/portal/details/change/', P],
    ['/portal/people/new/', P],
    ['/portal/book/', P],
    ['/staff/find/', STAFF],
    ['/staff/patients/new/', AS],
    [`/staff/patients/${pid}/links/new/`, AS],
    ...['details', 'visits', 'care', 'private', 'messages', 'talk', 'path', 'links'].map(
      (section): [string, Role[]] => [`/staff/patients/${pid}/${section}/`, STAFF],
    ),
    ['/staff/messages/', STAFF],
    ['/staff/follow-ups/', STAFF],
    ['/staff/doctors/', STAFF],
    ['/staff/admin-requests/', STAFF],
    ['/staff/change-requests/', AS],
    ['/staff/admin/', A],
    ['/staff/admin/users/', A],
    ['/staff/admin/users/new/', A],
    ['/staff/admin/act/', A],
    ['/staff/admin/merge/', A],
    ['/staff/admin/audit/', A],
    ['/staff/admin/figures/', A],
  ]
  const wrong: string[] = []
  for (const prefix of ['', '/en']) {
    for (const [path, allowed] of pages) {
      const url = prefix + path
      for (const role of ROLES) {
        const status = (await who[role].get(url)).status()
        const ok = allowed.includes(role) ? status === 200 : [303, 403].includes(status)
        if (!ok) wrong.push(`${role} GET ${url}: ${String(status)}`)
      }
      const answer = await stranger.get(url)
      if (answer.status() !== 303 || answer.headers().location !== `${prefix}/sign-in/`)
        wrong.push(
          `stranger GET ${url}: ${String(answer.status())} ${answer.headers().location ?? ''}`,
        )
    }
  }
  expect(wrong).toEqual([])
  await Promise.all([...ROLES.map((r) => who[r].close()), stranger.close()])
})

test('BA-46, BA-47, P6, P8: every form a role may not send is refused by direct request, and nothing changes', async () => {
  const who = await actors()
  const stranger = await Actor.make()
  const desk = who.assistant
  const other = await newPatient(desk, { login: 'new' })
  const pid = String(other.id)
  const lid = String(loginIdOf(other.number))
  const staff = await newStaff('doctor')
  await staff.actor.close()
  const staffLid = String(loginIdOf(staff.email))
  const booking = await officeBooking()
  const bid = String(booking.id)
  sql(`UPDATE booking SET patient_id = ${pid} WHERE id = ${bid}`)
  const note = `Sample ${word()}`
  const wrote = await who.doctor.post(`/staff/patients/${pid}/care/`, {
    text: note,
    heading: 'visit',
  })
  expect(wrote.status(), 'the doctor writes a care note').toBe(303)
  const nid = String(must(sql(`SELECT id FROM note WHERE text = ${q(note)}`)[0], 'the note').id)
  const reason = `Sample ${word()}`
  const raised = await desk.post('/staff/admin-requests/', {
    kind: 'delete',
    patient: pid,
    reason,
  })
  expect(raised.status(), 'the assistant asks to delete').toBe(303)
  const rid = String(
    must(sql(`SELECT id FROM admin_request WHERE reason = ${q(reason)}`)[0], 'the request').id,
  )
  const [someDoctor] = sql('SELECT id FROM doctor WHERE id > 1 ORDER BY id LIMIT 1')
  const did = String(must(someDoctor, 'a doctor').id)

  const state = () =>
    JSON.stringify([
      sql(`SELECT * FROM patient WHERE id = ${pid}`),
      sql(`SELECT * FROM booking WHERE id = ${bid}`),
      sql(`SELECT * FROM note WHERE patient_id = ${pid} ORDER BY id`),
      sql(`SELECT * FROM patient_message WHERE patient_id = ${pid} ORDER BY id`),
      sql(`SELECT * FROM login_patient WHERE patient_id = ${pid} ORDER BY login_id`),
      sql(`SELECT * FROM admin_request WHERE id = ${rid} OR patient_id = ${pid} ORDER BY id`),
      sql(`SELECT * FROM login WHERE id IN (${lid}, ${staffLid}) ORDER BY id`),
    ])
  const before = state()

  const forms: [string, Role[], Record<string, string>?][] = [
    ['/staff/patients/new/', AS, { first: 'Sample', last: word(), tel: '09120000000' }],
    [`/staff/patients/${pid}/details/`, AS, { first: 'Changed', last: other.last }],
    [`/staff/patients/${pid}/details/verify/`, AS],
    [`/staff/patients/${pid}/care/`, STAFF, { text: 'refused', heading: 'visit' }],
    [`/staff/patients/${pid}/private/`, STAFF, { text: 'refused' }],
    [`/staff/patients/${pid}/talk/`, STAFF, { text: 'refused', kind: 'message' }],
    [`/staff/patients/${pid}/path/`, AD, { stage: 'operated' }],
    [`/staff/patients/${pid}/path/next-step/`, AD, { text: 'refused' }],
    [`/staff/patients/${pid}/links/`, AS, { user: other.number, rel: 'parent' }],
    [`/staff/patients/${pid}/links/new/`, AS, { login: other.number, rel: 'mother' }],
    [`/staff/logins/${lid}/password/`, AS, { checked: 'on' }],
    [`/staff/logins/${staffLid}/password/`, A, { checked: 'on' }],
    [`/staff/notes/${nid}/share/`, AD],
    [`/staff/messages/`, STAFF, { text: 'refused' }],
    [`/staff/bookings/${bid}/check-in/`, AS],
    [`/staff/bookings/${bid}/link/`, AS, { patient: pid }],
    [`/staff/bookings/${bid}/state/`, STAFF, { state: 'seen' }],
    [`/staff/bookings/${bid}/payment/`, AS, { state: 'paid', method: 'cash', amount: '1' }],
    [`/staff/bookings/${bid}/fee/`, AD, { mark: 'free' }],
    [`/staff/doctors/${did}/hours/`, AS],
    [`/staff/admin-requests/`, STAFF, { kind: 'general', reason: 'refused' }],
    [`/staff/admin-requests/${rid}/decide/`, A, { decision: 'done', reply: 'refused' }],
    ['/staff/admin/users/new/', A, { role: 'admin', name_fa: 'x', name_en: 'x' }],
    [`/staff/admin/users/${staffLid}/disable/`, A],
    ['/staff/admin/act/', A, { q: 'refused' }],
    [`/staff/admin/act/${lid}/`, A, { reason: 'refused' }],
    ['/staff/admin/merge/confirm/', A, { kept: pid, other: pid }],
    [`/staff/admin/patients/${pid}/archive/`, A],
    ['/portal/visits/cancel/', P, { id: bid }],
    ['/portal/record/reply/', P, { text: 'refused' }],
    ['/portal/details/change/', P, { landline: '02100000000' }],
    ['/portal/people/new/', P, { first: 'Sample', last: word(), rel: 'child' }],
    ['/portal/book/', P, { reason: 'orbit' }],
  ]
  const wrong: string[] = []
  for (const [path, allowed, fields = {}] of forms) {
    for (const role of ROLES.filter((r) => !allowed.includes(r))) {
      const status = (await who[role].post(path, fields)).status()
      if (status !== 403) wrong.push(`${role} POST ${path}: ${String(status)}`)
    }
    const answer = await stranger.send(path, fields)
    if (answer.status() !== 303 || answer.headers().location !== '/sign-in/')
      wrong.push(`stranger POST ${path}: ${String(answer.status())}`)
  }
  expect(wrong).toEqual([])
  expect(state(), 'no record, booking, note, request or login changed').toBe(before)

  // Without the session's csrf value or from another site, an allowed role is refused too (P10).
  const noCsrf = await desk.send(`/staff/patients/${pid}/details/verify/`, {})
  expect(noCsrf.status(), 'no csrf value').toBe(403)
  const foreign = await who.admin.http.post(`${BASE}/staff/patients/${pid}/details/verify/`, {
    form: { csrf: await who.admin.csrf() },
    headers: { Origin: 'https://example.com' },
    maxRedirects: 0,
  })
  expect(foreign.status(), 'another origin').toBe(403)
  expect(state()).toBe(before)

  await Promise.all([...ROLES.map((r) => who[r].close()), stranger.close()])
})
