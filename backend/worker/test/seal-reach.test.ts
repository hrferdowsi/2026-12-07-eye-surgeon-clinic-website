// Q11 (contract 1.27.10; bugs cr-11-sit3-pen-01 and -pen-03, BA-104, R103): the seal holds for
// every address and every write that starts from a message, a note, a version, a request or a
// visit. A record with all of them is erased through the admin's own page; then each route is
// tried by the roles that may use it, and the rows are compared before and after. Each write
// statement is then run on its own, as in a race past the route's check. Test data only.
import type {
  StaffAdminRequestsVM,
  StaffDayVM,
  StaffFindVM,
  StaffMessagesVM,
  AdminSealedRecordVM,
} from '@clinic/shared/core'
import { instantAt } from '@clinic/backend/pure'
import { describe, expect, it } from 'vitest'
import { moveTimeStatement } from '../src/db/bookings.js'
import { bookingById, cancelByStaffBatch, confirmBooking, editBooking } from '../src/db/index.js'
import {
  checkInStatement,
  moveStatement,
  relinkStatement,
  unlinkVisitStatement,
  visitStateStatement,
} from '../src/db/visits.js'
import {
  editStatement,
  newThreadStatement,
  replyStatement,
  versionStatement,
  withdrawStatement,
  type StaffMessageRow,
} from '../src/notes/messages.js'
import {
  noteEditStatement,
  noteShareStatement,
  noteVersionStatement,
  noteWithdrawStatement,
} from '../src/notes/index.js'
import {
  feeClearStatement,
  feeWriteStatement,
  paymentVersionStatement,
  paymentWriteStatement,
} from '../src/office/payments.js'
import { decideStatements, raiseStatements } from '../src/office/requests.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const NUMBER = '3900001'
const DAY = 86_400
const DATE = '2026-12-05'

const last = (t: TestWorker, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

const insert = async (t: TestWorker, sql: string, ...values: (string | number | null)[]) => {
  const made = await t.db
    .prepare(sql)
    .bind(...values)
    .run()
  return made.meta.last_row_id
}

let visits = 0
const visit = (t: TestWorker, patient: number | null, at: number, state: string | null) => {
  visits += 1
  const tag = String(visits).padStart(18, '0')
  return insert(
    t,
    `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, first_name, last_name,
       phone, is_child, reason, note, lang, source, created_at, patient_id, visit_state,
       arrived_at, doctor_id)
     VALUES (?1, ?2, ?3, ?3 + 900, 'Sample Seal', 'Sample', 'Seal', '+989120000051', 0, 'other',
       'Sample visit note', 'fa', 'web', ?4, ?5, ?6, ?7, 1)`,
    String(20_000_000 + visits),
    `seal-${tag}`,
    at,
    NOW,
    patient,
    state,
    state === null ? null : at,
  )
}

/** Every row a refused write could have changed. */
async function snapshot(t: TestWorker): Promise<string> {
  const tables = [
    'booking',
    'staff_message',
    'patient_message',
    'note',
    'entry_version',
    'payment',
    'fee_adjustment',
    'admin_request',
    'admin_request_event',
    'closure',
  ]
  const all = await Promise.all(tables.map((n) => rows(t.db, `SELECT * FROM ${n} ORDER BY rowid`)))
  return JSON.stringify(all)
}

/** A record with a seen and an arrived visit, a note and a message of each kind, each edited
 *  once, and requests by the assistant; then erased by the admin, which seals it. */
async function seed() {
  const admin = await portalAs(d1(), 'admin')
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor = await portalAs(d1(), 'doctor', admin)
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Seal',
    key: 'sampleseal',
    mobile: '+989120000051',
  })
  const other = await insertPatient(admin.db, {
    number: '3900002',
    first: 'Sample',
    last: 'Other',
    key: 'sampleother',
  })
  const at = Math.floor(Date.parse(`${DATE}T16:00:00+03:30`) / 1000)
  const seen = await visit(admin, patient, at - DAY * 0, 'seen')
  const arrived = await visit(admin, patient, at + 900, 'arrived')
  const ok = async (who: typeof admin, path: string, body: Record<string, string>) => {
    const res = await who.post(path, body)
    expect(res.statusCode, path).toBe(303)
  }
  await ok(assistant, `/staff/bookings/${String(seen)}/payment/`, {
    paid: 'paid',
    amount: '500000',
    pay_method: 'cash',
  })
  await ok(doctor, `/staff/bookings/${String(seen)}/fee/`, { fee: 'free', why: 'Sample reason' })
  await ok(doctor, '/staff/messages/', {
    to: 'all',
    patient: String(patient),
    text: 'Sample colleague text',
  })
  const thread = (await row<{ id: number }>(admin.db, 'SELECT id FROM staff_message'))?.id ?? 0
  await ok(doctor, `/staff/messages/${String(thread)}/edit/`, { text: 'Sample colleague edited' })
  await ok(assistant, `/staff/patients/${String(patient)}/talk/`, { text: 'Sample talk text' })
  const line = (await row<{ id: number }>(admin.db, 'SELECT id FROM patient_message'))?.id ?? 0
  await ok(assistant, `/staff/talk/${String(line)}/edit/`, { text: 'Sample talk edited' })
  await insert(
    admin,
    `INSERT INTO patient_message (patient_id, author, is_question, text, created_at)
     VALUES (?1, ?2, 0, 'Sample unread reply', ?3)`,
    patient,
    assistant.loginId,
    NOW,
  )
  await ok(doctor, `/staff/patients/${String(patient)}/care/`, { text: 'Sample note text' })
  const note = (await row<{ id: number }>(admin.db, 'SELECT id FROM note'))?.id ?? 0
  await ok(doctor, `/staff/notes/${String(note)}/edit/`, { text: 'Sample note edited' })
  await ok(assistant, '/staff/admin-requests/', {
    kind: 'archive',
    patient: String(patient),
    reason: 'Sample request reason',
  })
  const request = (await row<{ id: number }>(admin.db, 'SELECT id FROM admin_request'))?.id ?? 0
  const erased = await postErase(admin, `/staff/admin/patients/${String(patient)}/erase/`, {
    asked_by: 'desk',
    checked: 'yes',
    patient_no: NUMBER,
  })
  expect(erased.statusCode).toBe(303)
  expect(
    await row(admin.db, 'SELECT scope FROM patient_erasure WHERE patient_id IS NOT NULL'),
  ).toEqual({ scope: 'sealed' })
  const ids = { patient, other, seen, arrived, thread, line, note, request }
  return { admin, assistant, doctor, ...ids }
}

describe('Q11: what starts from a message, a note or a version of a deleted record', () => {
  it('BA-104: every message and note address is 404 for each role, the author and admin included, and nothing is written', async () => {
    const s = await seed()
    const before = await snapshot(s.admin)
    const gets = [
      `/staff/messages/${String(s.thread)}/`,
      `/staff/messages/${String(s.thread)}/versions/`,
      `/staff/talk/${String(s.line)}/versions/`,
      `/staff/notes/${String(s.note)}/versions/`,
      `/staff/messages/patient/${String(s.patient)}/`,
      `/staff/patients/${String(s.patient)}/talk/before/${String(s.line)}/`,
    ]
    const posts: [string, Record<string, string>][] = [
      ['/staff/messages/', { thread: String(s.thread), text: 'Sample reply' }],
      ['/staff/messages/', { to: 'all', patient: String(s.patient), text: 'Sample new' }],
      [`/staff/messages/${String(s.thread)}/edit/`, { text: 'Sample again' }],
      [`/staff/messages/${String(s.thread)}/withdraw/`, {}],
      [`/staff/talk/${String(s.line)}/edit/`, { text: 'Sample again' }],
      [`/staff/talk/${String(s.line)}/withdraw/`, {}],
      [`/staff/patients/${String(s.patient)}/talk/`, { text: 'Sample new line' }],
      [`/staff/notes/${String(s.note)}/edit/`, { text: 'Sample again' }],
      [`/staff/notes/${String(s.note)}/withdraw/`, {}],
      [`/staff/notes/${String(s.note)}/share/`, {}],
      [`/staff/notes/${String(s.note)}/unshare/`, {}],
    ]
    for (const [who, name] of [
      [s.doctor, 'doctor, the author'],
      [s.assistant, 'assistant'],
      [s.admin, 'admin'],
    ] as const) {
      for (const path of gets) expect((await who.get(path)).statusCode, `${name} ${path}`).toBe(404)
      for (const [path, body] of posts) {
        const res = await who.post(path, body)
        // Sharing is not the assistant's action at all: 403 before anything is looked up.
        const never = who === s.assistant && path.includes('share/')
        expect(res.statusCode, `${name} ${path}`).toBe(never ? 403 : 404)
      }
    }
    expect(await snapshot(s.admin)).toBe(before)
  })

  it('BA-104: out of every list and not in the unread count', async () => {
    const s = await seed()
    for (const who of [s.doctor, s.assistant, s.admin]) {
      await who.get('/staff/messages/')
      const vm = last(who, 'staffPortal.messages') as StaffMessagesVM
      expect([vm.threads, vm.patientReplies, vm.conversations?.items ?? []]).toEqual([[], [], []])
      expect(vm.chrome.counts?.unread).toBe(0)
      expect(JSON.stringify(vm)).not.toContain('Sample colleague')
    }
  })

  it('BA-104: a request stays for its raiser and the admin with no record and no text; one still open cannot be decided', async () => {
    const s = await seed()
    for (const who of [s.assistant, s.admin]) {
      await who.get('/staff/admin-requests/')
      const vm = last(who, 'staffPortal.adminRequests') as StaffAdminRequestsVM
      expect(vm.items).toMatchObject([{ id: s.request, patient: null, reason: '', rows: [] }])
    }
    // The state the race of the report leaves: open again.
    await insert(s.admin, `UPDATE admin_request SET status = 'open' WHERE id = ?1`, s.request)
    const before = await snapshot(s.admin)
    for (const decision of ['done', 'declined']) {
      const res = await s.admin.post(`/staff/admin-requests/${String(s.request)}/decide/`, {
        decision,
        reply: 'Sample answer',
      })
      expect(res.statusCode, decision).toBe(404)
    }
    expect(await snapshot(s.admin)).toBe(before)
  })
})

describe('Q11: the visits of a deleted record (bug cr-11-sit3-pen-03)', () => {
  it('BA-104: the day keeps a bare row with its fee and payment, for every role', async () => {
    const s = await seed()
    for (const who of [s.doctor, s.assistant, s.admin]) {
      await who.get(`/staff/day/${DATE}/`)
      const vm = last(who, 'staff.day') as StaffDayVM
      const bare = vm.rows.flatMap((r) => (r.kind === 'booking' ? [r.booking] : []))
      expect(bare.map((b) => b.id)).toEqual([s.seen, s.arrived])
      for (const b of bare) {
        expect(b).toMatchObject({ name: '', phone: '', note: '', patient: null, nextStep: null })
        expect(b).toMatchObject({ canMove: false, marks: [], match: null })
      }
      expect(bare[0]).toMatchObject({
        startsAt: instantAt(Math.floor(Date.parse(`${DATE}T16:00:00+03:30`) / 1000)),
        payment: { state: 'paid', amount: 500_000 },
        fee: { kind: 'free', why: '' },
      })
      expect(JSON.stringify(vm)).not.toMatch(/Sample visit note|Sample reason/)
    }
  })

  it('BA-104: every address of the visit is 404 for each role, nothing is written, and no search finds it', async () => {
    const s = await seed()
    const before = await snapshot(s.admin)
    for (const who of [s.doctor, s.assistant, s.admin]) {
      for (const id of [s.seen, s.arrived]) {
        const at = `/staff/bookings/${String(id)}`
        for (const op of ['edit', 'delete', 'cancel', 'link', 'unlink', 'new-patient', 'time']) {
          const res = await who.get(`${at}/${op}/`)
          // A doctor is sent home from a page that was never theirs.
          const home = who === s.doctor && res.headers.location === '/staff/'
          expect(home || [403, 404].includes(res.statusCode), `GET ${op}`).toBe(true)
        }
        const posts: [string, Record<string, string>][] = [
          ['edit', { first: 'Sample', last: 'Back', tel: '09120000052', child: 'no', note: 'x' }],
          ['fee', { fee: 'free', why: 'Sample other reason' }],
          ['payment', { paid: 'paid', amount: '1', pay_method: 'cash' }],
          ['state', { state: 'in_exam' }],
          ['check-in', {}],
          ['link', { patient: String(s.other), replace: String(s.patient) }],
          ['unlink', { patient: String(s.patient) }],
          ['new-patient', {}],
          ['move', { doctor: '2' }],
          ['time', { slot: '2026-12-07T16:00' }],
          ['cancel', { free: 'open' }],
          ['delete', {}],
          ['confirm', {}],
        ]
        for (const [op, body] of posts) {
          const res = await who.post(`${at}/${op}/`, body)
          // 403: the role never had this action.
          expect([403, 404], op).toContain(res.statusCode)
        }
      }
    }
    expect(await snapshot(s.admin)).toBe(before)
    const reference = (
      await row<{ reference: string }>(
        s.admin.db,
        `SELECT reference FROM booking WHERE id = ${String(s.seen)}`,
      )
    )?.reference
    await s.assistant.post('/staff/find/', { q: reference ?? '' })
    expect((last(s.assistant, 'staff.find') as StaffFindVM).bookings).toEqual([])
    // The admin's sealed page still reads them, notes and all.
    await s.admin.get(`/staff/admin/sealed/${String(s.patient)}/`)
    const sealed = last(s.admin, 'admin.sealedRecord') as AdminSealedRecordVM
    expect(sealed.visits.map((v) => v.booking.note)).toEqual([
      'Sample visit note',
      'Sample visit note',
    ])
    // Some 130 requests: over the default limit when the machine is busy.
  }, 120_000)
})

describe('Q11: each write statement refuses on its own', () => {
  it('BA-104: run past the route’s check, none of them changes a row', async () => {
    const s = await seed()
    const { db } = s.admin
    // The visit states each statement starts from.
    const fresh = await visit(s.admin, s.patient, NOW + 9 * DAY, null)
    const missed = await visit(s.admin, s.patient, NOW + 10 * DAY, 'no_show')
    await db.prepare('UPDATE booking SET arrived_at = NULL WHERE id = ?1').bind(missed).run()
    const w = { at: NOW + 5, author: s.admin.loginId, actingAdmin: null }
    const root = await row<StaffMessageRow>(
      db,
      `SELECT * FROM staff_message WHERE id = ${String(s.thread)}`,
    )
    if (root === null) throw new Error('no thread')
    const before = await snapshot(s.admin)
    const stands = await db
      .prepare('SELECT starts_at AS startsAt, doctor_id AS doctorId FROM booking WHERE id = ?1')
      .bind(fresh)
      .first<{ startsAt: number; doctorId: number }>()
    if (stands === null) throw new Error('no visit')
    const statements = [
      newThreadStatement(db, { to: null, patient: s.patient, text: 'x' }, w),
      replyStatement(db, root, 'x', w),
      ...(['staff_message', 'patient_message'] as const).flatMap((t) => {
        const id = t === 'staff_message' ? s.thread : s.line
        return [
          versionStatement(db, t, id, w, true),
          editStatement(db, t, id, 'x', w, true),
          withdrawStatement(db, t, id, w, true),
        ]
      }),
      noteVersionStatement(db, s.note, w, true),
      noteEditStatement(db, s.note, 'x', w, true),
      noteWithdrawStatement(db, s.note, w, true),
      noteShareStatement(db, s.note, true, w, true),
      paymentVersionStatement(db, s.seen, w),
      paymentWriteStatement(
        db,
        s.seen,
        { state: 'paid', amount: 1, method: 'cash', receipt: '', note: '' },
        w,
      ),
      feeWriteStatement(db, s.seen, { kind: 'free', amount: null, percent: null, why: 'x' }, w),
      feeClearStatement(db, s.seen),
      checkInStatement(db, fresh, NOW),
      visitStateStatement(db, s.arrived, 'in_exam', NOW),
      visitStateStatement(db, s.arrived, 'seen', NOW),
      visitStateStatement(db, fresh, 'no_show', NOW),
      visitStateStatement(db, missed, 'booked', NOW),
      moveStatement(db, fresh, 2, true),
      moveTimeStatement(
        db,
        fresh,
        { doctorId: 1, startsAt: NOW + 11 * DAY, endsAt: NOW + 11 * DAY + 900 },
        // As the visit stands, so the seal is what refuses.
        stands,
      ),
      relinkStatement(db, s.arrived, s.patient, s.other),
      unlinkVisitStatement(db, s.arrived, s.patient),
      ...raiseStatements(
        db,
        { kind: 'general', patient: s.patient, otherPatient: null, reason: 'x' },
        w,
      ),
    ]
    for (const [i, statement] of statements.entries()) {
      const result = await statement.run()
      expect(result.meta.changes, `statement ${String(i)}`).toBe(0)
    }
    expect(await confirmBooking(db, fresh, NOW)).toBe(false)
    expect(await cancelByStaffBatch(db, { id: fresh, reference: '' }, NOW, null)).toBe(false)
    expect(
      await editBooking(db, fresh, {
        name: 'Sample Back',
        person: null,
        phone: '+989120000052',
        is_child: 0,
        age: null,
        note: 'x',
      }),
    ).toBe(false)
    expect(await bookingById(db, fresh)).toBeNull()
    await db.prepare(`UPDATE admin_request SET status = 'open' WHERE id = ?1`).bind(s.request).run()
    await db.batch(decideStatements(db, s.request, { decision: 'done', reply: 'x' }, w, null).head)
    expect(await row(db, 'SELECT status FROM admin_request')).toEqual({ status: 'open' })
    await db
      .prepare(`UPDATE admin_request SET status = 'declined' WHERE id = ?1`)
      .bind(s.request)
      .run()
    expect(await snapshot(s.admin)).toBe(before)
  })
})
