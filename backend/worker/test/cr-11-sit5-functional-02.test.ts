// Bug cr-11-sit5-functional-02 (R70a, BA-143; contract Q23): a visit marked "did not attend" and
// linked to no record can be linked to a record that is there or a new one. It stays `no_show`,
// is never checked in by it, and removing the link leaves it `no_show`. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { row } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
let visits = 0

/** A missed visit of today (the fixed clock's day), linked to nothing. */
async function missed() {
  const assistant = await portalAs(d1(), 'assistant')
  visits += 1
  const id = await insertBooking(assistant.db, {
    reference: String(30_000_000 + visits),
    view_key: `view-${String(visits).padStart(18, '0')}`,
    starts_at: tehran('2026-12-12T11:00'),
    ends_at: tehran('2026-12-12T11:15'),
    name: 'Sample Missed',
    phone: '+989120000079',
    is_child: 0,
    reason: 'other',
    lang: 'en',
    source: 'web',
    created_at: tehran('2026-12-11T09:00'),
    form_token: null,
    age: null,
    note: '',
    heard_from: null,
  })
  const path = `/en/staff/bookings/${String(id)}/`
  const marked = await assistant.post(`${path}state/`, { state: 'no_show' })
  expect(marked.statusCode).toBe(303)
  return { assistant, db: assistant.db, id, path }
}

const visit = (db: D1Database, id: number) =>
  row<{ patient_id: number | null; visit_state: string | null; arrived_at: number | null }>(
    db,
    `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(id)}`,
  )

const lines = async (db: D1Database, action: string) =>
  (await row<{ n: number }>(db, `SELECT count(*) AS n FROM audit WHERE action = '${action}'`))?.n

const existing = (db: D1Database) =>
  insertPatient(db, { number: '2101101', first: 'Sample', last: 'Missed', key: 'samplemissed' })

describe('bug cr-11-sit5-functional-02: a missed visit can be linked', () => {
  it('BA-143: to a record that is there, and the link removed again; it stays no_show', async () => {
    const { assistant, db, id, path } = await missed()
    const patient = await existing(db)
    const sheet = await assistant.get(`${path}link/`)
    expect(sheet.statusCode).toBe(200)
    const linked = await assistant.post(`${path}link/`, { patient: String(patient) })
    expect(linked.statusCode).toBe(303)
    expect(await visit(db, id)).toEqual({
      patient_id: patient,
      visit_state: 'no_show',
      arrived_at: null,
    })
    expect(await lines(db, 'visit_link')).toBe(1)
    const removed = await assistant.post(`${path}unlink/`, { patient: String(patient) })
    expect(removed.statusCode).toBe(303)
    expect(await visit(db, id)).toEqual({
      patient_id: null,
      visit_state: 'no_show',
      arrived_at: null,
    })
  })

  it('BA-143: to a new record, with no check-in', async () => {
    const { assistant, db, id, path } = await missed()
    expect((await assistant.get(`${path}new-patient/`)).statusCode).toBe(200)
    const res = await assistant.post(`${path}new-patient/`, {
      first: 'Sample',
      last: 'Missed',
      tel: '09120000079',
      lang: 'en',
      anyway: 'yes',
    })
    expect(res.statusCode).toBe(303)
    const now = await visit(db, id)
    expect(now?.patient_id).not.toBeNull()
    expect(now).toMatchObject({ visit_state: 'no_show', arrived_at: null })
    expect(await lines(db, 'visit_link')).toBe(1)
    expect(await lines(db, 'visit_check_in')).toBe(0)
  })

  it('Q23, BA-143: it has `match` like a booked one, and the link adds the email', async () => {
    const { assistant, db, id, path } = await missed()
    const patient = await existing(db)
    await db
      .prepare(`UPDATE patient SET mobile = '+989120000079' WHERE id = ?1`)
      .bind(patient)
      .run()
    await assistant.get('/staff/day/2026-12-12/')
    const day = staffVm(assistant.calls, 'staff.day')
    const found = day.rows.flatMap((r) => (r.kind === 'booking' ? [r.booking] : []))
    expect((found[0] as { match?: unknown } | undefined)?.match).toMatchObject({ kind: 'likely' })
    await assistant.post(`${path}link/`, { patient: String(patient), email: 'missed@example.com' })
    const stored = await row<{ email: string }>(
      db,
      `SELECT email FROM patient WHERE id = ${String(patient)}`,
    )
    expect(stored?.email).toBe('missed@example.com')
    expect((await visit(db, id))?.visit_state).toBe('no_show')
  })
})
