// Bug cr-11-sit7-pen-02 (Q11 c, d): a write on a record deleted a moment before answers 404, not a
// 303 with nothing stored: confirming a visit, and the patient's change and deletion requests.
// Test data only.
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
    number: String(2_140_000 + numbers),
    first: 'Sample',
    last: 'Gone',
    key: `samplegone${String(numbers)}`,
    mobile: `+98912000${String(8000 + numbers)}`,
  })
}

const erase = (db: D1Database, patient: number) =>
  run(db, `UPDATE patient SET deleted_at = ${String(NOW)} WHERE id = ${String(patient)}`)

const written = (db: D1Database) =>
  row<Record<string, number>>(
    db,
    `SELECT (SELECT count(*) FROM audit WHERE action IN
         ('booking_confirm', 'change_request', 'admin_request_raise')) AS lines,
       (SELECT count(*) FROM admin_request) AS requests,
       (SELECT count(*) FROM booking WHERE confirmed_at IS NOT NULL) AS confirmed,
       (SELECT count(*) FROM staff_notice) AS notices`,
  )

async function visitOfRecord() {
  const beside = besideTheWrite()
  const assistant = await portalAs(beside.d1, 'assistant')
  const db = assistant.db
  const patient = await record(db)
  const id = await insertBooking(db, bookingRow(tehran('2026-12-20T16:00')))
  await run(db, `UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(id)}`)
  return { ...beside, assistant, db, patient, url: `/en/staff/bookings/${String(id)}/confirm/` }
}

describe('bug cr-11-sit7-pen-02: confirming a visit', () => {
  it('the record is deleted between read and write: 404, nothing written', async () => {
    const s = await visitOfRecord()
    const before = await written(s.db)
    s.beforeNextBatch(() => erase(s.db, s.patient))
    const res = await s.assistant.post(s.url, {})
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await written(s.db)).toEqual(before)
  })

  it('a visit confirmed already stays 303, with one history line', async () => {
    const s = await visitOfRecord()
    const before = await written(s.db)
    expect((await s.assistant.post(s.url, {})).statusCode).toBe(303)
    expect((await s.assistant.post(s.url, {})).statusCode).toBe(303)
    expect((await written(s.db))?.lines).toBe((before?.lines ?? 0) + 1)
  })
})

describe('bug cr-11-sit7-pen-02: the patient’s change and deletion requests', () => {
  const sends: [string, string, Record<string, string>][] = [
    ['a change request', '/en/portal/details/change/', { city: 'Sample town' }],
    ['a deletion request', '/en/portal/erase/', { sure: 'yes' }],
  ]

  async function patientWithRecord() {
    const beside = besideTheWrite()
    const patient = await portalAs(beside.d1, 'patient')
    const own = await record(patient.db)
    await link(patient.db, patient.loginId, own)
    return { ...beside, patient, db: patient.db, own }
  }

  it.each(sends)('%s, the record gone when the route reads it: 404', async (_, url, body) => {
    const s = await patientWithRecord()
    const before = await written(s.db)
    await erase(s.db, s.own)
    const res = await s.patient.post(url, body)
    expect(res.statusCode).toBe(404)
    expect(await written(s.db)).toEqual(before)
  })

  it.each(sends)('%s, the record deleted between read and write: 404', async (_, url, body) => {
    const s = await patientWithRecord()
    const before = await written(s.db)
    s.beforeNextBatch(() => erase(s.db, s.own))
    const res = await s.patient.post(url, body)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await written(s.db)).toEqual(before)
  })
})
