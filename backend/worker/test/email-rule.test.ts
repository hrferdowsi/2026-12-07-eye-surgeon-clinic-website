// cr-11-T67: one email for a patient and their own account (openapi.yaml Q13; R104, BA-114).
// Test data only.
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { insertAccount, type StaffTest } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const OLD = 'old.sample@example.com'
const NEW = 'new.sample@example.com'
const TAKEN = 'taken.sample@example.com'

let made = 0

/** An assistant, and a record with a patient login linked as `relationship`. */
async function setUp(
  emails: { record: string | null; account: string | null },
  relationship = 'self',
  on?: StaffTest,
) {
  made += 1
  const s = on ?? (await portalAs(d1(), 'assistant'))
  const number = String(4_100_000 + made)
  const signIn = String(4_200_000 + made)
  const patient = await insertPatient(s.db, {
    number,
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: '+989120000031',
    email: emails.record,
  })
  const login = await insertAccount(s.db, signIn, 'hash', {
    role: 'patient',
    email: emails.account,
  })
  await link(s.db, login, patient, relationship)
  const form = (email: string, more: Record<string, string> = {}) => ({
    first: 'سارا',
    last: 'نمونه',
    tel: '09120000031',
    email,
    ...more,
  })
  const details = `/staff/patients/${String(patient)}/details/`
  return { s, patient, login, form, details, emailPath: `${details}email/` }
}

type Made = Awaited<ReturnType<typeof setUp>>

async function emails({ s, patient, login }: Made) {
  const p = await row<{ email: string | null }>(
    s.db,
    `SELECT email FROM patient WHERE id = ${String(patient)}`,
  )
  const l = await row<{ email: string | null }>(
    s.db,
    `SELECT email FROM login WHERE id = ${String(login)}`,
  )
  return { record: p?.email ?? null, account: l?.email ?? null }
}

const lines = ({ s, patient }: Made) =>
  rows<{ target_login: number | null; fields: string }>(
    s.db,
    `SELECT target_login, fields FROM audit WHERE patient_id = ${String(patient)}
     AND action = 'patient_edit' ORDER BY id`,
  )

const notice = ({ s }: Made) =>
  row<{ notice: string }>(
    s.db,
    `SELECT n.notice FROM staff_notice n JOIN session x ON x.id = n.session_id
     WHERE x.account_id = ${String(s.accountId)}`,
  )

const other = (s: StaffTest, email: string) =>
  insertAccount(s.db, `holder${String((made += 1))}@example.com`, 'hash', {
    role: 'assistant',
    email,
  })

describe('cr-11-T67: the details form (Q13 b, d)', () => {
  it('BA-114 d: a changed email reaches the own login, with one line for each and the field name only', async () => {
    const t = await setUp({ record: OLD, account: OLD })
    expect((await t.s.post(t.details, t.form(NEW))).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: NEW, account: NEW })
    const written = await lines(t)
    expect(written.map((l) => l.target_login)).toContain(t.login)
    expect(written.filter((l) => l.target_login === t.login)).toEqual([
      { target_login: t.login, fields: 'email' },
    ])
    expect(JSON.stringify(written)).not.toContain('@')
    expect(await notice(t)).toEqual({ notice: 'saved' })
    const hash = await row<{ h: string }>(
      t.s.db,
      `SELECT password_hash AS h FROM login WHERE id = ${String(t.login)}`,
    )
    expect(hash?.h).toBe('hash')
  })

  it('BA-114 d: a removed email leaves both empty; a form that sends the same email leaves the login alone', async () => {
    const t = await setUp({ record: OLD, account: NEW })
    expect((await t.s.post(t.details, t.form(OLD, { city: 'تهران' }))).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: OLD, account: NEW })
    expect((await t.s.post(t.details, t.form(''))).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: null, account: null })
  })

  it('BA-114 e: an address another login holds stays on the record only, with email_record_only', async () => {
    const t = await setUp({ record: OLD, account: OLD })
    await other(t.s, TAKEN)
    expect((await t.s.post(t.details, t.form(TAKEN))).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: TAKEN, account: OLD })
    expect(await notice(t)).toEqual({ notice: 'email_record_only' })
    expect((await lines(t)).filter((l) => l.target_login === t.login)).toEqual([])
  })

  it('BA-114 e: two records given one address at the same time: one login takes it', async () => {
    const a = await setUp({ record: null, account: null })
    const b = await setUp({ record: null, account: null }, 'self', a.s)
    const answers = await Promise.all([
      a.s.post(a.details, a.form(NEW)),
      b.s.post(b.details, b.form(NEW)),
    ])
    expect(answers.map((r) => r.statusCode)).toEqual([303, 303])
    const got = [await emails(a), await emails(b)]
    expect(got.map((g) => g.record)).toEqual([NEW, NEW])
    expect(got.filter((g) => g.account === NEW)).toHaveLength(1)
  })

  it('BA-114 f: a parent’s login is never touched', async () => {
    const t = await setUp({ record: OLD, account: OLD }, 'mother')
    expect((await t.s.post(t.details, t.form(NEW))).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: NEW, account: OLD })
  })
})

describe('cr-11-T67: details/email/ (Q13 c)', () => {
  it('BA-114 c: two different emails stay; after “both” the chosen one is on both, password and session kept', async () => {
    for (const chosen of [OLD, NEW]) {
      const t = await setUp({ record: OLD, account: NEW })
      expect((await t.s.post(t.emailPath, { op: 'both', email: chosen })).statusCode).toBe(303)
      expect(await emails(t)).toEqual({ record: chosen, account: chosen })
      expect(await notice(t)).toEqual({ notice: 'email_set' })
      expect(await lines(t)).toHaveLength(1)
      await t.s.db.prepare('UPDATE login SET email = NULL WHERE id = ?1').bind(t.login).run()
    }
  })

  it('BA-114 c: the address already on both sides writes nothing', async () => {
    const t = await setUp({ record: 'same.sample@example.com', account: 'same.sample@example.com' })
    const res = await t.s.post(t.emailPath, { op: 'both', email: 'same.sample@example.com' })
    expect(res.statusCode).toBe(303)
    expect(await lines(t)).toEqual([])
  })

  it('BA-114 g: every 409 and 422 writes nothing; a doctor is 403; GET redirects to the details', async () => {
    const t = await setUp({ record: 'r1.sample@example.com', account: 'a1.sample@example.com' })
    await other(t.s, 'held.sample@example.com')
    await t.s.db
      .prepare('UPDATE patient SET email = ?2 WHERE id = ?1')
      .bind(t.patient, 'held.sample@example.com')
      .run()
    const before = await emails(t)
    const problem = () => vm(t.s.calls, 'staffPortal.record').body
    const cases: [Record<string, string>, number, string | null][] = [
      [{ op: 'both', email: 'gone.sample@example.com' }, 409, 'email_changed'],
      [{ op: 'both', email: 'held.sample@example.com' }, 409, 'email_in_use'],
      [{ op: 'add', email: 'held.sample@example.com' }, 409, 'has_email'],
      [{ op: 'add', email: 'gone.sample@example.com' }, 409, 'email_changed'],
      [{ op: 'other', email: 'gone.sample@example.com' }, 422, null],
      [{ email: 'gone.sample@example.com' }, 422, null],
      [{ op: 'both', email: '' }, 422, null],
      [{ op: 'both', email: 'not an address' }, 422, null],
      [{ op: 'add', email: `${'a'.repeat(250)}@example.com` }, 422, null],
    ]
    for (const [body, status, code] of cases) {
      expect((await t.s.post(t.emailPath, body)).statusCode, JSON.stringify(body)).toBe(status)
      expect(problem()).toMatchObject({ section: 'details', form: { problem: code } })
    }
    expect(await emails(t)).toEqual(before)
    expect(await lines(t)).toEqual([])
    const get = await t.s.get(t.emailPath)
    expect([get.statusCode, get.headers.location]).toEqual([303, t.details])
    const doctor = await portalAs(d1(), 'doctor', t.s)
    const refused = await doctor.post(t.emailPath, { op: 'both', email: before.account ?? '' })
    expect(refused.statusCode).toBe(403)
    expect(await emails(t)).toEqual(before)
    const unknown = await t.s.post('/staff/patients/999999/details/email/', { op: 'add' })
    expect(unknown.statusCode).toBe(404)
  })

  it('add: fills the record, then the own login without one; a held address is record only', async () => {
    const t = await setUp({ record: null, account: null })
    const res = await t.s.post(t.emailPath, { op: 'add', email: 'added.sample@example.com' })
    expect(res.statusCode).toBe(303)
    expect(await emails(t)).toEqual({
      record: 'added.sample@example.com',
      account: 'added.sample@example.com',
    })
    expect(await notice(t)).toEqual({ notice: 'email_added' })

    const u = await setUp({ record: null, account: null }, 'self', t.s)
    await other(u.s, 'family.sample@example.com')
    await u.s.post(u.emailPath, { op: 'add', email: 'family.sample@example.com' })
    expect(await emails(u)).toEqual({ record: 'family.sample@example.com', account: null })
    expect(await notice(u)).toEqual({ notice: 'email_record_only' })

    const v = await setUp({ record: null, account: 'own.sample@example.com' }, 'self', t.s)
    await v.s.post(v.emailPath, { op: 'add', email: 'fresh.sample@example.com' })
    expect(await emails(v)).toEqual({
      record: 'fresh.sample@example.com',
      account: 'own.sample@example.com',
    })
    expect(await notice(v)).toEqual({ notice: 'email_added' })
  })
})

describe('cr-11-T67: an approval and a merge', () => {
  it('BA-114 d: an approved change request moves the own login; a held address stays on the record', async () => {
    const admin = await portalAs(d1(), 'admin')
    await other(admin, 'approved-held.sample@example.com')
    for (const [to, account, word] of [
      ['approved.sample@example.com', 'approved.sample@example.com', 'decided'],
      ['approved-held.sample@example.com', 'was2.sample@example.com', 'email_record_only'],
    ] as const) {
      const was = word === 'decided' ? 'was1.sample@example.com' : 'was2.sample@example.com'
      const t = await setUp({ record: was, account: was }, 'self', admin)
      const request = await admin.db
        .prepare(
          `INSERT INTO admin_request (kind, raised_by, patient_id, proposed, created_at)
           VALUES ('detail_change', ?1, ?2, ?3, 1797064200) RETURNING id`,
        )
        .bind(t.login, t.patient, JSON.stringify([{ field: 'email', old: was, new: to }]))
        .first<{ id: number }>()
      const res = await admin.post(`/staff/admin-requests/${String(request?.id)}/decide/`, {
        decision: 'done',
        reply: '',
      })
      expect(res.statusCode).toBe(303)
      expect(await emails(t)).toEqual({ record: to, account })
      expect(await notice(t)).toEqual({ notice: word })
    }
  })

  it('Q13 a: a merge fills the empty side of the kept record’s own login', async () => {
    const admin = await portalAs(d1(), 'admin')
    const keep = await setUp({ record: null, account: null }, 'self', admin)
    const gone = await insertPatient(admin.db, {
      number: '4300001',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      email: 'merged.sample@example.com',
    })
    const res = await admin.post('/staff/admin/merge/confirm/', {
      keep: String(keep.patient),
      other: String(gone),
      pick_email: 'other',
      sure: 'yes',
    })
    expect(res.statusCode).toBe(303)
    expect(await emails(keep)).toEqual({
      record: 'merged.sample@example.com',
      account: 'merged.sample@example.com',
    })
  })
})
