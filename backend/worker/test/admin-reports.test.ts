// cr-8-T38: the users table, its export and the audit log view, through the fetch handler on
// local D1 (R84/BA-76, R88/BA-79, R58; openapi.yaml /{plang}/staff/admin/users/, /users/page/{n}/,
// /users/export/, /audit/, /audit/page/{n}/; P8, P12, P14, P15; architecture 3.9 "CSV export").
// Test data only: names marked نمونه or Sample, example.com emails, 0912 000 00xx phones.
import { describe, expect, it } from 'vitest'
import { csv, csvCell } from '../src/reports/csv.js'
import { encode, row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, PORTAL_HASH, portalAs, vm } from './helpers/portal.js'
import { FORM, insertAccount, SAME } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

/** A doctor who must change the one-time password, a disabled assistant, and a patient login
 *  linked to a record with its number. */
async function seed(t: TestWorker) {
  const mustChange = await insertAccount(t.db, 'doctor.new@example.com', PORTAL_HASH, {
    role: 'doctor',
    email: 'doctor.new@example.com',
  })
  await t.db
    .prepare('UPDATE login SET must_change = 1, name_fa = ?2, name_en = ?3 WHERE id = ?1')
    .bind(mustChange, 'دکتر نمونه', 'Dr Sample')
    .run()
  const disabled = await insertAccount(t.db, 'assistant.off@example.com', PORTAL_HASH, {
    role: 'assistant',
    email: 'assistant.off@example.com',
  })
  await t.db.prepare("UPDATE login SET status = 'disabled' WHERE id = ?1").bind(disabled).run()
  const patientLogin = await insertAccount(t.db, '2700001', PORTAL_HASH, { role: 'patient' })
  const record = await insertPatient(t.db, {
    number: '2700001',
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: '+989120000031',
  })
  await link(t.db, patientLogin, record)
  return { mustChange, disabled, patientLogin, record }
}

describe('cr-8-T38: the CSV writer (architecture 3.9)', () => {
  it("a cell starting with =, +, -, @, a tab or a carriage return is prefixed with '; quotes are doubled; every field quoted; BOM and CRLF", () => {
    for (const start of ['=', '+', '-', '@', '\t', '\r']) {
      expect(csvCell(`${start}1+1`)).toBe(`"'${start}1+1"`)
    }
    expect(csvCell('Sample "Quoted"')).toBe('"Sample ""Quoted"""')
    expect(csvCell('سارا')).toBe('"سارا"')
    expect(
      csv([
        ['a', 'b'],
        ['c', ''],
      ]),
    ).toBe('\uFEFF"a","b"\r\n"c",""\r\n')
  })
})

describe('cr-8-T38: the users table and its export (R84, BA-76)', () => {
  it('BA-76: every login with R84’s columns; role doctor and status must_change shows only that one; the export holds exactly those rows with a BOM, CRLF and Persian readable, and is audited by filter names', async () => {
    const admin = await portalAs(d1(), 'admin')
    const s = await seed(admin)
    expect((await admin.get('/staff/admin/users/')).statusCode).toBe(200)
    const all = vm(admin.calls, 'admin.users')
    const count = await row<{ n: number }>(admin.db, 'SELECT count(*) AS n FROM login')
    expect(all.total).toBe(count?.n)
    expect(all.rows.map((r) => r.id)).toEqual(
      expect.arrayContaining([s.mustChange, s.disabled, s.patientLogin]),
    )
    expect(all.rows.find((r) => r.id === s.patientLogin)).toMatchObject({
      role: 'patient',
      signIn: '2700001',
      status: 'active',
      linked: ['2700001'],
    })
    expect(all.rows.find((r) => r.id === s.disabled)?.status).toBe('disabled')
    expect(all.rows.find((r) => r.id === s.mustChange)).toMatchObject({
      name: 'دکتر نمونه',
      role: 'doctor',
      email: 'doctor.new@example.com',
      status: 'must_change',
    })

    const filtered = await admin.post('/staff/admin/users/', {
      role: 'doctor',
      status: 'must_change',
    })
    expect(filtered.statusCode).toBe(200)
    const only = vm(admin.calls, 'admin.users')
    expect(only.rows.map((r) => r.id)).toEqual([s.mustChange])
    expect(only).toMatchObject({
      total: 1,
      page: 1,
      pages: 1,
      filter: { role: 'doctor', status: 'must_change' },
    })

    const res = await admin.post('/staff/admin/users/export/', {
      role: 'doctor',
      status: 'must_change',
    })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8')
    expect(res.headers['content-disposition']).toBe('attachment; filename="users-2026-12-12.csv"')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(Array.from(res.bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    const text = res.body
    const lines = text.split('\r\n')
    expect(lines.at(-1)).toBe('')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe(
      '"نام","نقش","عنوان","شمارهٔ ورود","ایمیل","وضعیت","پرونده‌های پیوسته","ساخته شده","آخرین ورود"',
    )
    expect(lines[1]).toMatch(
      /^"دکتر نمونه","پزشک","","doctor\.new@example\.com","doctor\.new@example\.com","باید رمز را عوض کند","",/,
    )
    expect(
      await rows(admin.db, "SELECT actor, action, fields FROM audit WHERE action = 'users_export'"),
    ).toEqual([{ actor: admin.loginId, action: 'users_export', fields: 'role,status' }])

    // English headings on /en; a GET of the export is the users page (P12).
    const en = await admin.post('/en/staff/admin/users/export/', {})
    expect(en.body.split('\r\n')[0]).toBe(
      '"Name","Role","Title","Sign-in","Email","Status","Linked records","Created","Last sign-in"',
    )
    const get = await admin.get('/staff/admin/users/export/')
    expect(get.statusCode).toBe(303)
    expect(get.headers.location).toBe('/staff/admin/users/')
  })

  it("architecture 3.9: a name starting with = is exported with a leading ' (formula guard)", async () => {
    const admin = await portalAs(d1(), 'admin')
    const id = await insertAccount(admin.db, 'formula@example.com', PORTAL_HASH, {
      role: 'assistant',
      email: 'formula@example.com',
    })
    await admin.db
      .prepare('UPDATE login SET name_en = \'=HYPERLINK("http://example.com")\' WHERE id = ?1')
      .bind(id)
      .run()
    const res = await admin.post('/en/staff/admin/users/export/', { q: 'formula' })
    const lines = res.body.split('\r\n')
    expect(lines[1]?.startsWith('"\'=HYPERLINK(""http://example.com"")","Assistant"')).toBe(true)
  })

  it('R84: q matches a name, sign-in or email; a role or status outside the enum is 422; pages of 50 (P15), a page past the last is 404', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.db.batch(
      Array.from({ length: 55 }, (_, i) =>
        admin.db
          .prepare(
            `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
             VALUES (?1, 'patient', '', 'Sample Many', 'x', ?2)`,
          )
          .bind(String(2_800_000 + i), NOW),
      ),
    )
    await admin.post('/staff/admin/users/', { q: '2800054' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.signIn)).toEqual(['2800054'])
    await admin.post('/en/staff/admin/users/', { q: 'sample many' })
    expect(vm(admin.calls, 'admin.users')).toMatchObject({ total: 55, pages: 2 })
    // A % in q is a letter, not a wildcard.
    await admin.post('/staff/admin/users/', { q: '%' })
    expect(vm(admin.calls, 'admin.users').total).toBe(0)

    expect((await admin.post('/staff/admin/users/', { role: 'owner' })).statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.users').filter).toMatchObject({ role: 'owner' })
    expect((await admin.post('/staff/admin/users/', { status: 'x' })).statusCode).toBe(422)

    expect((await admin.get('/staff/admin/users/page/2/')).statusCode).toBe(200)
    const two = vm(admin.calls, 'admin.users')
    expect(two.page).toBe(2)
    expect(two.rows.length).toBe(two.total - 50)
    expect((await admin.get('/staff/admin/users/page/3/')).statusCode).toBe(404)
    expect((await admin.get('/staff/admin/users/page/0/')).statusCode).toBe(404)
  })

  it('R84, R55: a login paused by 20 wrong sign-ins shows as locked, and the locked filter finds it', async () => {
    const admin = await portalAs(d1(), 'admin')
    const id = await insertAccount(admin.db, 'locked.sample@example.com', PORTAL_HASH, {
      role: 'assistant',
      email: 'locked.sample@example.com',
    })
    for (let i = 0; i < 20; i += 1) {
      await admin.app.inject({
        method: 'POST',
        url: '/sign-in/',
        headers: { 'content-type': FORM, ...SAME },
        remoteAddress: `10.0.0.${String(i + 1)}`,
        payload: encode({ user: 'locked.sample@example.com', pass: `wrong ${String(i)}` }),
      })
    }
    await admin.post('/staff/admin/users/', { status: 'locked' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.id)).toEqual([id])
    await admin.post('/staff/admin/users/', { status: 'active', q: 'locked.sample' })
    expect(vm(admin.calls, 'admin.users').rows).toEqual([])
  })
})

describe('cr-8-T38: the audit log view (R88, BA-79, R58)', () => {
  it('BA-79: an assistant opens a record and changes its phone, the admin exports: the view shows the three lines with the field and not the number; sign-ins ok and wrong are listed', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const id = await insertPatient(admin.db, {
      number: '2900001',
      first: 'Sample',
      last: 'Phone',
      key: 'samplephone',
      email: 'phone.sample@example.com',
    })
    await admin.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: assistant.signIn, pass: 'not the password' }),
    })
    expect((await assistant.get(`/staff/patients/${String(id)}/details/`)).statusCode).toBe(200)
    const saved = await assistant.post(`/staff/patients/${String(id)}/details/`, {
      first: 'Sample',
      last: 'Phone',
      email: 'phone.sample@example.com',
      tel: '0912 000 0041',
    })
    expect(saved.statusCode).toBe(303)
    expect((await admin.post('/staff/admin/users/export/', {})).statusCode).toBe(200)

    expect((await admin.get('/staff/admin/audit/')).statusCode).toBe(200)
    const view = vm(admin.calls, 'admin.audit')
    const [exported, edited, opened] = view.rows
    expect(exported).toMatchObject({
      action: 'users_export',
      actor: { id: admin.loginId, role: 'admin' },
    })
    expect(edited).toMatchObject({
      action: 'patient_edit',
      actor: { id: assistant.loginId, role: 'assistant' },
      actingAdmin: null,
      patient: '2900001',
      fields: ['tel'],
      reason: null,
    })
    expect(opened).toMatchObject({ action: 'open', patient: '2900001', fields: [] })
    expect(JSON.stringify(view.rows)).not.toContain('0041')
    const actions = view.rows.map((r) => r.action)
    expect(actions).toContain('sign_in')
    expect(actions).toContain('sign_in_wrong')

    // Filters: by patient number, by action, by who.
    await admin.post('/staff/admin/audit/', { patient_no: '2900001' })
    expect(vm(admin.calls, 'admin.audit').rows.map((r) => r.action)).toEqual([
      'patient_edit',
      'open',
    ])
    await admin.post('/staff/admin/audit/', { action: 'users_export' })
    expect(vm(admin.calls, 'admin.audit').rows.map((r) => r.action)).toEqual(['users_export'])
    await admin.post('/staff/admin/audit/', { login: assistant.signIn, action: 'open' })
    expect(vm(admin.calls, 'admin.audit').rows).toHaveLength(1)
    await admin.post('/staff/admin/audit/', { login: 'nobody@example.com' })
    expect(vm(admin.calls, 'admin.audit').rows).toEqual([])
    expect((await admin.post('/staff/admin/audit/', { patient_no: 'abc' })).statusCode).toBe(422)

    // Dates, Gregorian on /en: FIXED_NOW's day holds them all, the day before none.
    await admin.post('/en/staff/admin/audit/', {
      from_year: '2026',
      from_month: '12',
      from_day: '12',
      to_year: '2026',
      to_month: '12',
      to_day: '12',
    })
    expect(vm(admin.calls, 'admin.audit').rows.length).toBe(view.rows.length)
    await admin.post('/en/staff/admin/audit/', { to_year: '2026', to_month: '12', to_day: '11' })
    expect(vm(admin.calls, 'admin.audit').rows).toEqual([])
    expect(
      (
        await admin.post('/en/staff/admin/audit/', {
          from_year: '2026',
          from_month: '13',
          from_day: '1',
        })
      ).statusCode,
    ).toBe(422)
  })

  it('R58: an act_start line shows its reason; a write made while acting shows [admin] as [user] through actingAdmin', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const reason = 'Sample reason for checking the desk'
    expect(
      (await admin.post('/staff/admin/act/', { login: String(assistant.loginId), reason }))
        .statusCode,
    ).toBe(303)
    expect(
      (await admin.post('/staff/closures/', { date: '2026-12-21', span: 'day' })).statusCode,
    ).toBe(303)
    expect((await admin.post('/session/act/stop/')).statusCode).toBe(303)
    await admin.post('/staff/admin/audit/', { login: admin.signIn })
    const lines = vm(admin.calls, 'admin.audit').rows
    expect(lines.map((l) => l.action).slice(0, 3)).toEqual([
      'act_end',
      'closure_create',
      'act_start',
    ])
    expect(lines[1]).toMatchObject({
      actor: { id: assistant.loginId, role: 'assistant' },
      actingAdmin: { id: admin.loginId, role: 'admin' },
      reason: null,
    })
    expect(lines[2]).toMatchObject({
      actor: { id: admin.loginId },
      targetLogin: assistant.signIn,
      fields: ['reason'],
      reason,
    })
  })

  it('R88: no path changes or deletes a line: other methods on the audit paths are 405, a POST only filters, and lines stay', async () => {
    const admin = await portalAs(d1(), 'admin')
    const before = await rows(admin.db, 'SELECT * FROM audit ORDER BY id')
    for (const method of ['PUT', 'DELETE', 'PATCH'] as const) {
      const res = await admin.app.inject({
        method,
        url: '/staff/admin/audit/',
        headers: admin.headers,
      })
      expect(res.statusCode, method).toBe(405)
    }
    await admin.post('/staff/admin/audit/', { action: 'sign_in' })
    expect(await rows(admin.db, 'SELECT * FROM audit ORDER BY id')).toEqual(before)
    expect((await admin.get('/staff/admin/audit/page/1/')).statusCode).toBe(200)
    expect((await admin.get('/staff/admin/audit/page/2/')).statusCode).toBe(404)
  })
})
