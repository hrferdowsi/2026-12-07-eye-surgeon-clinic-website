// Bug cr-11-sit7-pen-01 (R103, BA-104; contract 1.27.14 Q11 (f)): a patient login made for the
// record whose link was taken off keeps nothing of the patient after the deletion. It is found by
// its sign-in number. With it, cr-11-T63 (a form without `shown` writes nothing) and the interval
// of a locked check-up. Test data only: names marked Sample, example.com emails, 0912 000 00xx.
import type { AdminEraseVM, AdminSealedRecordVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { eraseStamp, eraseStampSql } from '../src/db/sealed.js'
import { erasePatient } from '../src/records/erase.js'
import { postErase, shownAt } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import {
  insertPatient,
  link,
  NOW,
  PORTAL_HASH,
  PORTAL_PASS,
  portalAs,
  vm,
} from './helpers/portal.js'
import { insertAccount, signedIn } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const NUMBER = '3870001'
const CHILD = '3870002'
const OLD = '3870003'
const EMAIL = 'holder.sample@example.com'
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }
const erasePath = (pid: number) => `/staff/admin/patients/${String(pid)}/erase/`

const model = (calls: Rendered[], name: string): unknown => {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const erasePage = (t: TestWorker) => model(t.calls, 'admin.erase') as AdminEraseVM

const loginRow = (t: TestWorker, id: number) =>
  row<{ sign_in: string; email: string | null; name_en: string; status: string }>(
    t.db,
    `SELECT sign_in, email, name_en, status FROM login WHERE id = ${String(id)}`,
  )
const sessionsOf = (t: TestWorker, id: number) =>
  rows(t.db, `SELECT 1 AS x FROM session WHERE account_id = ${String(id)}`)

async function seed() {
  const admin = await portalAs(d1(), 'admin')
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Holder',
    key: 'sampleholder',
    email: EMAIL,
  })
  /** The login made for a record: its number is the sign-in name. Signed in once. */
  const loginFor = async (number: string, email: string | null = EMAIL) => {
    const id = await insertAccount(admin.db, number, PORTAL_HASH, { role: 'patient', email })
    await signedIn(admin, number, PORTAL_PASS)
    return id
  }
  const child = async () => {
    const id = await insertPatient(admin.db, {
      number: CHILD,
      first: 'Sample',
      last: 'Child',
      key: 'samplechild',
    })
    return id
  }
  const unlink = (login: number, record: number) =>
    admin.db
      .prepare('DELETE FROM login_patient WHERE login_id = ?1 AND patient_id = ?2')
      .bind(login, record)
      .run()
  return { admin, patient, loginFor, child, unlink }
}

/** The login is removed: nothing of the patient, no session, and its number is unknown. */
async function expectRemoved(admin: TestWorker, login: number) {
  const now = await loginRow(admin, login)
  expect(now).toMatchObject({ email: null, name_en: '', status: 'disabled' })
  expect(now?.sign_in).toMatch(/^erased-/)
  expect(await sessionsOf(admin, login)).toEqual([])
}

describe('cr-11-sit7-pen-01: a login whose link was taken off before the deletion', () => {
  it.each([
    ['taken off', true],
    ['still linked (the control)', false],
  ])('%s, no other record: named under what goes, and removed', async (_, off) => {
    const s = await seed()
    const login = await s.loginFor(NUMBER)
    await link(s.admin.db, login, s.patient)
    if (off) await s.unlink(login, s.patient)
    await s.admin.get(erasePath(s.patient))
    expect(erasePage(s.admin).goes.logins).toEqual([{ signIn: NUMBER, deleted: true, own: true }])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    await expectRemoved(s.admin, login)
    const signIn = await s.admin.post('/sign-in/', { id: NUMBER, password: PORTAL_PASS })
    expect(signIn.statusCode).toBe(401)
  })

  it('that opens a child’s record: kept without email and names, named under what stays', async () => {
    const s = await seed()
    const login = await s.loginFor(NUMBER)
    const child = await s.child()
    await link(s.admin.db, login, child, 'child')
    await s.admin.get(erasePath(s.patient))
    expect(erasePage(s.admin).goes.logins).toMatchObject([
      { signIn: NUMBER, deleted: false, own: true, opens: [{ id: child }] },
    ])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await loginRow(s.admin, login)).toEqual({
      sign_in: NUMBER,
      email: null,
      name_en: '',
      status: 'active',
    })
    expect(await rows(s.admin.db, 'SELECT patient_id FROM login_patient')).toEqual([
      { patient_id: child },
    ])
  })

  it('made for a record merged into this one: removed too', async () => {
    const s = await seed()
    const old = await insertPatient(s.admin.db, {
      number: OLD,
      first: 'Sample',
      last: 'Holder',
      key: 'sampleholder',
    })
    // As a merge leaves them: the number points at the kept record.
    await s.admin.db
      .prepare('UPDATE patient SET merged_into = ?2 WHERE id = ?1')
      .bind(old, s.patient)
      .run()
    await s.admin.db
      .prepare('UPDATE issued_number SET patient_id = ?2, alias_since = ?3 WHERE number = ?1')
      .bind(OLD, s.patient, NOW)
      .run()
    const login = await s.loginFor(OLD)
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    await expectRemoved(s.admin, login)
  })

  it('a login of somebody else that only has the record’s email, and staff, are left alone', async () => {
    const s = await seed()
    const relative = await s.child()
    // The record's own login has no email; the relative's carries the same one as the record.
    const own = await s.loginFor(NUMBER, null)
    const other = await s.loginFor(CHILD)
    await link(s.admin.db, other, relative)
    const before = await rows(
      s.admin.db,
      `SELECT * FROM login WHERE id <> ${String(own)} ORDER BY id`,
    )
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    await expectRemoved(s.admin, own)
    expect(
      await rows(s.admin.db, `SELECT * FROM login WHERE id <> ${String(own)} ORDER BY id`),
    ).toEqual(before)
    expect(await sessionsOf(s.admin, other)).toHaveLength(1)
  })

  it('a staff login whose sign-in is the number is never touched', async () => {
    const s = await seed()
    const staff = await insertAccount(s.admin.db, NUMBER, PORTAL_HASH, {
      role: 'assistant',
      email: 'staff.sample@example.com',
    })
    const before = await loginRow(s.admin, staff)
    await s.admin.get(erasePath(s.patient))
    expect(erasePage(s.admin).goes.logins).toEqual([])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await loginRow(s.admin, staff)).toEqual(before)
  })

  it('made after the page was shown: 409 `changed`, and the batch itself writes nothing', async () => {
    const s = await seed()
    const shown = await shownAt(s.admin, erasePath(s.patient))
    const sql = eraseStampSql(['email'])
    const stamp = { sql, value: await eraseStamp(s.admin.db, sql, s.patient, NOW) }
    const login = await s.loginFor(NUMBER)
    const answer = await s.admin.post(erasePath(s.patient), { ...FULL, shown })
    expect(answer.statusCode).toBe(409)
    expect(erasePage(s.admin).goes.logins).toMatchObject([{ signIn: NUMBER, deleted: true }])
    const done = await erasePatient(
      { db: s.admin.db, now: NOW, session: null },
      {
        patient: s.patient,
        askedBy: 'desk',
        at: NOW,
        author: s.admin.loginId,
        mayDelete: false,
        bookings: [],
        requests: [],
        stamp,
      },
    )
    expect(done).toBe('changed')
    expect(await rows(s.admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
    expect((await loginRow(s.admin, login))?.sign_in).toBe(NUMBER)
  })
})

describe('cr-11-T63: a form of the erase page without `shown`', () => {
  it.each([
    ['absent', {}],
    ['empty', { shown: '' }],
  ])('%s: 409 `changed` with the page as it is, nothing written', async (_, sent) => {
    const s = await seed()
    const answer = await s.admin.post(erasePath(s.patient), { ...FULL, ...sent })
    expect(answer.statusCode).toBe(409)
    const page = erasePage(s.admin)
    expect(page.form).toMatchObject({ problem: 'changed', values: { patient_no: NUMBER } })
    expect(page.shown).toMatch(/^[0-9a-f]{64}$/)
    expect(await rows(s.admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
    expect(await rows(s.admin.db, 'SELECT id FROM patient WHERE deleted_at IS NOT NULL')).toEqual(
      [],
    )
  })
})

describe('the locked record says which check-up it was (contract 1.27.14)', () => {
  it('counts the interval from the operation, as the Surgical pathway tab does', async () => {
    const s = await seed()
    const doctor = await portalAs(d1(), 'doctor', s.admin)
    await s.admin.db
      .prepare(
        `INSERT INTO pathway_event (patient_id, stage, surgery_date, author, at)
         VALUES (?1, 'operated', '2026-12-01', ?2, ?3)`,
      )
      .bind(s.patient, doctor.loginId, NOW)
      .run()
    const checkUp = (kind: string, dueOn: string) =>
      s.admin.db
        .prepare(
          `INSERT INTO follow_up (patient_id, kind, due_on, note, created_at, created_by)
           VALUES (?1, ?2, ?3, '', ?4, ?5)`,
        )
        .bind(s.patient, kind, dueOn, NOW, doctor.loginId)
        .run()
    await checkUp('post_op', '2026-12-08')
    await checkUp('post_op', '2026-12-20')
    await checkUp('requested', '2026-12-31')
    await s.admin.get(`/staff/patients/${String(s.patient)}/path/`)
    const tab = vm(s.admin.calls, 'staffPortal.record').body
    const onTab = tab.section === 'path' ? tab.followUps.map((f) => f.interval) : []
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    await s.admin.get(`/staff/admin/sealed/${String(s.patient)}/`)
    const locked = model(s.admin.calls, 'admin.sealedRecord') as AdminSealedRecordVM
    expect(locked.followUps?.map((f) => f.interval)).toEqual(['week_1', null, null])
    expect(onTab).toEqual(['week_1', null, null])
  })
})
