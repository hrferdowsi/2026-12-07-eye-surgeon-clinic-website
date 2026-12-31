// Bugs cr-11-sit8-pen-01, cr-11-sit8-pen-02, the rest of cr-11-sit7-pen-02 and
// cr-11-sit8-accessibility-1: a write beside another one that says what happened, and the edit of
// a note or a message answering at #done. The second person's write lands between the first one's
// read and its write. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { row, run } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
let numbers = 0

/** The test database, with one thing that runs before the next `batch()`. */
function besideTheWrite() {
  const real = d1()
  let next: (() => Promise<unknown>) | null = null
  const db = {
    prepare: (sql: string) => real.db.prepare(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      const other = next
      next = null
      if (other !== null) await other()
      return real.db.batch(statements)
    },
  } as unknown as D1Database
  return {
    d1: { ...real, db },
    beforeNextBatch: (other: () => Promise<unknown>) => {
      next = other
    },
    ran: () => next === null,
  }
}

const record = (db: D1Database) => {
  numbers += 1
  return insertPatient(db, {
    number: String(2_150_000 + numbers),
    first: 'Sample',
    last: 'Beside',
    key: `samplebeside${String(numbers)}`,
    mobile: `+98912000${String(8100 + numbers)}`,
  })
}

const erase = (db: D1Database, patient: number) =>
  run(db, `UPDATE patient SET deleted_at = ${String(NOW)} WHERE id = ${String(patient)}`)

const count = async (db: D1Database, sql: string) =>
  (await row<{ n: number }>(db, `SELECT count(*) AS n FROM ${sql}`))?.n

const notices = (db: D1Database) => count(db, 'staff_notice')
const lines = (db: D1Database, action: string) => count(db, `audit WHERE action = '${action}'`)
const lastId = async (db: D1Database, table: 'note' | 'patient_message' | 'staff_message') =>
  (await row<{ id: number }>(db, `SELECT max(id) AS id FROM ${table}`))?.id ?? 0

/** A doctor, the admin and a record with one note of the doctor's. */
async function noted() {
  const beside = besideTheWrite()
  const doctor = await portalAs(beside.d1, 'doctor')
  const admin = await portalAs(beside.d1, 'admin', doctor)
  const db = doctor.db
  const patient = await record(db)
  const care = `/en/staff/patients/${String(patient)}/care/`
  expect((await doctor.post(care, { text: 'Sample note' })).statusCode).toBe(303)
  await run(db, 'DELETE FROM staff_notice')
  const nid = await lastId(db, 'note')
  const op = (name: string) => `/en/staff/notes/${String(nid)}/${name}/`
  return { ...beside, doctor, admin, db, patient, care, nid, op }
}

describe('bug cr-11-sit8-pen-01: sharing a note beside another write', () => {
  const ops = ['share', 'unshare'] as const

  async function toChange(name: (typeof ops)[number]) {
    const s = await noted()
    if (name === 'unshare') await s.doctor.post(s.op('share'), {})
    await run(s.db, 'DELETE FROM staff_notice')
    return s
  }

  it.each(ops)('%s of a note withdrawn meanwhile: 409, no word of saving', async (name) => {
    const s = await toChange(name)
    s.beforeNextBatch(async () => {
      await s.admin.post(s.op('withdraw'), {})
      await run(s.db, 'DELETE FROM staff_notice')
    })
    const res = await s.doctor.post(s.op(name), {})
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
    expect(await notices(s.db)).toBe(0)
    expect(await lines(s.db, `note_${name}`)).toBe(0)
  })

  it.each(ops)('%s of a note whose record is deleted meanwhile: 404', async (name) => {
    const s = await toChange(name)
    s.beforeNextBatch(() => erase(s.db, s.patient))
    const res = await s.doctor.post(s.op(name), {})
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await notices(s.db)).toBe(0)
    expect(await lines(s.db, `note_${name}`)).toBe(0)
  })

  it('a note shared by someone else a moment before: 303, no second line and no notice', async () => {
    const s = await noted()
    s.beforeNextBatch(async () => {
      await s.admin.post(s.op('share'), {})
      await run(s.db, 'DELETE FROM staff_notice')
    })
    const res = await s.doctor.post(s.op('share'), {})
    expect(res.statusCode).toBe(303)
    expect(await lines(s.db, 'note_share')).toBe(1)
    expect(await notices(s.db)).toBe(0)
  })
})

/** A visit of today, linked to `patient` or to no record. */
async function visit(db: D1Database, patient: number | null) {
  const id = await insertBooking(db, bookingRow(tehran('2026-12-12T11:00')))
  if (patient !== null) {
    await run(db, `UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(id)}`)
  }
  return { id, path: `/en/staff/bookings/${String(id)}/` }
}

describe('bug cr-11-sit8-pen-01: the fee and the payment beside a deletion', () => {
  async function desk() {
    const beside = besideTheWrite()
    const admin = await portalAs(beside.d1, 'admin')
    const db = admin.db
    const patient = await record(db)
    const { id, path } = await visit(db, patient)
    return { ...beside, admin, db, patient, id, path }
  }

  it.each<[string, Record<string, string>]>([
    ['fee', { fee: 'normal' }],
    ['fee', { fee: 'free', why: 'Sample' }],
    ['payment', { paid: 'paid', amount: '1000', pay_method: 'cash' }],
  ])('%s %o of a record deleted meanwhile: 404, nothing written', async (what, body) => {
    const s = await desk()
    if (body.fee === 'normal') await s.admin.post(`${s.path}fee/`, { fee: 'free', why: 'Sample' })
    if (what === 'payment') {
      await run(s.db, `UPDATE booking SET visit_state = 'arrived', arrived_at = ${String(NOW)}`)
    }
    await run(s.db, 'DELETE FROM staff_notice')
    const fees = await count(s.db, 'fee_adjustment')
    s.beforeNextBatch(() => erase(s.db, s.patient))
    const res = await s.admin.post(`${s.path}${what}/`, body)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await notices(s.db)).toBe(0)
    expect(await count(s.db, 'fee_adjustment')).toBe(fees)
    expect(await count(s.db, 'payment')).toBe(0)
    expect(await lines(s.db, 'fee_clear')).toBe(0)
  })

  it('the normal fee on a visit that has it: 303, no line and no notice', async () => {
    const s = await desk()
    const res = await s.admin.post(`${s.path}fee/`, { fee: 'normal' })
    expect(res.statusCode).toBe(303)
    expect(await lines(s.db, 'fee_clear')).toBe(0)
    expect(await notices(s.db)).toBe(0)
  })
})

describe('bug cr-11-sit7-pen-02: a patient’s message beside a deletion', () => {
  async function sender() {
    const beside = besideTheWrite()
    const patient = await portalAs(beside.d1, 'patient')
    const own = await record(patient.db)
    await link(patient.db, patient.loginId, own)
    const send = () =>
      patient.post('/en/portal/record/reply/', { text: 'Sample', record: String(own) })
    return { ...beside, db: patient.db, own, send }
  }

  it('the record gone when the route reads it: 404', async () => {
    const s = await sender()
    await erase(s.db, s.own)
    expect((await s.send()).statusCode).toBe(404)
    expect(await count(s.db, 'patient_message')).toBe(0)
  })

  it('the record deleted between read and write: 404', async () => {
    const s = await sender()
    s.beforeNextBatch(() => erase(s.db, s.own))
    const res = await s.send()
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await count(s.db, 'patient_message')).toBe(0)
  })
})

describe('bug cr-11-sit8-pen-02: a visit marked "did not attend" a moment before (Q23)', () => {
  async function marking() {
    const beside = besideTheWrite()
    const assistant = await portalAs(beside.d1, 'assistant')
    const admin = await portalAs(beside.d1, 'admin', assistant)
    const db = assistant.db
    const { id, path } = await visit(db, null)
    const mark = () => {
      beside.beforeNextBatch(async () => {
        const marked = await admin.post(`${path}state/`, { state: 'no_show' })
        expect(marked.statusCode).toBe(303)
        await run(db, 'DELETE FROM staff_notice')
      })
    }
    const state = () =>
      row<{ patient_id: number | null; visit_state: string | null; arrived_at: number | null }>(
        db,
        `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(id)}`,
      )
    return { ...beside, assistant, db, path, mark, state }
  }

  const linkedAndMissed = async (s: Awaited<ReturnType<typeof marking>>) => {
    expect(await s.state()).toEqual({
      patient_id: expect.any(Number) as number,
      visit_state: 'no_show',
      arrived_at: null,
    })
    expect(await lines(s.db, 'visit_link')).toBe(1)
    expect(await lines(s.db, 'visit_check_in')).toBe(0)
    expect(await row(s.db, 'SELECT notice FROM staff_notice')).toEqual({ notice: 'linked' })
  }

  it('linking to a record links it and leaves it missed', async () => {
    const s = await marking()
    const patient = await record(s.db)
    s.mark()
    const res = await s.assistant.post(`${s.path}link/`, { patient: String(patient) })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(303)
    await linkedAndMissed(s)
  })

  it('a new record is made and linked: nothing typed is lost', async () => {
    const s = await marking()
    s.mark()
    const res = await s.assistant.post(`${s.path}new-patient/`, {
      first: 'Sample',
      last: 'Newcomer',
      tel: '09120000081',
      lang: 'en',
      anyway: 'yes',
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(303)
    expect(await count(s.db, `patient WHERE last_name = 'Newcomer'`)).toBe(1)
    await linkedAndMissed(s)
  })
})

describe('bug cr-11-sit8-accessibility-1: saving a changed entry answers at #done', () => {
  it('a note', async () => {
    const s = await noted()
    const res = await s.doctor.post(s.op('edit'), { text: 'Sample note, changed' })
    expect(res.headers.location).toBe(`${s.care}#done`)
  })

  it.each(['', 'messages'])('a message to the patient, from "%s"', async (from) => {
    const s = await noted()
    const patient = String(s.patient)
    await s.doctor.post(`/en/staff/patients/${patient}/talk/`, { text: 'Sample' })
    const mid = await lastId(s.db, 'patient_message')
    const res = await s.doctor.post(`/en/staff/talk/${String(mid)}/edit/`, {
      text: 'Sample, changed',
      from,
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toMatch(new RegExp(`/${patient}/.*#done$`))
  })

  it('a message between staff', async () => {
    const s = await noted()
    await s.doctor.post('/en/staff/messages/', { to: String(s.admin.loginId), text: 'Sample' })
    const mid = await lastId(s.db, 'staff_message')
    const res = await s.doctor.post(`/en/staff/messages/${String(mid)}/edit/`, {
      text: 'Sample, changed',
    })
    expect(res.headers.location).toBe(`/en/staff/messages/${String(mid)}/#done`)
  })
})
