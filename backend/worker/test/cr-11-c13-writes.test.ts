// Writes that said more than was done (Q11 d, P14). Bug cr-11-sit5-pen-01: the patient's cancel
// and satisfaction answer name the record the visit has at the write. Bugs cr-11-arch-1 and
// cr-11-arch-6: a pathway write or a note for a record deleted meanwhile leaves no notice (and no
// history line) and is 404. The other write runs between the route's reads and its batch, so the
// order is certain. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { row, rows, run } from './helpers/forms.js'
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
    number: String(2_130_000 + numbers),
    first: 'Sample',
    last: `Write${String(numbers)}`,
    key: `samplewrite${String(numbers)}`,
  })
}

describe('bug cr-11-sit5-pen-01: the patient’s own writes about a visit', () => {
  it.each([
    ['booking_cancel', '2026-12-20T16:00', '/en/portal/visits/cancel/', { confirm: 'yes' }],
    ['satisfaction_answer', '2026-12-05T16:00', '/en/portal/satisfaction/', { answer: 'good' }],
  ])(
    '%s: the line stands on the record the visit has at the write',
    async (action, at, url, body) => {
      const beside = besideTheWrite()
      const patient = await portalAs(beside.d1, 'patient')
      const db = patient.db
      const [first, second] = [await record(db), await record(db)]
      await link(db, patient.loginId, first)
      await link(db, patient.loginId, second, 'child')
      const id = await insertBooking(db, bookingRow(tehran(at)))
      const seen =
        action === 'satisfaction_answer'
          ? `, visit_state = 'seen', arrived_at = ${String(NOW - 86_400)}, seen_at = ${String(NOW - 86_400)}`
          : ''
      await run(
        db,
        `UPDATE booking SET patient_id = ${String(first)}${seen} WHERE id = ${String(id)}`,
      )
      beside.beforeNextBatch(() =>
        run(db, `UPDATE booking SET patient_id = ${String(second)} WHERE id = ${String(id)}`),
      )
      const res = await patient.post(url, { booking: String(id), ...body })
      expect(beside.ran()).toBe(true)
      expect(res.statusCode).toBe(303)
      expect(
        await rows(
          db,
          `SELECT patient_id FROM audit WHERE action = '${action}' ORDER BY id DESC LIMIT 1`,
        ),
      ).toEqual([{ patient_id: second }])
    },
  )
})

describe('bugs cr-11-arch-1 and cr-11-arch-6: the record is deleted between read and write', () => {
  const day = { year: '2027', month: '1', day: '5' }
  it.each<[string, string, Record<string, string>]>([
    ['a stage of the pathway', 'path/', { stage: 'consultation' }],
    ['a next check-up', 'path/next-step/', { op: 'set' }],
    ['clearing the check-up', 'path/next-step/', { op: 'clear' }],
    ['a note', 'care/', { text: 'Sample note' }],
    ['a private note', 'private/', { text: 'Sample note' }],
  ])('%s: 404, nothing written, no line and no notice', async (_, path, body) => {
    const beside = besideTheWrite()
    const doctor = await portalAs(beside.d1, 'doctor')
    const db = doctor.db
    const patient = await record(db)
    const counts = () =>
      row<Record<string, number>>(
        db,
        `SELECT (SELECT count(*) FROM audit WHERE action IN ('pathway_set', 'note_create')) AS lines,
           (SELECT count(*) FROM pathway_event) AS events, (SELECT count(*) FROM note) AS notes,
           (SELECT count(*) FROM follow_up) AS checks, (SELECT count(*) FROM staff_notice) AS notices`,
      )
    const before = await counts()
    beside.beforeNextBatch(() =>
      run(db, `UPDATE patient SET deleted_at = ${String(NOW)} WHERE id = ${String(patient)}`),
    )
    const res = await doctor.post(`/en/staff/patients/${String(patient)}/${path}`, {
      ...day,
      ...body,
    })
    expect(beside.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await counts()).toEqual(before)
  })
})
