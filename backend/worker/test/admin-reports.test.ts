// cr-8-T38: the users table, its export and the audit log view, through the fetch handler on
// local D1 (R84/BA-76, R88/BA-79, R58; openapi.yaml /{plang}/staff/admin/users/, /users/page/{n}/,
// /users/export/, /audit/, /audit/page/{n}/; P8, P12, P14, P15; architecture 3.9 "CSV export").
// Test data only: names marked نمونه or Sample, example.com emails, 0912 000 00xx phones.
import { describe, expect, it } from 'vitest'
import { auditPage, NO_AUDIT_FILTER } from '../src/reports/audit.js'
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

describe('cr-8 sit 4: users search, names and locks (R84, R58, standards 13g)', () => {
  it('cr-8-sit4-functional-1 / pen-01 (R84, UsersFilterForm.q maxLength 80): 80 Persian letters, 80 Latin letters and 25 of _ % \\ answer 200 on the page and the export; long names are found; wildcards are letters', async () => {
    const admin = await portalAs(d1(), 'admin')
    const long = 'محمدرضا سیدحسینی‌نژاد اصفهانی'
    const odd = 'Sample a_b%c\\d'
    for (const [i, name] of [long, odd].entries()) {
      await admin.db
        .prepare(
          `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
           VALUES (?1, 'patient', ?2, ?2, 'x', ?3)`,
        )
        .bind(String(2_830_000 + i), name, NOW)
        .run()
    }
    const qs = ['س'.repeat(80), 'a'.repeat(80), '_%\\'.repeat(8) + '_', long]
    expect(Array.from(qs[2] ?? '')).toHaveLength(25)
    for (const q of qs) {
      for (const path of ['/en/staff/admin/users/', '/en/staff/admin/users/export/']) {
        const res = await admin.post(path, { q })
        expect(res.statusCode, `${path} ${String(Array.from(q).length)}`).toBe(200)
      }
    }
    await admin.post('/en/staff/admin/users/', { q: long })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.signIn)).toEqual(['2830000'])
    await admin.post('/en/staff/admin/users/', { q: 'B%C\\' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.signIn)).toEqual(['2830001'])
    // `_` and `%` match only themselves.
    await admin.post('/en/staff/admin/users/', { q: 'a_c' })
    expect(vm(admin.calls, 'admin.users').rows).toEqual([])
    expect((await admin.post('/en/staff/admin/users/', { q: 'a'.repeat(81) })).statusCode).toBe(422)
  })

  it('cr-8-sit4-functional-2 / regression-1 (R84, R58): a login with no name of its own is named and found by its own record; a guardian-only login by its sign-in; in the table, the export, the act list and the banner', async () => {
    const admin = await portalAs(d1(), 'admin')
    const own = await insertAccount(admin.db, '2840001', PORTAL_HASH, { role: 'patient' })
    const guardian = await insertAccount(admin.db, 'guardian.sample@example.com', PORTAL_HASH, {
      role: 'patient',
      email: 'guardian.sample@example.com',
    })
    await admin.db
      .prepare("UPDATE login SET name_fa = '', name_en = '' WHERE id IN (?1, ?2)")
      .bind(own, guardian)
      .run()
    const record = await insertPatient(admin.db, {
      number: '2840001',
      first: 'Sample',
      last: 'Deskmade',
      key: 'sampledeskmade',
    })
    await link(admin.db, own, record)
    await link(admin.db, guardian, record, 'mother')

    await admin.post('/en/staff/admin/users/', { q: 'deskmade' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => [r.id, r.name])).toEqual([
      [own, 'Sample Deskmade'],
    ])
    await admin.post('/en/staff/admin/users/', { q: 'guardian.sample' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.name)).toEqual([
      'guardian.sample@example.com',
    ])
    const exported = await admin.post('/en/staff/admin/users/export/', { q: 'Sample Deskmade' })
    expect(exported.statusCode).toBe(200)
    expect(exported.body).toContain('"Sample Deskmade","Patient"')

    expect((await admin.post('/en/staff/admin/act/', { role: 'patient' })).statusCode).toBe(200)
    const listed = vm(admin.calls, 'admin.act').users
    expect(listed.find((u) => u.id === own)?.name).toBe('Sample Deskmade')
    expect(listed.find((u) => u.id === guardian)?.name).toBe('guardian.sample@example.com')

    const started = await admin.post(`/staff/admin/act/${String(own)}/`, {
      reason: 'Checking what the patient sees',
    })
    expect(started.statusCode).toBe(303)
    expect((await admin.get('/en/portal/')).statusCode).toBe(200)
    expect(vm(admin.calls, 'portal.home').chrome.acting).toMatchObject({ as: 'Sample Deskmade' })
  })

  it('cr-8-sit4-performance-1 (standards 13g): a pause writes a lock row with the login id when the typed sign-in is a login’s, none for a made-up name; the users page reads them with no hashing', async () => {
    const admin = await portalAs(d1(), 'admin')
    const id = await insertAccount(admin.db, 'paused.sample@example.com', PORTAL_HASH, {
      role: 'assistant',
      email: 'paused.sample@example.com',
    })
    const wrong = (user: string, i: number) =>
      admin.app.inject({
        method: 'POST',
        url: '/sign-in/',
        headers: { 'content-type': FORM, ...SAME },
        remoteAddress: `10.0.1.${String(i + 1)}`,
        payload: encode({ user, pass: `wrong ${String(i)}` }),
      })
    for (let i = 0; i < 20; i += 1) {
      await wrong('paused.sample@example.com', i)
      await wrong('nobody.sample@example.com', i)
    }
    expect(
      await rows(
        admin.db,
        "SELECT DISTINCT subject FROM attempt WHERE subject >= 'lock|' AND subject < 'lock}'",
      ),
    ).toEqual([{ subject: `lock|${String(id)}` }])
    // Two pauses are live (both typed sign-ins), one login is locked.
    expect(
      await row(
        admin.db,
        "SELECT count(DISTINCT subject) AS n FROM attempt WHERE subject LIKE 'pause|%'",
      ),
    ).toEqual({ n: 2 })
    await admin.post('/staff/admin/users/', { status: 'locked' })
    expect(vm(admin.calls, 'admin.users').rows.map((r) => r.id)).toEqual([id])
    // 15 minutes on, the pause and the lock are over.
    await admin.db.prepare('UPDATE attempt SET at = at - 901').run()
    await admin.post('/staff/admin/users/', { status: 'locked' })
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
      (await admin.post(`/staff/admin/act/${String(assistant.loginId)}/`, { reason })).statusCode,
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

describe('bug cr-8-sit11-functional-4 (BA-55, R88): the audit view after a merge (migration 0013)', () => {
  it('cr-8-sit11-functional-4: after merging 2000017 into 2000011, the merge lines show both numbers, a line about 2000017 from before keeps 200 0017, and the filter by 2000017 finds it', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const keep = await insertPatient(admin.db, {
      number: '2000011',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: '+989120000051',
    })
    const other = await insertPatient(admin.db, {
      number: '2000017',
      first: 'سارة',
      last: 'نمونه',
      key: 'سارةنمونه',
      mobile: '+989120000052',
    })
    // A line about each record before the merge.
    expect((await assistant.get(`/staff/patients/${String(other)}/details/`)).statusCode).toBe(200)
    expect((await assistant.get(`/staff/patients/${String(keep)}/details/`)).statusCode).toBe(200)
    const merged = await admin.post('/staff/admin/merge/confirm/', {
      keep: String(keep),
      other: String(other),
      sure: 'yes',
    })
    expect(merged.statusCode).toBe(303)
    expect(
      await rows(
        admin.db,
        "SELECT number, patient_id, first_patient_id FROM issued_number WHERE number IN ('2000011', '2000017') ORDER BY number",
      ),
    ).toEqual([
      { number: '2000011', patient_id: keep, first_patient_id: null },
      { number: '2000017', patient_id: keep, first_patient_id: other },
    ])

    // 1. and 2. The "Records merged" lines: one per record, each with its own number.
    await admin.post('/staff/admin/audit/', { action: 'patient_merge' })
    expect(vm(admin.calls, 'admin.audit').rows.map((r) => r.patient)).toEqual([
      '2000017',
      '2000011',
    ])
    // A line about 2000017 from before the merge keeps its number.
    await admin.post('/staff/admin/audit/', { action: 'open' })
    expect(vm(admin.calls, 'admin.audit').rows.map((r) => r.patient)).toEqual([
      '2000011',
      '2000017',
    ])
    // 3. The filter by the old number finds the merged record's lines; by the kept, the kept's.
    await admin.post('/staff/admin/audit/', { patient_no: '2000017' })
    const byOld = vm(admin.calls, 'admin.audit').rows
    expect(byOld.map((r) => [r.action, r.patient])).toEqual([
      ['patient_merge', '2000017'],
      ['open', '2000017'],
    ])
    await admin.post('/staff/admin/audit/', { patient_no: '2000011' })
    expect(vm(admin.calls, 'admin.audit').rows.map((r) => [r.action, r.patient])).toEqual([
      ['patient_merge', '2000011'],
      ['open', '2000011'],
    ])
  })
})

describe('bug cr-8-sit11-performance-1 (architecture section 8): the audit view by dates only', () => {
  it('cr-8-sit11-performance-1: with dates only, 50 lines come back newest first, the same first page as ordered by id, read in order from audit_at', async () => {
    const db = d1().db
    // 300 lines over 30 days a year before FIXED_NOW (no other test writes then), one every 2.4
    // hours; ids grow with time.
    await db
      .prepare(
        `WITH RECURSIVE q(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM q WHERE i < 299)
         INSERT INTO audit (at, actor, action, fields) SELECT ?1 + i * 8640, NULL,
           'sign_in', '' FROM q`,
      )
      .bind(NOW - 365 * 86400)
      .run()
    const filter = { ...NO_AUDIT_FILTER, from: NOW - 360 * 86400, to: NOW - 340 * 86400 }
    const { lines, total } = await auditPage(db, filter, 1)
    expect(lines).toHaveLength(50)
    expect(total).toBeGreaterThan(50)
    const ats = lines.map((l) => l.at)
    expect([...ats].sort((a, b) => b - a)).toEqual(ats)
    const old = await rows<{ id: number }>(
      db,
      `SELECT id FROM audit a WHERE a.at >= ${String(filter.from)} AND a.at < ${String(filter.to)}
       ORDER BY a.id DESC LIMIT 50`,
    )
    expect(lines.map((l) => l.id)).toEqual(old.map((r) => r.id))
    const plan = (
      await db
        .prepare(
          `EXPLAIN QUERY PLAN SELECT a.id FROM audit a WHERE a.at >= ?1 AND a.at < ?2
           ORDER BY a.at DESC, a.id DESC LIMIT 50`,
        )
        .bind(filter.from, filter.to)
        .all<{ detail: string }>()
    ).results.map((r) => r.detail)
    expect(plan.join('\n')).toContain('audit_at')
    expect(plan.join('\n')).not.toContain('TEMP B-TREE')
  })
})

describe('cr-11-T157 (contract 1.27.7): the doctors the history names', () => {
  it('sends each doctor named by `doctor=<id>` in the page’s rows, with the name of that language, and none otherwise', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.get('/staff/admin/audit/')
    expect(vm(admin.calls, 'admin.audit').doctors).toEqual([])

    const made = await admin.db
      .prepare(
        "INSERT INTO doctor (title, name_fa, name_en, active, created_at) VALUES ('optometrist', 'نمونه', 'Sample Two', 1, 0) RETURNING id",
      )
      .first<{ id: number }>()
    const second = made?.id ?? 0
    await admin.db
      .prepare(
        "INSERT INTO audit (at, actor, action, fields) VALUES (?1, ?2, 'hours_set', ?3), (?1, ?2, 'closure_create', 'day=2026-12-21,office')",
      )
      .bind(NOW, admin.loginId, `sat=16:00-19:00,doctor=${String(second)}`)
      .run()
    await admin.get('/en/staff/admin/audit/')
    expect(vm(admin.calls, 'admin.audit').doctors).toEqual([
      { id: second, name: 'Sample Two', role: 'doctor', title: 'optometrist' },
    ])
  })
})

describe('cr-11-T165: the linked records of the users table (contract 1.27.9)', () => {
  it('id, own number, both names and relationship, oldest link first; merged and deleted ones left out', async () => {
    const admin = await portalAs(d1(), 'admin')
    const s = await seed(admin)
    const add = (number: string, first: string) =>
      insertPatient(admin.db, { number, first, last: 'Sample', key: `${first}sample` })
    const son = await add('2700002', 'Omid')
    const merged = await add('2700003', 'Merged')
    const gone = await add('2700004', 'Gone')
    await link(admin.db, s.patientLogin, son, 'mother')
    await link(admin.db, s.patientLogin, merged, 'other')
    await link(admin.db, s.patientLogin, gone, 'child')
    await admin.db
      .prepare('UPDATE patient SET merged_into = ?1 WHERE id = ?2')
      .bind(son, merged)
      .run()
    await admin.db.prepare('UPDATE patient SET deleted_at = ?1 WHERE id = ?2').bind(NOW, gone).run()
    // The number of a record merged into the son is now his alias: his own number is shown.
    await admin.db
      .prepare(
        "UPDATE issued_number SET patient_id = ?1, alias_since = ?2 WHERE number = '2700003'",
      )
      .bind(son, NOW)
      .run()
    await admin.get('/staff/admin/users/')
    const table = vm(admin.calls, 'admin.users')
    expect(table.rows.find((r) => r.id === s.patientLogin)?.linkedRecords).toEqual([
      {
        id: s.record,
        number: '2700001',
        first: 'سارا',
        firstEn: '',
        lastEn: '',
        last: 'نمونه',
        relationship: 'self',
      },
      {
        id: son,
        number: '2700002',
        first: 'Omid',
        last: 'Sample',
        firstEn: '',
        lastEn: '',
        relationship: 'mother',
      },
    ])
    expect(table.rows.find((r) => r.id === s.disabled)?.linkedRecords).toEqual([])
  })
})
