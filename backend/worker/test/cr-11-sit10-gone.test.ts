// Bugs cr-11-sit9-pen-01 and cr-11-sit10-pen-01 (Q11 c, d): a visit that goes, or a record that
// is deleted or archived, between a route's read and its write is 404, never a problem read from
// the old row. Bug cr-11-sit10-functional-2: "link to this record" returns to the list it was
// sent from (`back`). Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { row, run } from './helpers/forms.js'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const TODAY = '2026-12-12'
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
    last: 'Gone',
    key: `samplegone${String(numbers)}`,
    mobile: `+98912000${String(8100 + numbers)}`,
  })
}

async function setUp() {
  const beside = besideTheWrite()
  const assistant = await portalAs(beside.d1, 'assistant')
  const db = assistant.db
  const patient = await record(db)
  const id = await insertBooking(db, bookingRow(tehran(`${TODAY}T16:00`)))
  const linked = () =>
    run(db, `UPDATE booking SET patient_id = ${String(patient)} WHERE id = ${String(id)}`)
  const url = (action: string) => `/en/staff/bookings/${String(id)}/${action}/`
  return { ...beside, assistant, db, patient, id, linked, url }
}

type Setup = Awaited<ReturnType<typeof setUp>>

const erase = (s: Setup) =>
  run(s.db, `UPDATE patient SET deleted_at = ${String(NOW)} WHERE id = ${String(s.patient)}`)
const archive = (s: Setup) =>
  run(s.db, `UPDATE patient SET archived_at = ${String(NOW)} WHERE id = ${String(s.patient)}`)
const remove = (s: Setup) => run(s.db, `DELETE FROM booking WHERE id = ${String(s.id)}`)

const written = (db: D1Database) =>
  row<Record<string, number>>(
    db,
    `SELECT (SELECT count(*) FROM audit WHERE action IN
         ('visit_link', 'booking_relink', 'booking_unlink', 'booking_move', 'visit_state',
          'visit_check_in')) AS lines,
       (SELECT count(*) FROM patient WHERE email IS NOT NULL) AS emails,
       (SELECT count(*) FROM staff_notice) AS notices`,
  )

/** Sends `body` with `other` written between the read and the write: 404, nothing written. */
async function gone(
  s: Setup,
  action: string,
  body: Record<string, string>,
  other: (s: Setup) => Promise<unknown>,
) {
  const before = await written(s.db)
  s.beforeNextBatch(() => other(s))
  const res = await s.assistant.post(s.url(action), body)
  expect(s.ran()).toBe(true)
  expect(res.statusCode).toBe(404)
  expect(await written(s.db)).toEqual(before)
}

describe('bug cr-11-sit9-pen-01: moving a visit to another time', () => {
  it('the record is deleted between read and write: 404, not "this time was taken"', async () => {
    const s = await setUp()
    await s.linked()
    const was = `${TODAY}T16:00/1`
    await gone(s, 'time', { doctor: '1', slot: '2026-12-16T16:30', was }, erase)
  })
})

describe('bug cr-11-sit10-pen-01: linking a visit to a record', () => {
  const link = (s: Setup) => ({ patient: String(s.patient), email: 'sample@example.test' })

  it.each([
    ['the record archived', archive],
    ['the record deleted', erase],
    ['the visit removed', remove],
  ])('%s between read and write: 404, not "already linked"', async (_, other) => {
    const s = await setUp()
    await gone(s, 'link', link(s), other)
  })

  it('a visit linked a moment before stays 409', async () => {
    const s = await setUp()
    s.beforeNextBatch(s.linked)
    const res = await s.assistant.post(s.url('link'), link(s))
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
  })
})

describe('bug cr-11-sit10-pen-01: the other writes of the day list, the visit gone', () => {
  it('check-in of a linked visit whose record is deleted: 404', async () => {
    const s = await setUp()
    await s.linked()
    await gone(s, 'check-in', {}, erase)
  })

  it('"did not attend" on a visit removed: 404, not "saved"', async () => {
    const s = await setUp()
    await gone(s, 'state', { state: 'no_show' }, remove)
  })

  it('removing the link of a visit whose record is deleted: 404', async () => {
    const s = await setUp()
    await s.linked()
    await gone(s, 'unlink', { patient: String(s.patient) }, erase)
  })

  it('another doctor for a visit removed: 404, not "this time was taken"', async () => {
    const s = await setUp()
    const second = await s.db
      .prepare(
        "INSERT INTO doctor (title, name_fa, name_en, active, created_at) VALUES ('optometrist', 'نمونه', 'Sample', 1, 0) RETURNING id",
      )
      .first<{ id: number }>()
    await gone(s, 'move', { doctor: String(second?.id) }, remove)
  })
})

describe('bug cr-11-sit10-functional-2: "link to this record" returns where it was sent from', () => {
  const list = `/en/staff/day/${TODAY}/1/`
  const day = `/en/staff/day/${TODAY}/`
  const send = async (s: Setup, body: Record<string, string>) => {
    const res = await s.assistant.post(s.url('link'), {
      patient: String(s.patient),
      only: 'link',
      ...body,
    })
    expect(res.statusCode).toBe(303)
    return res.headers.location
  }

  it('the list of one doctor; without `back`, or with another address, the day', async () => {
    expect(await send(await setUp(), { back: list })).toBe(list)
    expect(await send(await setUp(), {})).toBe(day)
    expect(await send(await setUp(), { back: 'https://example.test/' })).toBe(day)
    expect(await send(await setUp(), { back: `/staff/day/${TODAY}/1/` })).toBe(day)
  })

  it('the record already linked, and a link changed to another record', async () => {
    const s = await setUp()
    await s.linked()
    expect(await send(s, { back: list, replace: String(s.patient) })).toBe(list)
    const other = String(await record(s.db))
    expect(await send(s, { back: list, patient: other, replace: String(s.patient) })).toBe(list)
  })
})
