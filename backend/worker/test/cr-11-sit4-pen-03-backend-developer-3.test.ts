// Bug cr-11-sit4-pen-03 (P14, BA-79, BA-55; contract 1.27.11, merge/confirm) and its siblings
// (contract Q11 (d)): a write that loses to another change says so, and writes no history line and
// no notice. The other write runs between the route's reads and its batch, so the order is certain.
// Test data only.
import type { AdminMergeVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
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

const KEEP = '3820001'
const OTHER = '3820002'
const MERGE = '/staff/admin/merge/confirm/'

async function setUp() {
  const beside = besideTheWrite()
  const admin = await portalAs(beside.d1, 'admin')
  const second = await portalAs(beside.d1, 'admin', admin)
  const db = admin.db
  const record = (number: string, last: string) =>
    insertPatient(db, { number, first: 'Sample', last, key: `sample${last.toLowerCase()}` })
  const keep = await record(KEEP, 'Keep')
  const other = await record(OTHER, 'Other')
  const lines = async (action: string) =>
    rows<{ patient_id: number | null }>(
      db,
      `SELECT patient_id FROM audit WHERE action = '${action}' ORDER BY id`,
    )
  const notices = async (notice: string) =>
    (
      await row<{ n: number }>(
        db,
        `SELECT count(*) AS n FROM staff_notice WHERE notice = '${notice}'`,
      )
    )?.n
  const remove = async (id: number, number: string) => {
    const res = await second.post(`/staff/admin/patients/${String(id)}/delete/`, {
      sure: 'yes',
      reason: 'Sample reason',
      patient_no: number,
    })
    expect(res.statusCode).toBe(303)
  }
  return { ...beside, admin, second, db, keep, other, lines, notices, remove }
}

const mergeProblem = (calls: { name: string; vm: unknown }[]) =>
  (calls.filter((c) => c.name === 'admin.merge').at(-1)?.vm as AdminMergeVM).form.problem

const addRequest = (db: D1Database, by: number, keep: number, other: number) =>
  db
    .prepare(
      `INSERT INTO admin_request (kind, raised_by, patient_id, other_patient_id, reason, created_at)
       VALUES ('merge', ?1, ?2, ?3, 'Sample reason', ?4) RETURNING id`,
    )
    .bind(by, keep, other, NOW)
    .first<{ id: number }>()

describe('bug cr-11-sit4-pen-03: a merge that loses says so (P14, BA-79)', () => {
  it('the other record deleted meanwhile: 409 `merged`, no line, no notice, the request untouched', async () => {
    const s = await setUp()
    const request = await addRequest(s.db, s.admin.loginId, s.keep, s.other)
    s.beforeNextBatch(() => s.remove(s.other, OTHER))
    const res = await s.admin.post(MERGE, {
      keep: String(s.keep),
      other: String(s.other),
      sure: 'yes',
      request: String(request?.id),
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
    expect(mergeProblem(s.admin.calls)).toBe('merged')
    expect(await s.lines('patient_merge')).toEqual([])
    expect(await s.notices('merged')).toBe(0)
    expect(
      await row(s.db, `SELECT status FROM admin_request WHERE id = ${String(request?.id)}`),
    ).toEqual({ status: 'open' })
  })

  it.each([
    ['the same merge', false],
    ['the reverse merge', true],
  ])('%s from a second session first: 409, and one merge in the history', async (_, reverse) => {
    const s = await setUp()
    const form = { keep: String(s.keep), other: String(s.other), sure: 'yes' }
    const first = reverse ? { keep: form.other, other: form.keep, sure: 'yes' } : form
    s.beforeNextBatch(async () => {
      expect((await s.second.post(MERGE, first)).statusCode).toBe(303)
    })
    const res = await s.admin.post(MERGE, form)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
    expect(mergeProblem(s.admin.calls)).toBe('merged')
    const [kept, merged] = reverse ? [s.other, s.keep] : [s.keep, s.other]
    expect(await s.lines('patient_merge')).toEqual([{ patient_id: kept }, { patient_id: merged }])
    expect(await s.notices('merged')).toBe(1)
  })

  it('a merge that happens has its two lines, its notice and its request done', async () => {
    const s = await setUp()
    const request = await addRequest(s.db, s.admin.loginId, s.keep, s.other)
    const res = await s.admin.post(MERGE, {
      keep: String(s.keep),
      other: String(s.other),
      sure: 'yes',
      request: String(request?.id),
    })
    expect(res.statusCode).toBe(303)
    expect(await s.lines('patient_merge')).toEqual([
      { patient_id: s.keep },
      { patient_id: s.other },
    ])
    expect(await s.notices('merged')).toBe(1)
    expect(
      await row(s.db, `SELECT status FROM admin_request WHERE id = ${String(request?.id)}`),
    ).toEqual({ status: 'done' })
  })
})

describe('bug cr-11-arch-7: the emails meet only when the merge happens (Q13 a)', () => {
  const EMAIL = 'holder.sample@example.com'

  /** The kept record's own login has an email and the record has none. */
  async function meeting() {
    const s = await setUp()
    const person = await portalAs(s.d1, 'patient', s.admin)
    await link(s.db, person.loginId, s.keep)
    await s.db
      .prepare('UPDATE login SET email = ?2 WHERE id = ?1')
      .bind(person.loginId, EMAIL)
      .run()
    const email = async () =>
      (
        await row<{ email: string | null }>(
          s.db,
          `SELECT email FROM patient WHERE id = ${String(s.keep)}`,
        )
      )?.email
    const merge = () =>
      s.admin.post(MERGE, { keep: String(s.keep), other: String(s.other), sure: 'yes' })
    return { ...s, email, merge }
  }

  it('a merge that loses changes no email and writes no line', async () => {
    const s = await meeting()
    s.beforeNextBatch(() => s.remove(s.other, OTHER))
    expect((await s.merge()).statusCode).toBe(409)
    expect(await s.email()).toBeNull()
    expect(await s.lines('patient_edit')).toEqual([])
  })

  it('a merge that happens fills the record, with its line', async () => {
    const s = await meeting()
    expect((await s.merge()).statusCode).toBe(303)
    expect(await s.email()).toBe(EMAIL)
    expect(await s.lines('patient_edit')).toEqual([{ patient_id: s.keep }])
    expect(await s.lines('patient_merge')).toEqual([
      { patient_id: s.keep },
      { patient_id: s.other },
    ])
  })
})

describe('Q11 (d): a staff request about a record deleted meanwhile', () => {
  it.each(['archive', 'merge'])('%s: 404, nothing stored, no notice', async (kind) => {
    const s = await setUp()
    const assistant = await portalAs(s.d1, 'assistant', s.admin)
    s.beforeNextBatch(() => s.remove(s.other, OTHER))
    const res = await assistant.post('/staff/admin-requests/', {
      kind,
      patient: String(kind === 'merge' ? s.keep : s.other),
      other_patient: kind === 'merge' ? OTHER : '',
      reason: 'Sample reason',
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await rows(s.db, 'SELECT id FROM admin_request')).toEqual([])
    expect(await s.lines('admin_request_raise')).toEqual([])
    expect(await s.notices('request_sent')).toBe(0)
  })
})

describe('Q11 (d): a password change of a login removed meanwhile', () => {
  it('404, no history line, no notice', async () => {
    const s = await setUp()
    const person = await portalAs(s.d1, 'patient', s.admin)
    await link(s.db, person.loginId, s.other)
    // As after a one-time password: no current password is asked, so the save is the next batch.
    await s.db.prepare('UPDATE login SET must_change = 1 WHERE id = ?1').bind(person.loginId).run()
    await s.db
      .prepare("UPDATE patient SET consent_at = ?2, consent_source = 'first_sign_in' WHERE id = ?1")
      .bind(s.other, NOW)
      .run()
    let erased = 0
    s.beforeNextBatch(async () => {
      const res = await postErase(s.second, `/staff/admin/patients/${String(s.other)}/erase/`, {
        asked_by: 'desk',
        checked: 'yes',
        patient_no: OTHER,
      })
      erased = res.statusCode
    })
    const next = 'Renewed-words-4821'
    const res = await person.post('/password/', { new: next, again: next })
    expect(s.ran()).toBe(true)
    expect(erased).toBe(303)
    expect(res.statusCode).toBe(404)
    expect(await s.lines('password_change')).toEqual([])
    expect(await s.notices('password_changed')).toBe(0)
  })
})
