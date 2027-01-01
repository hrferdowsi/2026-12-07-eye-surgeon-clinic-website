// Bug cr-11-sit4-pen-02 (BA-144, R61; contract 1.27.11, POST /staff/bookings/{id}/new-patient/):
// a second new-record form for a visit that was linked while the form was on its way. The first
// tests run the other write between the route's reads and its batch, so the order is certain.
// Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { row } from './helpers/forms.js'
import { portalAs, vm } from './helpers/portal.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The test database, with one thing that runs before the next `batch()`. */
function besideTheWrite() {
  const real = d1()
  let next: (() => Promise<unknown>) | null = null
  const db = {
    prepare: (sql: string) => real.db.prepare(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      const run = next
      next = null
      if (run !== null) await run()
      return real.db.batch(statements)
    },
  } as unknown as D1Database
  return {
    d1: { ...real, db },
    beforeNextBatch: (run: () => Promise<unknown>) => {
      next = run
    },
    ran: () => next === null,
  }
}

let visits = 0

async function setUp() {
  const beside = besideTheWrite()
  const admin = await portalAs(beside.d1, 'admin')
  const assistant = await portalAs(beside.d1, 'assistant', admin)
  const db = admin.db
  visits += 1
  const booking = await insertBooking(db, {
    reference: String(20_000_000 + visits),
    view_key: `view-${String(visits).padStart(18, '0')}`,
    starts_at: tehran('2026-12-12T11:00'),
    ends_at: tehran('2026-12-12T11:15'),
    name: 'Sample Twice',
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
  const path = `/en/staff/bookings/${String(booking)}/new-patient/`
  const form = (last: string, more: Record<string, string> = {}) => ({
    first: 'Sample',
    last,
    tel: '09120000079',
    lang: 'en',
    anyway: 'yes',
    ...more,
  })
  const count = async (sql: string) =>
    (await row<{ n: number }>(db, `SELECT count(*) AS n FROM ${sql}`))?.n
  /** What one new record at the desk leaves, and no more. */
  const oneRecord = async (login: boolean) => {
    expect(await count('patient')).toBe(1)
    expect(await count('issued_number')).toBe(1)
    expect(await count("login WHERE role = 'patient'")).toBe(login ? 1 : 0)
    expect(await count('login_patient')).toBe(login ? 1 : 0)
    expect(await count("audit WHERE action = 'patient_create'")).toBe(1)
    expect(await count("audit WHERE action = 'login_create'")).toBe(login ? 1 : 0)
    expect(await count("audit WHERE action IN ('visit_link', 'visit_check_in')")).toBe(1)
    expect(await count(`booking WHERE id = ${String(booking)} AND patient_id IS NOT NULL`)).toBe(1)
  }
  const sheets = () => admin.calls.filter((c) => c.name.endsWith('oneTimePassword')).length
  return { ...beside, admin, assistant, db, booking, path, form, count, oneRecord, sheets }
}

describe('bug cr-11-sit4-pen-02: two new-record forms for one visit', () => {
  it.each([false, true])(
    'the other form is saved first (new login: %s): 409 already_linked, one record only',
    async (login) => {
      const s = await setUp()
      const more: Record<string, string> = login ? { login: 'new' } : {}
      s.beforeNextBatch(async () => {
        const first = await s.admin.post(s.path, s.form('First', more))
        expect(first.statusCode).toBe(login ? 200 : 303)
      })
      const res = await s.assistant.post(s.path, s.form('Second', more))
      expect(s.ran()).toBe(true)
      expect(res.statusCode).toBe(409)
      const view = vm(s.assistant.calls, 'staffPortal.link' as 'staffPortal.record') as unknown as {
        form: { problem: string }
        current: { first: string } | null
      }
      expect(view.form.problem).toBe('already_linked')
      expect(view.current).not.toBeNull()
      await s.oneRecord(login)
      expect(s.sheets()).toBe(login ? 1 : 0)
    },
  )

  it('both sent at once, five visits: one succeeds, the other 409, one record each', async () => {
    for (let round = 0; round < 5; round += 1) {
      const s = await setUp()
      const results = await Promise.all([
        s.admin.post(s.path, s.form('First', { login: 'new' })),
        s.assistant.post(s.path, s.form('Second', { login: 'new' })),
      ])
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409])
      await s.oneRecord(true)
      await d1().reset()
    }
  })

  it('the same form again, after the first and beside it: 409 and one record', async () => {
    const s = await setUp()
    const body = s.form('Same', { login: 'new', form_token: 'b'.repeat(43) })
    const atOnce = await Promise.all([s.admin.post(s.path, body), s.admin.post(s.path, body)])
    expect(atOnce.map((r) => r.statusCode).sort()).toEqual([200, 409])
    expect((await s.admin.post(s.path, body)).statusCode).toBe(409)
    await s.oneRecord(true)
  })

  it('the visit cancelled meanwhile: 409 and no record at all', async () => {
    const s = await setUp()
    s.beforeNextBatch(() =>
      s.db.prepare(`UPDATE booking SET status = 'cancelled' WHERE id = ?1`).bind(s.booking).run(),
    )
    const res = await s.assistant.post(s.path, s.form('Late', { login: 'new' }))
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
    expect(await s.count('patient')).toBe(0)
    expect(await s.count('issued_number')).toBe(0)
    expect(await s.count("audit WHERE action = 'patient_create'")).toBe(0)
    expect(s.sheets()).toBe(0)
  })
})
