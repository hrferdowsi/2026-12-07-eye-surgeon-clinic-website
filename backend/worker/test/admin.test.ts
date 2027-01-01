// cr-8-T12: the admin's home and staff logins (R56, BA-45; openapi.yaml /{plang}/staff/admin/,
// /{plang}/staff/admin/users/new/, /{plang}/staff/admin/users/{lid}/{op}/; P8, P12; change
// request admin-home-before-t38), and PortalChromeVM.counts.callRequests. Test data only.
import { describe, expect, it } from 'vitest'
import { count, encode, row, rows } from './helpers/forms.js'
import { NOW, portalAs, vm } from './helpers/portal.js'
import { addRequest, FORM, SAME } from './helpers/staff.js'
import type { D1Database } from '../src/bindings.js'
import { usersFilterForm } from '../src/reports/users.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const OPTOMETRIST = {
  role: 'doctor',
  title: 'optometrist',
  name_fa: 'بینایی‌سنج نمونه',
  name_en: 'Sample Optometrist',
  email: 'optometrist.sample@example.com',
}

describe('cr-8-T12: the admin’s home (AdminHomeVM)', () => {
  it('an admin who signs in lands on /staff/admin/ (200) in fa and en, with open requests and counts per role', async () => {
    const admin = await portalAs(d1(), 'admin')
    await portalAs(d1(), 'assistant', admin)
    await admin.db
      .prepare(
        `INSERT INTO admin_request (kind, raised_by, reason, status, created_at)
         VALUES ('general', ?1, 'Sample general request.', 'open', ?2),
                ('general', ?1, 'Sample done request.', 'done', ?2)`,
      )
      .bind(admin.loginId, NOW)
      .run()
    for (const [url, lang] of [
      ['/staff/', 'fa'],
      ['/en/staff/', 'en'],
    ] as const) {
      const home = await admin.get(url)
      expect(home.headers.location).toBe(url.replace('staff/', 'staff/admin/'))
      const page = await admin.get(home.headers.location ?? '')
      expect(page.statusCode).toBe(200)
      const v = vm(admin.calls, 'admin.home')
      expect(v.chrome.lang).toBe(lang)
      expect(v.openRequests.map((r) => r.reason)).toEqual(['Sample general request.'])
      expect(v.openRequests[0]?.raisedBy.login).toMatchObject({ id: admin.loginId, role: 'admin' })
      // The account `maryam` of the test Worker is an admin too.
      expect(v.counts).toMatchObject({ admin: 2, assistant: 1, doctor: 0 })
    }
    // The sign-in itself lands there through /staff/.
    const signIn = await admin.app.inject({
      method: 'POST',
      url: '/en/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: admin.signIn, pass: 'a sample password 1' }),
    })
    expect(signIn.headers.location).toBe('/en/staff/')
  })

  it('a non-admin gets the P8 redirect', async () => {
    for (const role of ['doctor', 'assistant', 'patient'] as const) {
      const s = await portalAs(d1(), role)
      const home = role === 'patient' ? '/en/portal/' : '/en/staff/'
      expect((await s.get('/en/staff/admin/')).headers.location).toBe(home)
    }
  })

  it('PortalChromeVM.counts.callRequests: new call requests', async () => {
    const admin = await portalAs(d1(), 'admin')
    await addRequest(admin.db)
    await addRequest(admin.db)
    await admin.get('/staff/admin/')
    expect(vm(admin.calls, 'admin.home').chrome.counts?.callRequests).toBe(2)
  })
})

describe('cr-8-T12: staff logins by the admin (R56, BA-45)', () => {
  it('BA-45: the admin makes an optometrist doctor login with a one-time password and a calendar', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.get('/staff/admin/users/new/')
    expect(vm(admin.calls, 'admin.newUser').calendarsWithoutLogin.map((c) => c.id)).toContain(1)
    const res = await admin.post('/staff/admin/users/new/', {
      ...OPTOMETRIST,
      // (cr-11, R56) A calendar has no account yet, so the form says which one is used.
      doctor: 'new',
      form_token: 'new-user-token-01',
    })
    expect(res.statusCode).toBe(200)
    const page = vm(admin.calls, 'staffPortal.oneTimePassword')
    // (bug cr-11-sit7-functional-2-02) The name in the page's language, for the `h1`.
    expect(page).toMatchObject({
      kind: 'staff',
      signIn: OPTOMETRIST.email,
      owner: OPTOMETRIST.name_fa,
    })
    expect(
      await row(
        admin.db,
        `SELECT l.role, l.must_change, l.name_en, d.title FROM login l JOIN doctor d ON d.login_id = l.id
         WHERE l.email = '${OPTOMETRIST.email}'`,
      ),
    ).toEqual({
      role: 'doctor',
      must_change: 1,
      name_en: 'Sample Optometrist',
      title: 'optometrist',
    })
    expect(await rows(admin.db, "SELECT actor FROM audit WHERE action = 'login_create'")).toEqual([
      { actor: admin.loginId },
    ])
    // The same email again: 409 `email_taken`; the same token again: no password.
    const again = await admin.post('/staff/admin/users/new/', { ...OPTOMETRIST, doctor: 'new' })
    expect(again.statusCode).toBe(409)
    expect(vm(admin.calls, 'admin.newUser').form.problem).toBe('email_taken')
    const signIn = await admin.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: OPTOMETRIST.email, pass: page.password }),
    })
    expect(signIn.headers.location).toBe('/password/')
  })

  it('bug cr-11-sit3-pen-02 (R56): of two accounts sent at once for one free calendar one is made; the other is 422 `doctor` and writes nothing', async () => {
    const admin = await portalAs(d1(), 'admin')
    const send = (n: number) =>
      admin.post('/staff/admin/users/new/', {
        ...OPTOMETRIST,
        email: `twice${String(n)}@example.com`,
        doctor: '1',
        form_token: `two-at-once-token-${String(n)}`,
      })
    const answers = await Promise.all([send(1), send(2)])
    expect(answers.map((r) => r.statusCode).sort()).toEqual([200, 422])
    expect(vm(admin.calls, 'admin.newUser').form.errors).toEqual([
      { field: 'doctor', code: 'invalid' },
    ])
    expect(
      await rows(
        admin.db,
        `SELECT d.id AS calendar FROM login l LEFT JOIN doctor d ON d.login_id = l.id
         WHERE l.role = 'doctor'`,
      ),
    ).toEqual([{ calendar: 1 }])
    expect(await rows(admin.db, "SELECT 1 FROM audit WHERE action = 'login_create'")).toHaveLength(
      1,
    )
  })

  it('BA-45: a disabled login cannot sign in and keeps its name; disabling the last admin or oneself is refused', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const res = await admin.post(`/staff/admin/users/${String(assistant.loginId)}/disable/`)
    expect(res.statusCode).toBe(303)
    expect(
      await row(
        admin.db,
        `SELECT status, name_fa FROM login WHERE id = ${String(assistant.loginId)}`,
      ),
    ).toEqual({
      status: 'disabled',
      name_fa: assistant.signIn,
    })
    // Its session ended; signing in again is the neutral 401.
    expect((await assistant.get('/staff/day/')).headers.location).toBe('/sign-in/')
    const signIn = await admin.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: assistant.signIn, pass: 'a sample password 1' }),
    })
    expect(signIn.statusCode).toBe(401)
    // Oneself, and the last active admin (the account `maryam` is an admin too: disable it first).
    expect(
      (await admin.post(`/staff/admin/users/${String(admin.loginId)}/disable/`)).statusCode,
    ).toBe(409)
    const maryam = await row<{ id: number }>(
      admin.db,
      "SELECT id FROM login WHERE sign_in = 'maryam'",
    )
    expect((await admin.post(`/staff/admin/users/${String(maryam?.id)}/disable/`)).statusCode).toBe(
      303,
    )
    const other = await portalAs(d1(), 'admin', admin)
    await admin.db
      .prepare(`UPDATE login SET status = 'disabled' WHERE id = ${String(other.loginId)}`)
      .run()
    expect(
      await row(
        admin.db,
        "SELECT count(*) AS n FROM login WHERE role = 'admin' AND status = 'active'",
      ),
    ).toEqual({ n: 1 })
    expect(
      (await admin.post(`/staff/admin/users/${String(admin.loginId)}/disable/`)).statusCode,
    ).toBe(409)
    // Enable brings it back.
    expect(
      (await admin.post(`/staff/admin/users/${String(assistant.loginId)}/enable/`)).statusCode,
    ).toBe(303)
    expect(
      await row(admin.db, `SELECT status FROM login WHERE id = ${String(assistant.loginId)}`),
    ).toEqual({ status: 'active' })
    expect(
      (await admin.get(`/staff/admin/users/${String(assistant.loginId)}/disable/`)).statusCode,
    ).toBe(303)
  })

  it('BA-45: nobody else can create a staff login (P8: GET goes home, POST 403, nothing made)', async () => {
    for (const role of ['doctor', 'assistant', 'patient'] as const) {
      const s = await portalAs(d1(), role)
      const before = await count(s.db, 'login')
      const home = role === 'patient' ? '/portal/' : '/staff/'
      expect((await s.get('/staff/admin/users/new/')).headers.location).toBe(home)
      expect((await s.post('/staff/admin/users/new/', OPTOMETRIST)).statusCode).toBe(403)
      expect((await s.post(`/staff/admin/users/${String(s.loginId)}/disable/`)).statusCode).toBe(
        403,
      )
      expect(await count(s.db, 'login')).toBe(before)
    }
  })
})

describe('cr-8-sit2-pen-02: disable and enable audit only a change (standards 13g, P14, BA-79)', () => {
  it('R88: a second disable and a second enable write no audit line and no notice; enabling an active login writes none', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const url = (op: string) => `/staff/admin/users/${String(assistant.loginId)}/${op}/`
    const lines = () =>
      rows(
        admin.db,
        `SELECT action FROM audit WHERE target_login = ${String(assistant.loginId)} AND action IN ('login_disable', 'login_enable') ORDER BY id`,
      )
    const notice = async () => {
      await admin.get('/staff/admin/users/')
      return vm(admin.calls, 'admin.users').chrome.notice
    }

    expect((await admin.post(url('enable'))).statusCode).toBe(303)
    expect(await lines()).toEqual([])
    expect(await notice()).toBeNull()

    expect((await admin.post(url('disable'))).statusCode).toBe(303)
    expect(await notice()).toBe('saved')
    expect((await admin.post(url('disable'))).statusCode).toBe(303)
    expect(await notice()).toBeNull()
    expect((await admin.post(url('enable'))).statusCode).toBe(303)
    expect(await notice()).toBe('saved')
    expect((await admin.post(url('enable'))).statusCode).toBe(303)
    expect(await notice()).toBeNull()
    expect(await lines()).toEqual([{ action: 'login_disable' }, { action: 'login_enable' }])
  })
})

// (openapi 1.12.0, change requests admin-filters) Paging a filtered list by POST, every filter
// field refilled, and the users table's created-between filter (R84, R88, P15, P16).
describe('cr-8-T38 follow-up: the admin’s filters page, refill and filter by created date (R84, R88)', () => {
  /** `n` patient logins named Sample Many, created at `at`. */
  const addLogins = (t: { db: D1Database }, n: number, at: number, from = 2_800_000) =>
    t.db.batch(
      Array.from({ length: n }, (_, i) =>
        t.db
          .prepare(
            `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
             VALUES (?1, 'patient', '', 'Sample Many', 'x', ?2)`,
          )
          .bind(String(from + i), at),
      ),
    )

  it('R84/P15: a filtered users table pages by POST `page`; past the last page shows the last; absent or not a page, page 1; the export ignores it', async () => {
    const admin = await portalAs(d1(), 'admin')
    await addLogins(admin, 55, NOW)
    const filtered = { q: 'sample many' }
    await admin.post('/en/staff/admin/users/', { ...filtered, page: '2' })
    expect(vm(admin.calls, 'admin.users')).toMatchObject({ page: 2, pages: 2, total: 55 })
    expect(vm(admin.calls, 'admin.users').rows).toHaveLength(5)
    await admin.post('/en/staff/admin/users/', { ...filtered, page: '999999' })
    expect(vm(admin.calls, 'admin.users')).toMatchObject({ page: 2, pages: 2 })
    expect(vm(admin.calls, 'admin.users').rows).toHaveLength(5)
    for (const page of [undefined, '0', 'two', '1000000']) {
      const res = await admin.post('/en/staff/admin/users/', {
        ...filtered,
        ...(page === undefined ? {} : { page }),
      })
      expect(res.statusCode, String(page)).toBe(200)
      expect(vm(admin.calls, 'admin.users').page, String(page)).toBe(1)
      expect(vm(admin.calls, 'admin.users').rows, String(page)).toHaveLength(50)
    }
    // Nothing matches: one empty page, not a 404.
    await admin.post('/en/staff/admin/users/', { q: 'nobody at all', page: '3' })
    expect(vm(admin.calls, 'admin.users')).toMatchObject({ page: 1, pages: 1, total: 0 })

    const exported = await admin.post('/en/staff/admin/users/export/', { ...filtered, page: '2' })
    expect(exported.statusCode).toBe(200)
    // The heading line and all 55 rows, not page 2's five.
    expect(exported.body.trimEnd().split('\r\n')).toHaveLength(56)
  })

  it('R88/P15: a filtered audit log pages by POST `page`; past the last page shows the last', async () => {
    const admin = await portalAs(d1(), 'admin')
    await admin.db.batch(
      Array.from({ length: 55 }, () =>
        admin.db
          .prepare("INSERT INTO audit (at, actor, action) VALUES (?1, ?2, 'patient_verify')")
          .bind(NOW, admin.loginId),
      ),
    )
    const filtered = { action: 'patient_verify' }
    await admin.post('/staff/admin/audit/', filtered)
    expect(vm(admin.calls, 'admin.audit')).toMatchObject({ page: 1, pages: 2 })
    expect(vm(admin.calls, 'admin.audit').rows).toHaveLength(50)
    await admin.post('/staff/admin/audit/', { ...filtered, page: '2' })
    expect(vm(admin.calls, 'admin.audit')).toMatchObject({ page: 2, pages: 2 })
    expect(vm(admin.calls, 'admin.audit').rows).toHaveLength(5)
    await admin.post('/staff/admin/audit/', { ...filtered, page: '40' })
    expect(vm(admin.calls, 'admin.audit')).toMatchObject({ page: 2, pages: 2 })
    // The GET pages are unchanged: past the last is still 404.
    expect((await admin.get('/staff/admin/audit/page/40/')).statusCode).toBe(404)
  })

  it('R88: AdminAuditVM.filter and AdminUsersVM.filter echo every filter field sent, on 200 and on 422', async () => {
    const admin = await portalAs(d1(), 'admin')
    const dates = {
      from_year: '2026',
      from_month: '12',
      from_day: '1',
      to_year: '2026',
      to_month: '12',
      to_day: '12',
    }
    const auditFilter = {
      login: admin.signIn,
      action: 'open',
      patient_no: '2900001',
      ...dates,
    }
    expect((await admin.post('/en/staff/admin/audit/', auditFilter)).statusCode).toBe(200)
    expect(vm(admin.calls, 'admin.audit').filter).toEqual(auditFilter)
    expect(vm(admin.calls, 'admin.audit').errors).toEqual([])
    const badAudit = { ...auditFilter, to_month: '13' }
    expect((await admin.post('/en/staff/admin/audit/', badAudit)).statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.audit').filter).toEqual(badAudit)
    // (1.13.0, change request admin-filter-errors) The 422 says which field.
    expect(vm(admin.calls, 'admin.audit').errors).toEqual([{ field: 'to', code: 'invalid' }])

    const usersFilter = { role: 'patient', status: 'active', q: 'sample', ...dates }
    expect((await admin.post('/en/staff/admin/users/', usersFilter)).statusCode).toBe(200)
    expect(vm(admin.calls, 'admin.users').filter).toEqual(usersFilter)
    expect(vm(admin.calls, 'admin.users').errors).toEqual([])
    const badUsers = { ...usersFilter, from_day: '32' }
    expect((await admin.post('/en/staff/admin/users/', badUsers)).statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.users').filter).toEqual(badUsers)
    expect(vm(admin.calls, 'admin.users').errors).toEqual([{ field: 'from', code: 'invalid' }])
    // The export's 422 is the users page with the errors too; a GET page has none.
    const tooLong = { q: 'x'.repeat(81) }
    expect((await admin.post('/en/staff/admin/users/export/', tooLong)).statusCode).toBe(422)
    expect(vm(admin.calls, 'admin.users').errors).toEqual([{ field: 'q', code: 'too_long' }])
    await admin.get('/en/staff/admin/users/')
    expect(vm(admin.calls, 'admin.users').errors).toEqual([])
  })

  it('R84/P16: created between two Tehran dates, inclusive, Gregorian on /en and Jalali on fa; a date that is not a date is 422 (from or to, invalid)', async () => {
    const admin = await portalAs(d1(), 'admin')
    // Tehran is UTC+3:30: 00:00 and 23:59 Tehran on 2026-12-12, and the days either side.
    const tehran = (day: number, h: number, m: number) =>
      Date.UTC(2026, 11, day, h, m) / 1000 - 3.5 * 3600
    await addLogins(admin, 1, tehran(11, 23, 59), 2_810_000)
    await addLogins(admin, 1, tehran(12, 0, 0), 2_810_001)
    await addLogins(admin, 1, tehran(12, 23, 59), 2_810_002)
    await addLogins(admin, 1, tehran(13, 0, 0), 2_810_003)
    const signIns = () => vm(admin.calls, 'admin.users').rows.map((r) => r.signIn)

    const day = { year: '2026', month: '12', day: '12' }
    await admin.post('/en/staff/admin/users/', {
      q: 'sample many',
      from_year: day.year,
      from_month: day.month,
      from_day: day.day,
      to_year: day.year,
      to_month: day.month,
      to_day: day.day,
    })
    expect(signIns()).toEqual(['2810001', '2810002'])
    // From only, and to only.
    await admin.post('/en/staff/admin/users/', {
      q: 'sample many',
      from_year: '2026',
      from_month: '12',
      from_day: '13',
    })
    expect(signIns()).toEqual(['2810003'])
    await admin.post('/en/staff/admin/users/', {
      q: 'sample many',
      to_year: '2026',
      to_month: '12',
      to_day: '11',
    })
    expect(signIns()).toEqual(['2810000'])
    // 2026-12-12 is 21 Azar 1405, in Persian digits on the Persian page.
    await admin.post('/staff/admin/users/', {
      q: 'sample many',
      from_year: '۱۴۰۵',
      from_month: '۹',
      from_day: '۲۱',
      to_year: '1405',
      to_month: '9',
      to_day: '21',
    })
    expect(signIns()).toEqual(['2810001', '2810002'])

    for (const [bad, field] of [
      [{ from_year: '2026', from_month: '2', from_day: '30' }, 'from'],
      [{ to_year: '2026', to_month: '', to_day: '1' }, 'to'],
      [{ to_year: 'x', to_month: '1', to_day: '1' }, 'to'],
    ] as const) {
      const res = await admin.post('/en/staff/admin/users/', { q: 'sample many', ...bad })
      expect(res.statusCode, JSON.stringify(bad)).toBe(422)
      // AdminUsersVM carries no errors; the form's own answer names the field.
      const form = usersFilterForm({ q: 'sample many', ...bad }, 'en')
      expect(form.ok ? [] : form.errors).toEqual([{ field, code: 'invalid' }])
    }
  })
})
