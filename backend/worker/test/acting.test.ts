// cr-8-T16: the admin acting as another user, through the fetch handler on local D1 (R58, BA-48,
// BA-49; openapi.yaml /{plang}/staff/admin/act/, /{plang}/session/act/stop/, P8, P13, P14;
// architecture section 7 "Impersonation", D41). Test data only: names marked نمونه or Sample,
// example.com emails.
import type { PortalChromeVM } from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1, type Rendered } from './helpers/worker.js'

const d1 = useLocalD1()
const REASON = 'Checking what the desk sees'
const START = Date.parse(FIXED_NOW)

/** The chrome of the last render of any kind (the cr-7 staff pages carry the portal chrome). */
function lastChrome(calls: Rendered[]): PortalChromeVM {
  const found = calls.at(-1)
  if (found === undefined) throw new Error('nothing rendered')
  return (found.vm as { chrome: PortalChromeVM }).chrome
}

/** An admin signed in, and a login of `role` on the same database (signed in too). */
async function adminAnd(role: 'assistant' | 'doctor' | 'patient') {
  const admin = await portalAs(d1(), 'admin')
  const other = await portalAs(d1(), role, admin)
  const act = (login: number, reason = REASON) =>
    admin.post('/staff/admin/act/', { login: String(login), reason })
  return { admin, other, act }
}

describe('cr-8-T16: acting starts with a reason and shows on every page (R58, BA-48)', () => {
  it('R58/BA-48: no act without a reason (422); acting as an assistant the chrome carries `acting` on every page after a reload; a check-in shows [admin] as [assistant] in the record’s audit lines', async () => {
    const { admin, other, act } = await adminAnd('assistant')
    expect((await admin.get('/staff/admin/act/')).statusCode).toBe(200)
    const list = vm(admin.calls, 'admin.act')
    expect(list.users.map((u) => u.id)).toContain(other.loginId)
    expect(list.users.some((u) => u.role === 'admin')).toBe(false)

    for (const [reason, code] of [
      ['', 'required'],
      ['abc', 'too_short'],
    ] as const) {
      const res = await act(other.loginId, reason)
      expect(res.statusCode).toBe(422)
      expect(vm(admin.calls, 'admin.act').form.errors).toEqual([{ field: 'reason', code }])
    }
    expect(
      await rows(admin.db, 'SELECT acting_as FROM session WHERE acting_as IS NOT NULL'),
    ).toEqual([])

    const started = await act(other.loginId)
    expect(started.statusCode).toBe(303)
    expect(started.headers.location).toBe('/staff/')
    expect(
      await rows(
        admin.db,
        "SELECT actor, acting_admin, target_login, fields FROM audit WHERE action = 'act_start'",
      ),
    ).toEqual([
      { actor: admin.loginId, acting_admin: null, target_login: other.loginId, fields: 'reason' },
    ])

    // Every page, and again after a reload: the banner names both, the page is the assistant's.
    for (const url of ['/staff/day/', '/en/staff/patients/new/', '/staff/day/']) {
      expect((await admin.get(url)).statusCode, url).toBe(200)
      const chrome = lastChrome(admin.calls)
      expect(chrome.acting, url).toMatchObject({ role: 'assistant', minutesLeft: 30 })
      expect(chrome.me.role).toBe('assistant')
      expect(chrome.me.signIn).toBe(other.signIn)
    }

    // A check-in made while acting: the record's audit line names the assistant and the admin.
    const p = await insertPatient(admin.db, {
      number: '2500001',
      first: 'Sample',
      last: 'Acting',
      key: 'sampleacting',
    })
    const id = await insertBooking(admin.db, bookingRow(tehran('2026-12-14T16:00')))
    await admin.db.prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2').bind(p, id).run()
    expect((await admin.post(`/staff/bookings/${String(id)}/check-in/`)).statusCode).toBe(303)
    expect(
      await rows(
        admin.db,
        "SELECT actor, acting_admin, patient_id FROM audit WHERE action = 'visit_check_in'",
      ),
    ).toEqual([{ actor: other.loginId, acting_admin: admin.loginId, patient_id: p }])
    // The assistant's own session shows no banner.
    expect((await other.get('/staff/day/')).statusCode).toBe(200)
    expect(lastChrome(other.calls).acting).toBeNull()
  })
})

describe('cr-8-T16: what acting may not do, and how it ends (BA-48, P13)', () => {
  it('BA-48: while acting, /password/, another act and /staff/admin/ are refused (403); acting as an admin or a disabled login is 409; an unknown login 404', async () => {
    const { admin, other, act } = await adminAnd('assistant')
    const second = await portalAs(d1(), 'admin', admin)
    const disabled = await portalAs(d1(), 'doctor', admin)
    await admin.db
      .prepare("UPDATE login SET status = 'disabled' WHERE id = ?1")
      .bind(disabled.loginId)
      .run()

    expect((await act(second.loginId)).statusCode).toBe(409)
    expect(vm(admin.calls, 'admin.act').form.problem).toBe('admin')
    expect((await act(admin.loginId)).statusCode).toBe(409)
    expect((await act(disabled.loginId)).statusCode).toBe(409)
    expect(vm(admin.calls, 'admin.act').form.problem).toBe('disabled')
    expect((await act(999_999)).statusCode).toBe(404)

    expect((await act(other.loginId)).statusCode).toBe(303)
    const before = await rows(admin.db, 'SELECT * FROM audit ORDER BY id')
    const pass = await admin.post('/password/', {
      current: 'x',
      new: 'a long enough new password',
      again: 'a long enough new password',
    })
    expect(pass.statusCode).toBe(403)
    // cr-8-sit3-regression-2 (1.11.0 P13): the page is refused too, in both languages.
    expect((await admin.get('/password/')).statusCode).toBe(403)
    expect((await admin.get('/en/password/')).statusCode).toBe(403)
    expect((await admin.get('/staff/admin/')).statusCode).toBe(403)
    expect((await admin.get('/en/staff/admin/act/')).statusCode).toBe(403)
    expect((await act(disabled.loginId)).statusCode).toBe(403)
    expect((await admin.post('/staff/admin/users/new/', {})).statusCode).toBe(403)
    expect(await rows(admin.db, 'SELECT * FROM audit ORDER BY id')).toEqual(before)
    expect(
      await row(
        admin.db,
        `SELECT acting_as FROM session WHERE account_id = ${String(admin.loginId)}`,
      ),
    ).toEqual({
      acting_as: other.loginId,
    })
  })

  it('cr-8-sit4-accessibility-1 (DS-59, R58; 1.13.0 ErrorVM.chrome): while acting, a 403 or 404 on staff and password paths keeps the chrome with the acting banner; a public 404 has none; the doctor’s own session has no banner', async () => {
    const { admin, other, act } = await adminAnd('doctor')
    expect((await act(other.loginId)).statusCode).toBe(303)
    const errorVm = () => {
      const found = admin.calls.at(-1)
      expect(found?.name).toBe('error')
      return found?.vm as { status: number; chrome?: PortalChromeVM }
    }
    for (const [url, status, lang] of [
      ['/password/', 403, 'fa'],
      ['/en/password/', 403, 'en'],
      ['/staff/admin/', 403, 'fa'],
      ['/en/staff/messages/999999/', 404, 'en'],
      ['/staff/patients/999999/', 404, 'fa'],
    ] as const) {
      expect((await admin.get(url)).statusCode, url).toBe(status)
      const page = errorVm()
      expect(page.status, url).toBe(status)
      expect(page.chrome?.lang, url).toBe(lang)
      expect(page.chrome?.acting, url).toMatchObject({ role: 'doctor', minutesLeft: 30 })
      expect(page.chrome?.me.signIn, url).toBe(other.signIn)
    }
    // A refused POST keeps it too.
    expect((await admin.post('/password/', {})).statusCode).toBe(403)
    expect(errorVm().chrome?.acting).not.toBeNull()
    // Not a portal path: the public error page, with no chrome.
    expect((await admin.get('/en/no-such-page/')).statusCode).toBe(404)
    expect(errorVm()).toEqual({ status: 404 })
    // The doctor's own session (not acting): chrome with no banner.
    expect((await other.get('/staff/messages/999999/')).statusCode).toBe(404)
    const own = other.calls.at(-1)?.vm as { chrome?: PortalChromeVM }
    expect(own.chrome?.acting).toBeNull()
  })

  it('BA-48: acting ends at 30 minutes (FAKE_NOW): the next page is the admin’s home with notice act_ended, audited', async () => {
    const { admin, other, act } = await adminAnd('assistant')
    expect((await act(other.loginId)).statusCode).toBe(303)
    admin.setNow(START + 29 * 60_000)
    expect((await admin.get('/staff/day/')).statusCode).toBe(200)
    expect(lastChrome(admin.calls).acting?.minutesLeft).toBe(1)

    admin.setNow(START + 30 * 60_000)
    const ended = await admin.get('/staff/day/')
    expect(ended.statusCode).toBe(303)
    expect(ended.headers.location).toBe('/staff/admin/')
    expect((await admin.get('/staff/admin/')).statusCode).toBe(200)
    const chrome = lastChrome(admin.calls)
    expect(chrome.notice).toBe('act_ended')
    expect(chrome.acting).toBeNull()
    expect(chrome.me.role).toBe('admin')
    expect(
      await rows(
        admin.db,
        "SELECT actor, acting_admin, target_login FROM audit WHERE action = 'act_end'",
      ),
    ).toEqual([{ actor: admin.loginId, acting_admin: null, target_login: other.loginId }])
  })

  it('P13: stop ends the act (audited) and goes to the admin’s home; without an act it changes nothing; sign-out while acting ends it too', async () => {
    const { admin, other, act } = await adminAnd('doctor')
    expect((await admin.post('/session/act/stop/')).headers.location).toBe('/staff/')
    expect(await rows(admin.db, "SELECT id FROM audit WHERE action = 'act_end'")).toEqual([])

    await act(other.loginId)
    const stop = await admin.post('/en/session/act/stop/')
    expect(stop.statusCode).toBe(303)
    expect(stop.headers.location).toBe('/en/staff/admin/')
    expect((await admin.get('/en/staff/admin/')).statusCode).toBe(200)
    expect(lastChrome(admin.calls).acting).toBeNull()

    await act(other.loginId)
    expect((await admin.post('/sign-out/')).statusCode).toBe(303)
    expect(
      await rows(
        admin.db,
        "SELECT action, actor, acting_admin, target_login FROM audit WHERE action IN ('act_end', 'sign_out') ORDER BY id",
      ),
    ).toEqual([
      { action: 'act_end', actor: admin.loginId, acting_admin: null, target_login: other.loginId },
      { action: 'act_end', actor: admin.loginId, acting_admin: null, target_login: other.loginId },
      { action: 'sign_out', actor: admin.loginId, acting_admin: null, target_login: admin.loginId },
    ])
  })
})

describe('cr-8-T16: acting as a patient (BA-49)', () => {
  it('BA-49: acting as a patient, what is written stores acting_admin and the audit line both; the staff area is closed; the patient’s own session shows no banner', async () => {
    const { admin, other, act } = await adminAnd('patient')
    const self = await insertPatient(admin.db, {
      number: '2600011',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
    })
    await link(admin.db, other.loginId, self)
    const started = await act(other.loginId)
    expect(started.headers.location).toBe('/portal/')

    expect((await admin.get('/portal/')).statusCode).toBe(200)
    const home = vm(admin.calls, 'portal.home')
    expect(home.chrome.acting).toMatchObject({ role: 'patient' })
    expect(home.people.map((p) => p.id)).toEqual([self])
    // The staff area is the patient's other area: a GET goes to /portal/.
    expect((await admin.get('/staff/day/')).headers.location).toBe('/portal/')

    // A person added while acting (the reply of BA-49 is cr-8-T26's path; this is the patient
    // write that exists now): the rows carry the admin, the audit line both.
    const added = await admin.post('/en/portal/people/new/', {
      first: 'علی',
      last: 'نمونه',
      rel: 'mother',
      birth_year: '2018',
      birth_month: '9',
      birth_day: '10',
      form_token: 'acting-add-person-01',
    })
    expect(added.statusCode).toBe(303)
    expect(
      await row(
        admin.db,
        "SELECT p.acting_admin AS record, lp.acting_admin AS link FROM patient p JOIN login_patient lp ON lp.patient_id = p.id WHERE p.first_name = 'علی'",
      ),
    ).toEqual({ record: admin.loginId, link: admin.loginId })
    const lines = await rows<{ actor: number; acting_admin: number }>(
      admin.db,
      `SELECT actor, acting_admin FROM audit WHERE acting_admin IS NOT NULL`,
    )
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.every((l) => l.actor === other.loginId && l.acting_admin === admin.loginId)).toBe(
      true,
    )

    // The patient's own session: no banner.
    expect((await other.get('/portal/')).statusCode).toBe(200)
    expect(vm(other.calls, 'portal.home').chrome.acting).toBeNull()
  })
})
