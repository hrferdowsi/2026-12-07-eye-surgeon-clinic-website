// cr-8-T5: the permission table through the Worker's fetch handler on local D1 (R57, R87, BA-46;
// openapi.yaml P8, P11, P14; architecture D35, D37; standards 13g "Access" and definition of done
// item 7). One row per action and role, named `R87: <action> <role>`: a role marked `no` gets 403
// on a POST and a redirect to its home on a GET, and no row changes. This cycle covers the actions
// of the routes wired in cycle 1; each later task adds its rows here (and cr-8-T16 the acting
// admin). Also: every portal route names its access, and the audit lines of sign-in, sign-out and
// password change hold no password, phone or email (R88).
import type { Role } from '@clinic/shared/core'
import { NAMES, PHONES, SLOT } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { allows, inArea, isPortalPath, PERMISSIONS, policyOf, type Action } from '../src/access.js'
import type { RouteTable } from '../src/http/routes.js'
import { hashPassword } from '../src/password.js'
import { encode, rows } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import {
  addRequest,
  cookieOf,
  FORM,
  insertAccount,
  insertBooking,
  insertClosure,
  SAME,
  signedIn,
  STAFF_KEY,
  staffWorker,
  tehran,
} from './helpers/staff.js'
import { insertPatient } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const ROLES: readonly Role[] = ['admin', 'doctor', 'assistant', 'patient']
const PASSWORD = 'a password for every role'
const HASH = await hashPassword(PASSWORD, STAFF_KEY)
/** Sign-ins per role: a patient by number, staff by email (R50). */
const SIGN_IN: Record<Role, string> = {
  admin: 'admin@example.com',
  doctor: 'doctor@example.com',
  assistant: 'assistant@example.com',
  patient: '2000015',
}

/** Every table a refused request must leave as it was (the session's last_seen_at aside). */
const WATCHED = [
  'booking',
  'closure',
  'site_switch',
  'request',
  'login',
  'staff_notice',
  'audit',
  'patient',
  'login_patient',
  'note',
  'issued_number',
  'doctor',
  'doctor_hours',
]

async function snapshot(t: TestWorker): Promise<string> {
  const out: Record<string, unknown> = {}
  for (const table of WATCHED)
    out[table] = await rows(t.db, `SELECT * FROM ${table} ORDER BY rowid`)
  return JSON.stringify(out)
}

/** A worker with a login of `role`, signed in. */
async function as(role: Role) {
  const t = await staffWorker(d1())
  await insertAccount(t.db, role === 'patient' ? SIGN_IN.patient : `${role}-login`, HASH, {
    role,
    ...(role === 'patient' ? {} : { email: SIGN_IN[role] }),
  })
  return signedIn(t, SIGN_IN[role], PASSWORD)
}

let records = 0
/** A record to open, with its own number. */
const record = (t: TestWorker) => {
  records += 1
  return insertPatient(t.db, {
    number: String(2_900_000 + records),
    first: 'Sample',
    last: 'Access',
    key: 'sampleaccess',
  })
}

/** (cr-8-T26) A general note on a new record by the login that acts: the acted-as login while
 *  acting (the one that is not the admin), else the admin. */
const ownNote = async (t: TestWorker): Promise<number> => {
  const pid = await record(t)
  const made = await t.db
    .prepare(
      `INSERT INTO note (patient_id, kind, text, author, created_at)
       SELECT ?1, 'general', 'Sample note', id, 0 FROM login ORDER BY role = 'admin', id LIMIT 1
       RETURNING id`,
    )
    .bind(pid)
    .first<{ id: number }>()
  if (made === null) throw new Error('note not stored')
  return made.id
}

/** (cr-8-T17) A second calendar, with no hours. */
const secondDoctor = async (t: TestWorker): Promise<number> => {
  const made = await t.db
    .prepare(
      "INSERT INTO doctor (title, name_fa, name_en, active, created_at) VALUES ('optometrist', 'نمونه', 'Sample', 1, 0) RETURNING id",
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  return made.id
}

/** (cr-8-T18) A booked booking on doctor 1, unlinked. */
const booking = (t: TestWorker) => insertBooking(t.db, bookingRow(tehran(SLOT)))

/** (cr-8-T23) A record linked to the patient login when there is one (its own record). */
const ownRecord = async (t: TestWorker): Promise<number> => {
  const id = await record(t)
  await t.db
    .prepare(
      `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
       SELECT id, ?1, 'self', 0 FROM login WHERE sign_in = ?2`,
    )
    .bind(id, SIGN_IN.patient)
    .run()
  return id
}

interface Case {
  action: Action
  method: 'GET' | 'POST'
  /** What the case needs in the database; returns the path. */
  setup: (t: TestWorker) => Promise<string>
  body?: Record<string, string>
  /** Where the action's name does not say which area the path is in. */
  area?: 'portal'
  /** (cr-11-T108) Someone else's: a role whose policy is `own` is refused (BA-147). */
  foreign?: boolean
  /** (cr-11-T45) The configuration's switch is off, so the admin is refused too. */
  switchedOff?: boolean
}

const may = (role: Role, c: Case): boolean => {
  if (c.switchedOff === true) return false
  const policy = policyOf(role, c.action)
  return policy !== 'no' && !(c.foreign === true && policy === 'own')
}

const CASES: Case[] = [
  {
    action: 'own.password',
    method: 'POST',
    // Field errors only: the action is allowed, nothing is saved.
    setup: () => Promise.resolve('/password/'),
    body: { current: 'x', new: 'short', again: 'short' },
  },
  { action: 'own.profile', method: 'GET', setup: () => Promise.resolve('/staff/profile/') },
  {
    action: 'own.profile',
    method: 'GET',
    setup: () => Promise.resolve('/portal/profile/'),
    area: 'portal',
  },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/day/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/week/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/requests/') },
  // (cr-11-T111, Q20) The list of online services: every staff role sees it, the desk changes it.
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/switches/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/switches/') },
  {
    action: 'site.switches',
    method: 'POST',
    setup: () => Promise.resolve('/staff/switches/'),
    body: { change: 'booking.public:ar=0' },
  },
  {
    action: 'patients.search',
    method: 'POST',
    setup: () => Promise.resolve('/staff/find/'),
    body: { q: '12345678' },
  },
  // (cr-11-T77, Q15) The look-up that suggests: a patient login gets no names.
  {
    action: 'patients.search',
    method: 'POST',
    setup: () => Promise.resolve('/staff/suggest/patients/'),
    body: { q: 'sample', place: 'find' },
  },
  // (cr-11-T79, Q15) Logins: linking for the desk, acting for the admin.
  {
    action: 'links.edit',
    method: 'POST',
    setup: () => Promise.resolve('/staff/suggest/logins/'),
    body: { q: 'sample' },
  },
  {
    action: 'admin.act',
    method: 'POST',
    setup: () => Promise.resolve('/staff/suggest/users/'),
    body: { q: 'sample' },
  },
  // (openapi 1.11.0, cr-8-sit3-accessibility-3) The Patients page.
  { action: 'patients.search', method: 'GET', setup: () => Promise.resolve('/staff/find/') },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: () => Promise.resolve('/staff/bookings/'),
    body: {
      slot: SLOT,
      name: NAMES.fa2,
      tel: PHONES.landlineLocal,
      child: 'no',
      reason: 'orbit',
      note: '',
    },
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) =>
      `/staff/bookings/${String(await insertBooking(t.db, bookingRow(tehran(SLOT))))}/cancel/`,
    body: { free: 'free' },
  },
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: () => Promise.resolve(`/staff/bookings/new/${SLOT.slice(0, 10)}/1615/`),
  },
  // (1.17.0, change request follow-up-book-link) An unknown follow-up: 404 for a role allowed.
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: () => Promise.resolve('/staff/follow-ups/999999/book/'),
  },
  // openapi.yaml 1.8.1, x-action of the cr-1 to cr-7 staff paths: a doctor may not edit, delete,
  // book from a request, mark a call request or reopen a closure.
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) =>
      `/staff/bookings/${String(await insertBooking(t.db, bookingRow(tehran(SLOT))))}/edit/`,
    body: { name: NAMES.fa2, tel: PHONES.landlineLocal, child: 'no', note: '' },
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) =>
      `/staff/bookings/${String(await insertBooking(t.db, bookingRow(tehran(SLOT))))}/delete/`,
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) => `/staff/requests/${String(await addRequest(t.db))}/edit/`,
    body: { name: NAMES.fa2, tel: PHONES.mobile2, note: '' },
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) => `/staff/requests/${String(await addRequest(t.db))}/delete/`,
  },
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: async (t) => `/staff/requests/${String(await addRequest(t.db))}/book/`,
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) => `/staff/requests/${String(await addRequest(t.db))}/called/`,
  },
  {
    action: 'calendar.days',
    method: 'POST',
    foreign: true,
    setup: async (t) =>
      `/staff/closures/${String(
        await insertClosure(t.db, {
          starts_at: tehran(SLOT),
          ends_at: tehran(SLOT) + 3600,
          note: '',
          created_by: null,
          created_at: tehran(SLOT) - 86_400,
        }),
      )}/reopen/`,
  },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/closures/') },
  {
    action: 'calendar.view',
    method: 'GET',
    setup: () => Promise.resolve('/staff/closures/2026-12-14/office/'),
  },
  {
    action: 'calendar.view',
    method: 'POST',
    setup: () => Promise.resolve('/staff/closures/go/'),
    body: { who: 'office', date: '2026-12-14' },
  },
  {
    action: 'calendar.days',
    method: 'POST',
    foreign: true,
    setup: () => Promise.resolve('/staff/closures/openings/'),
    body: { date: '2026-12-17', doctors: '1', from: '10:00', to: '12:00' },
  },
  // cr-8-T10 to T12: records, links, one-time passwords, the portal's people, the admin.
  {
    action: 'patients.create',
    method: 'POST',
    setup: () => Promise.resolve('/staff/patients/new/'),
    body: { first: 'Sample', last: 'Access', email: 'access.sample@example.com', consent: 'on' },
  },
  {
    action: 'patients.create',
    method: 'GET',
    setup: () => Promise.resolve('/en/staff/patients/new/'),
  },
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => `/staff/patients/${String(await record(t))}/details/`,
  },
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => `/staff/patients/${String(await record(t))}/links/`,
  },
  // (1.20.0, D43) The conversation's older lines: the same permission as the section.
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => {
      const patient = await record(t)
      const line = await t.db
        .prepare(
          `INSERT INTO patient_message (patient_id, author, is_question, text, created_at)
           VALUES (?1, (SELECT min(id) FROM login), 0, 'Sample line', 1) RETURNING id`,
        )
        .bind(patient)
        .first<{ id: number }>()
      return `/staff/patients/${String(patient)}/talk/before/${String(line?.id ?? 0)}/`
    },
  },
  {
    action: 'patients.edit',
    method: 'POST',
    setup: async (t) => `/staff/patients/${String(await record(t))}/details/verify/`,
  },
  {
    action: 'patients.edit',
    method: 'POST',
    setup: async (t) => `/staff/patients/${String(await record(t))}/details/`,
    body: { first: 'Sample', last: 'Changed', email: 'changed.sample@example.com' },
  },
  {
    action: 'links.edit',
    method: 'POST',
    setup: async (t) => `/staff/patients/${String(await record(t))}/links/`,
    body: { op: 'own_login' },
  },
  {
    action: 'logins.issue_otp',
    method: 'POST',
    setup: async (t) =>
      `/staff/logins/${String(await insertAccount(t.db, '2000099', HASH, { role: 'patient' }))}/password/`,
    body: { checked: 'yes', form_token: 'access-issue-token01' },
  },
  { action: 'portal.view', method: 'GET', setup: () => Promise.resolve('/portal/') },
  {
    action: 'portal.view',
    method: 'POST',
    setup: () => Promise.resolve('/portal/switch/'),
    body: { patient: '999999' },
  },
  {
    action: 'portal.add_person',
    method: 'POST',
    setup: () => Promise.resolve('/en/portal/people/new/'),
    // No birth date: field errors (422), so an allowed role is told apart from home.
    body: { first: 'Sample', last: 'Child', rel: 'child' },
  },
  // cr-8-T24: booking in the portal.
  { action: 'portal.book', method: 'GET', setup: () => Promise.resolve('/portal/book/') },
  {
    action: 'portal.book',
    method: 'POST',
    setup: () => Promise.resolve('/portal/book/'),
    body: { who: '999999', reason: 'eyelids' },
  },
  {
    action: 'portal.book',
    method: 'POST',
    setup: () => Promise.resolve('/en/portal/book/confirm/'),
    body: { who: '999999', reason: 'eyelids', slot: '2026-12-19T16:00' },
  },
  { action: 'portal.view', method: 'GET', setup: () => Promise.resolve('/portal/book/done/') },
  { action: 'admin.view', method: 'GET', setup: () => Promise.resolve('/staff/admin/') },
  // cr-8-T38: the users table, its export and the audit log view.
  { action: 'admin.users', method: 'GET', setup: () => Promise.resolve('/staff/admin/users/') },
  {
    action: 'admin.users',
    method: 'POST',
    setup: () => Promise.resolve('/staff/admin/users/'),
    body: { role: 'doctor' },
  },
  {
    action: 'admin.users',
    method: 'GET',
    setup: () => Promise.resolve('/en/staff/admin/users/page/1/'),
  },
  {
    action: 'admin.export',
    method: 'POST',
    setup: () => Promise.resolve('/staff/admin/users/export/'),
    body: { role: 'patient' },
  },
  { action: 'admin.audit', method: 'GET', setup: () => Promise.resolve('/staff/admin/audit/') },
  {
    action: 'admin.audit',
    method: 'POST',
    setup: () => Promise.resolve('/en/staff/admin/audit/'),
    body: { action: 'sign_in' },
  },
  {
    action: 'admin.audit',
    method: 'GET',
    setup: () => Promise.resolve('/staff/admin/audit/page/1/'),
  },
  {
    action: 'admin.staff_logins',
    method: 'POST',
    setup: () => Promise.resolve('/staff/admin/users/new/'),
    body: {
      role: 'assistant',
      name_fa: 'منشی نمونه',
      name_en: 'Sample',
      email: 'new.assistant@example.com',
    },
  },
  {
    action: 'admin.staff_logins',
    method: 'POST',
    setup: async (t) =>
      `/staff/admin/users/${String(await insertAccount(t.db, 'staff.sample@example.com', HASH, { role: 'assistant', email: 'staff.sample@example.com' }))}/disable/`,
  },
  {
    action: 'calendar.days',
    method: 'POST',
    foreign: true,
    setup: () => Promise.resolve('/staff/closures/'),
    body: { date: '2026-12-14', span: 'hours', from: '16:00', to: '17:00' },
  },
  // cr-8-T17: doctors and their hours; the staff booking form of a doctor.
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/staff/doctors/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/doctors/') },
  {
    action: 'calendar.hours',
    method: 'POST',
    foreign: true,
    setup: async (t) => `/staff/doctors/${String(await secondDoctor(t))}/hours/`,
    body: { sat_opens: '16:00', sat_closes: '17:00', slot_minutes: '15' },
  },
  // (cr-11-T144, BA-157) The page of the weekly hours: a doctor, their own only.
  {
    action: 'calendar.hours',
    method: 'GET',
    foreign: true,
    setup: async (t) => `/staff/doctors/${String(await secondDoctor(t))}/hours/`,
  },
  {
    action: 'calendar.hours',
    method: 'GET',
    foreign: true,
    setup: async (t) => `/en/staff/doctors/${String(await secondDoctor(t))}/hours/`,
  },
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: async (t) => `/staff/bookings/new/2026-12-14/1615/${String(await secondDoctor(t))}/`,
  },
  // cr-8-T18: the day of any date and doctor, check-in, link, new record at the desk, states.
  {
    action: 'calendar.view',
    method: 'GET',
    setup: () => Promise.resolve('/en/staff/day/2027-03-01/1/'),
  },
  {
    action: 'calendar.view',
    method: 'POST',
    setup: () => Promise.resolve('/staff/day/go/'),
    body: { year: '1405', month: '10', day: '1', doctor: 'all' },
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/check-in/`,
  },
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: async (t) => `/en/staff/bookings/${String(await booking(t))}/link/`,
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/link/`,
    body: { q: 'نمونه' },
  },
  {
    action: 'patients.create',
    method: 'GET',
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/new-patient/`,
  },
  {
    action: 'patients.create',
    method: 'POST',
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/new-patient/`,
    // No consent: field errors (422), nothing stored for an allowed role.
    body: { first: 'Sample', last: 'Desk', email: 'desk.sample@example.com' },
  },
  {
    action: 'visits.state',
    method: 'POST',
    // `seen` on an unlinked booking: 409 not_linked for every role allowed; nothing changes.
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/state/`,
    body: { state: 'seen' },
  },
  // cr-8-T23: the patient portal's visits, cancel, details and change request.
  { action: 'portal.view', method: 'GET', setup: () => Promise.resolve('/portal/visits/') },
  {
    action: 'portal.book',
    method: 'POST',
    // A booking of a record linked to the patient login: the question page (200) for it.
    setup: async (t) => {
      const id = await booking(t)
      await t.db
        .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
        .bind(await ownRecord(t), id)
        .run()
      return '/portal/visits/cancel/'
    },
    // The first booking of a fresh database.
    body: { booking: '1' },
  },
  {
    action: 'portal.view',
    method: 'GET',
    setup: async (t) => {
      await ownRecord(t)
      return '/en/portal/details/'
    },
  },
  {
    action: 'portal.change_request',
    method: 'GET',
    setup: async (t) => {
      await ownRecord(t)
      return '/portal/details/change/'
    },
  },
  {
    action: 'portal.change_request',
    method: 'POST',
    // An invalid postal code: 422 for the patient, nothing stored.
    setup: async (t) => {
      await ownRecord(t)
      return '/portal/details/change/'
    },
    body: { postal: '12' },
  },
  // cr-8-T17b (openapi 1.9.0): a booking moved to another doctor; admin and assistant only.
  {
    action: 'visits.check_in',
    method: 'POST',
    // To doctor 1, where it is: the same 303 and nothing changes for a role allowed.
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/move/`,
    body: { doctor: '1' },
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    // To the second calendar (id 2), which has no hours: 409 taken for a role allowed.
    setup: async (t) => {
      await secondDoctor(t)
      return `/en/staff/bookings/${String(await booking(t))}/move/`
    },
    body: { doctor: '2' },
  },
  // cr-11-T116 (Q22, BA-158): a visit moved to another time; admin and assistant only.
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/time/`,
  },
  {
    action: 'visits.check_in',
    method: 'POST',
    // No time chosen: 422 for a role allowed; nothing changes.
    setup: async (t) => `/en/staff/bookings/${String(await booking(t))}/time/`,
    body: {},
  },
  // cr-8-T25: payments (admin, assistant), fees (admin, doctor), the record's visits section.
  {
    action: 'payments.record',
    method: 'POST',
    // A booking not checked in: 409 for a role allowed; nothing written.
    setup: async (t) => `/staff/bookings/${String(await booking(t))}/payment/`,
    body: { paid: 'paid', amount: '1500000', pay_method: 'cash' },
  },
  {
    action: 'payments.fee',
    method: 'POST',
    // The normal fee on a booking that has none: 303 for a role allowed; nothing changes.
    setup: async (t) => `/en/staff/bookings/${String(await booking(t))}/fee/`,
    body: { fee: 'normal' },
  },
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => `/en/staff/patients/${String(await record(t))}/visits/`,
  },
  // cr-8-T26: notes on a record (write: all staff; edit, versions: author or admin; share: a
  // doctor's own general note or the admin), and the portal's "my records".
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => `/staff/patients/${String(await record(t))}/care/`,
  },
  {
    action: 'patients.open',
    method: 'GET',
    setup: async (t) => `/en/staff/patients/${String(await record(t))}/private/`,
  },
  {
    action: 'notes.write',
    method: 'POST',
    // No text: 422 for a role allowed; nothing stored.
    setup: async (t) => `/staff/patients/${String(await record(t))}/care/`,
    body: { text: '' },
  },
  {
    action: 'notes.write',
    method: 'POST',
    setup: async (t) => `/staff/patients/${String(await record(t))}/private/`,
    body: { text: '' },
  },
  {
    action: 'notes.edit',
    method: 'POST',
    setup: async (t) => `/staff/notes/${String(await ownNote(t))}/edit/`,
    body: { text: '' },
  },
  {
    action: 'notes.share',
    method: 'POST',
    // Unshare a note not shared: 303 for a role allowed; nothing changes.
    setup: async (t) => `/staff/notes/${String(await ownNote(t))}/unshare/`,
  },
  {
    action: 'notes.versions',
    method: 'GET',
    setup: async (t) => `/staff/notes/${String(await ownNote(t))}/versions/`,
  },
  { action: 'portal.view', method: 'GET', setup: () => Promise.resolve('/portal/record/') },
  // cr-8-T18, P1: the cr-7 staff paths under /en/.
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/day/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/week/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/requests/') },
  { action: 'calendar.view', method: 'GET', setup: () => Promise.resolve('/en/staff/closures/') },
  {
    action: 'visits.check_in',
    method: 'GET',
    setup: async (t) => `/en/staff/bookings/${String(await booking(t))}/cancel/`,
  },
  // (cr-11-T45, R103) The patient asks; only the admin deletes and reads sealed records.
  {
    action: 'portal.erase_request',
    method: 'POST',
    setup: async (t) => {
      await ownRecord(t)
      return '/portal/erase/'
    },
    body: { sure: 'yes' },
  },
  {
    action: 'admin.erase',
    method: 'GET',
    setup: async (t) => `/staff/admin/patients/${String(await record(t))}/erase/`,
  },
  {
    action: 'admin.erase',
    method: 'POST',
    // No condition met: the admin gets 422, and every other role 403.
    setup: async (t) => `/staff/admin/patients/${String(await record(t))}/erase/`,
    body: {},
  },
  { action: 'admin.erase', method: 'GET', setup: () => Promise.resolve('/staff/admin/sealed/') },
  { action: 'admin.erase', method: 'GET', setup: () => Promise.resolve('/staff/admin/sealed/1/') },
  {
    action: 'admin.erase',
    method: 'POST',
    // 403 also for the admin here: the switch is off. So the row is the refusal of the others.
    setup: async (t) => `/staff/admin/sealed/${String(await record(t))}/`,
    body: {},
    switchedOff: true,
  },
]

/** P8: the area an action's routes are in. */
const areaOfCase = (c: Case) =>
  c.area === 'portal' || c.action.startsWith('portal.')
    ? 'portal'
    : c.action.startsWith('admin.')
      ? 'admin'
      : c.action === 'own.password'
        ? 'account'
        : 'staff'

/** Runs `c` on the signed-in `s` whose pages are `role`'s: allowed, it is not refused and does not
 *  go home; refused, a GET goes home (or, `getRefused` 403, is refused) and a POST is 403, and no
 *  row changes. */
async function check(
  s: Awaited<ReturnType<typeof as>>,
  c: Case,
  role: Role,
  allowed: boolean,
  getRefused: 'home' | 403 = 'home',
): Promise<void> {
  const url = await c.setup(s)
  const before = await snapshot(s)
  const res = c.method === 'GET' ? await s.get(url) : await s.post(url, c.body ?? {})
  const home = `${url.startsWith('/en/') ? '/en' : ''}${role === 'patient' ? '/portal/' : '/staff/'}`
  if (allowed) {
    expect(res.statusCode, url).not.toBe(403)
    if (res.statusCode === 303) expect(res.headers.location).not.toBe(home)
    expect(res.statusCode).toBeLessThan(500)
    return
  }
  // (cr-11-T144) A doctor on another's calendar is 403 to a GET too: the area is theirs.
  if (c.method === 'GET' && getRefused === 'home' && !(c.foreign === true && role === 'doctor')) {
    expect(res.statusCode, url).toBe(303)
    expect(res.headers.location).toBe(home)
  } else {
    expect(res.statusCode, url).toBe(403)
  }
  expect(await snapshot(s)).toBe(before)
}

describe('cr-8-T5: the permission table, through the fetch handler (R87, BA-46)', () => {
  for (const c of CASES) {
    for (const role of ROLES) {
      // P8: the table, inside the role's area (an admin reaches the portal's actions only while
      // acting as a patient, cr-8-T16).
      const allowed = may(role, c) && inArea(role, areaOfCase(c))
      it(`R87: ${c.action} ${role} (${c.method}, ${allowed ? 'allowed' : 'refused'})`, async () => {
        await check(await as(role), c, role, allowed)
      })
    }
  }

  it('P8: a staff session GET of a patient page goes to /staff/; its POST is 403', async () => {
    const s = await as('assistant')
    expect((await s.get('/portal/')).headers.location).toBe('/staff/')
    expect((await s.get('/en/portal/visits/')).headers.location).toBe('/en/staff/')
    expect((await s.post('/portal/switch/', { patient: '1' })).statusCode).toBe(403)
  })

  it('P8: /staff/admin/ is the admin’s only: a doctor GET goes home, a POST is 403', async () => {
    const s = await as('doctor')
    expect((await s.get('/staff/admin/')).headers.location).toBe('/staff/')
    expect((await s.post('/staff/admin/users/', {})).statusCode).toBe(403)
    const admin = await as('admin')
    // cr-8-T12: the admin's home (AdminHomeVM).
    expect((await admin.get('/staff/admin/')).statusCode).toBe(200)
  })

  it('P8: a patient session GET of a staff page goes to /portal/, under /en to /en/portal/', async () => {
    const s = await as('patient')
    expect((await s.get('/staff/')).headers.location).toBe('/portal/')
    expect((await s.get('/en/staff/day/')).headers.location).toBe('/en/portal/')
  })
})

/** (cr-8-T16) An admin signed in and acting as a login of `role` (R58, P13). */
async function actingAs(role: Exclude<Role, 'admin'>) {
  const s = await as('admin')
  const login = await insertAccount(
    s.db,
    role === 'patient' ? SIGN_IN.patient : `${role}-login`,
    HASH,
    {
      role,
      ...(role === 'patient' ? {} : { email: SIGN_IN[role] }),
    },
  )
  const started = await s.post(`/staff/admin/act/${String(login)}/`, {
    reason: 'Checking the access table',
  })
  expect(started.statusCode).toBe(303)
  return s
}

describe('cr-8-T16: the permission table again, as an admin acting as each role (R58, P13)', () => {
  for (const c of CASES) {
    for (const role of ['doctor', 'assistant', 'patient'] as const) {
      // The acted-as role's outcome, except what P13 refuses while acting: the own password and
      // every /staff/admin/ path (403, GET included).
      const area = areaOfCase(c)
      // (cr-11-T45, Q10) Asking for a deletion too.
      const refusedWhileActing =
        c.action === 'own.password' || c.action === 'portal.erase_request' || area === 'admin'
      const allowed = !refusedWhileActing && may(role, c) && inArea(role, area)
      it(`R58: ${c.action} acting as ${role} (${c.method}, ${allowed ? 'allowed' : 'refused'})`, async () => {
        await check(await actingAs(role), c, role, allowed, area === 'admin' ? 403 : 'home')
      })
    }
  }
})

describe('cr-8-T5: the table as data (user note 2, D35)', () => {
  it('the admin column allows every action', () => {
    for (const action of Object.keys(PERMISSIONS) as Action[]) {
      expect(policyOf('admin', action), action).toBe('yes')
      expect(allows('admin', action)).toBe(true)
    }
  })

  it('a patient may make only portal actions and its own password; staff no portal action', () => {
    for (const action of Object.keys(PERMISSIONS) as Action[]) {
      const patientMay = action.startsWith('portal.') || action.startsWith('own.')
      expect(allows('patient', action), action).toBe(patientMay)
      for (const role of ['doctor', 'assistant'] as const) {
        if (action.startsWith('portal.'))
          expect(allows(role, action), `${action} ${role}`).toBe(false)
      }
    }
  })

  it('a route with no access named is refused (deny by default)', () => {
    for (const role of ROLES) expect(allows(role, undefined)).toBe(false)
  })
})

describe('cr-8-T5: every portal route names its access (D35)', () => {
  /** The portal routes with no access, as `METHOD pattern`. */
  function unlisted(table: RouteTable): string[] {
    return table
      .list()
      .filter((r) => isPortalPath(r.pattern.replace(/:[a-z]+/g, '1')) && r.access === undefined)
      .map((r) => `${r.method} ${r.pattern}`)
  }

  it('fails for a route without one: a deliberately unlisted route is found, and refused at run time', async () => {
    const held: { table: RouteTable | null } = { table: null }
    let reached = false
    const t = await staffWorker(d1(), {
      extend: (routes) => {
        held.table = routes
        routes.get('/staff/unlisted-test/', () => {
          reached = true
          return Promise.resolve(new Response('reached'))
        })
      },
    })
    const table = held.table
    if (table === null) throw new Error('no route table')
    expect(unlisted(table)).toEqual(['GET /staff/unlisted-test/'])
    const s = await signedIn(t)
    const res = await s.get('/staff/unlisted-test/')
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/')
    expect(reached).toBe(false)
  })

  it('the Worker’s own portal routes all name one', async () => {
    const held: { table: RouteTable | null } = { table: null }
    await staffWorker(d1(), {
      extend: (routes) => {
        held.table = routes
      },
    })
    const table = held.table
    if (table === null) throw new Error('no route table')
    const portal = table.list().filter((r) => isPortalPath(r.pattern.replace(/:[a-z]+/g, '1')))
    expect(portal.length).toBeGreaterThan(30)
    expect(unlisted(table)).toEqual([])
  })
})

describe('cr-8-T5: audit lines of sign-in, sign-out and password change (R88, P14)', () => {
  interface Line {
    actor: number | null
    acting_admin: number | null
    action: string
    patient_id: number | null
    target_login: number | null
    fields: string
  }

  it('R88: sign-in ok and wrong (known and unknown), sign-out and password change write one line each, with no password, phone or email', async () => {
    const t = await staffWorker(d1())
    const email = 'patient.audit@example.com'
    const id = await insertAccount(t.db, '2000011', HASH, { role: 'patient', email })
    const post = (body: Record<string, string>, headers: Record<string, string> = {}) =>
      t.app.inject({
        method: 'POST',
        url: '/sign-in/',
        headers: { 'content-type': FORM, ...SAME, ...headers },
        payload: encode(body),
      })
    expect((await post({ user: email, pass: 'wrong password' })).statusCode).toBe(401)
    expect((await post({ user: 'unknown@example.com', pass: 'wrong password' })).statusCode).toBe(
      401,
    )
    const ok = await post({ user: email, pass: PASSWORD })
    expect(ok.statusCode).toBe(303)
    const s = await signedIn(t, '2000011', PASSWORD)
    const next = 'another-password-2'
    expect(
      (await s.post('/password/', { current: PASSWORD, new: next, again: next })).statusCode,
    ).toBe(303)
    expect((await s.post('/sign-out/')).statusCode).toBe(303)
    expect(cookieOf(ok)).not.toBe('')

    const lines = await rows<Line>(
      t.db,
      'SELECT actor, acting_admin, action, patient_id, target_login, fields FROM audit ORDER BY id',
    )
    const line = (action: string, actor: number | null, fields = ''): Line => ({
      actor,
      acting_admin: null,
      action,
      patient_id: null,
      target_login: actor,
      fields,
    })
    expect(lines).toEqual([
      line('sign_in_wrong', id),
      line('sign_in_wrong', null),
      line('sign_in', id),
      line('sign_in', id),
      line('password_change', id, 'password'),
      line('sign_out', id),
    ])
    const text = JSON.stringify(await rows(t.db, 'SELECT * FROM audit'))
    for (const secret of [PASSWORD, next, email, '2000011', PHONES.mobile, 'unknown@example.com']) {
      expect(text).not.toContain(secret)
    }
  })

  it('R88: a refused sign-in for a locked login is audited too, keyed by login, once when the lock begins (cr-8-sit2-pen-05)', async () => {
    const t = await staffWorker(d1())
    const id = await insertAccount(t.db, '2000012', HASH, { role: 'patient' })
    // cr-8-sit2-pen-05: three refused tries after the lock begins write one line, not three.
    for (let i = 0; i < 8; i += 1) {
      await t.app.inject({
        method: 'POST',
        url: '/sign-in/',
        headers: { 'content-type': FORM, ...SAME },
        payload: encode({ user: '2000012', pass: `wrong ${String(i)}` }),
      })
    }
    const actions = await rows<{ action: string; actor: number }>(
      t.db,
      'SELECT action, actor FROM audit ORDER BY id',
    )
    expect(actions.map((a) => a.action)).toEqual([
      ...Array<string>(5).fill('sign_in_wrong'),
      'sign_in_locked',
    ])
    expect(actions.every((a) => a.actor === id)).toBe(true)
  })

  it('audit(): a value in place of a field name is refused', async () => {
    const { audit } = await import('../src/audit.js')
    const t = await staffWorker(d1())
    expect(() =>
      audit({ db: t.db, now: 0, session: null }, 'password_change', { fields: ['0912 000 0001'] }),
    ).toThrow(/field name/)
    expect(() =>
      audit({ db: t.db, now: 0, session: null }, 'password_change', {
        fields: ['someone@example.com'],
      }),
    ).toThrow(/field name/)
  })
})
