// cr-8 build cycle 16: the bugs of sit round 10 and the 1.18.0 contract items, through the fetch
// handler on local D1. Each test names its bug or change request. FIXED_NOW is 2026-12-12 12:00
// Tehran. Test data only: names marked نمونه or Sample, example.com emails, 0912 000 00xx phones.
import type {
  AdminActVM,
  AdminUsersVM,
  PortalRecordVM,
  StaffAdminRequestsVM,
  StaffRecordVM,
  StaffThreadVM,
} from '@clinic/shared/core'
import { PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { figuresOf } from '../src/reports/figures.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

function last(t: TestWorker, name: string): unknown {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

const recordBody = (t: TestWorker) => (last(t, 'staffPortal.record') as StaffRecordVM).body

let numbers = 0
async function record(t: TestWorker): Promise<number> {
  numbers += 1
  return insertPatient(t.db, {
    number: String(2_760_000 + numbers),
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
    mobile: PHONES.mobile,
  })
}

/** `n` open assistant logins that signed in after every other login, so the act list is full. */
async function manyAssistants(t: TestWorker, n: number): Promise<void> {
  await t.db.batch(
    Array.from({ length: n }, (_, i) =>
      t.db
        .prepare(
          `INSERT INTO login (sign_in, email, role, name_fa, name_en, password_hash, created_at,
             last_sign_in_at) VALUES (?1, ?1, 'assistant', '', 'Sample Many', 'x', ?2, ?3)`,
        )
        .bind(`many${String(i)}@example.com`, NOW, NOW + 100 + i),
    ),
  )
}

describe('cr-8-c15-regression-1 (R58, BA-48): "Work as them" acts as any login, beyond the first 50', () => {
  it('GET /{plang}/staff/admin/act/{lid}/ lists only that login with form.values.login; unknown 404; admin and closed logins name the problem; admin only', async () => {
    const admin = await portalAs(d1(), 'admin')
    const patient = await portalAs(d1(), 'patient', admin)
    const other = await portalAs(d1(), 'admin', admin)
    const closed = await portalAs(d1(), 'doctor', admin)
    await admin.db
      .prepare(`UPDATE login SET status = 'disabled' WHERE id = ?1`)
      .bind(closed.loginId)
      .run()
    await manyAssistants(admin, 55)

    await admin.get('/en/staff/admin/act/')
    const list = vm(admin)
    expect(list.users).toHaveLength(50)
    expect(list.users.map((u) => u.id)).not.toContain(patient.loginId)

    for (const prefix of ['', '/en'] as const) {
      const res = await admin.get(`${prefix}/staff/admin/act/${String(patient.loginId)}/`)
      expect(res.statusCode).toBe(200)
      const one = vm(admin)
      expect(one.users.map((u) => u.id)).toEqual([patient.loginId])
      expect(one.form).toMatchObject({
        values: { login: String(patient.loginId) },
        errors: [],
        problem: null,
      })
    }
    expect((await admin.get('/en/staff/admin/act/999999/')).statusCode).toBe(404)
    expect((await admin.get('/en/staff/admin/act/abc/')).statusCode).toBe(404)
    await admin.get(`/en/staff/admin/act/${String(other.loginId)}/`)
    expect(vm(admin).form.problem).toBe('admin')
    await admin.get(`/en/staff/admin/act/${String(closed.loginId)}/`)
    expect(vm(admin).form.problem).toBe('disabled')
    expect(
      (
        await admin.app.inject({
          method: 'PUT',
          url: `/en/staff/admin/act/${String(patient.loginId)}/`,
          headers: admin.headers,
        })
      ).statusCode,
    ).toBe(405)

    // A refused start keeps the login chosen in the list, even past the first 50.
    const short = await admin.post('/en/staff/admin/act/', {
      login: String(patient.loginId),
      reason: 'abc',
    })
    expect(short.statusCode).toBe(422)
    expect(vm(admin).users.map((u) => u.id)).toContain(patient.loginId)
    // The start itself works for that login.
    const started = await admin.post('/en/staff/admin/act/', {
      login: String(patient.loginId),
      reason: 'Sample: checking the portal',
    })
    expect(started.statusCode).toBe(303)

    // Admin only: the P8 redirect for the others.
    const assistant = await portalAs(d1(), 'assistant')
    expect(
      (await assistant.get(`/en/staff/admin/act/${String(assistant.loginId)}/`)).headers.location,
    ).toBe('/en/staff/')
  })

  function vm(t: TestWorker): AdminActVM {
    return last(t, 'admin.act') as AdminActVM
  }
})

describe('cr-8-sit10-mobile-5: "Start" with no user chosen is a field error, never 404', () => {
  it('an empty or non-numeric login is 422 { login, required } with the reason kept; an unknown id is 404', async () => {
    const admin = await portalAs(d1(), 'admin')
    for (const login of ['', 'abc', ' ']) {
      const res = await admin.post('/en/staff/admin/act/', { login, reason: 'Sample reason' })
      expect(res.statusCode, login).toBe(422)
      const form = (last(admin, 'admin.act') as AdminActVM).form
      expect(form.errors).toEqual([{ field: 'login', code: 'required' }])
      expect(form.values.reason).toBe('Sample reason')
    }
    // No login and no reason: both errors.
    await admin.post('/en/staff/admin/act/', { login: '', reason: '' })
    expect((last(admin, 'admin.act') as AdminActVM).form.errors).toEqual([
      { field: 'login', code: 'required' },
      { field: 'reason', code: 'required' },
    ])
    expect(
      (await admin.post('/en/staff/admin/act/', { login: '999999', reason: 'Sample reason' }))
        .statusCode,
    ).toBe(404)
    expect(await rows(admin.db, 'SELECT id FROM session WHERE acting_as IS NOT NULL')).toEqual([])
  })
})

describe('cr-8-sit10-mobile-3 (R54, BA-43): a new password from the users table', () => {
  it('with from=users, the 422 is the users page with form.values.login and the error; the 200 one-time password is unchanged; an assistant never gets the users page', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const url = `/en/staff/logins/${String(assistant.loginId)}/password/`

    const refused = await admin.post(url, { from: 'users' })
    expect(refused.statusCode).toBe(422)
    const users = last(admin, 'admin.users') as AdminUsersVM
    expect(users.form).toEqual({
      token: '',
      values: { login: String(assistant.loginId) },
      errors: [{ field: 'checked', code: 'required' }],
      problem: null,
    })
    expect(users.rows.map((r) => r.id)).toContain(assistant.loginId)

    const issued = await admin.post(url, { from: 'users', checked: 'yes' })
    expect(issued.statusCode).toBe(200)
    expect(last(admin, 'staffPortal.oneTimePassword')).toMatchObject({
      kind: 'reset',
      signIn: assistant.signIn,
      back: '/en/staff/admin/users/',
    })

    // An assistant sending from=users for a patient login: not the admin's page.
    const patient = await portalAs(d1(), 'patient', admin)
    const before = admin.calls.length
    const res = await assistant.post(`/en/staff/logins/${String(patient.loginId)}/password/`, {
      from: 'users',
    })
    expect(res.statusCode).not.toBe(422)
    expect(assistant.calls.slice(before).some((c) => c.name === 'admin.users')).toBe(false)
  })
})

describe('cr-8-sit10-accessibility-1, -mobile-4, -regression-1: users ops answer the users page', () => {
  it('disable and enable are 303 to /{plang}/staff/admin/users/ with notice `saved`; closing one’s own login is 409 on the users page with form.problem `self`', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    for (const [prefix, op] of [
      ['/en', 'disable'],
      ['', 'enable'],
    ] as const) {
      const res = await admin.post(
        `${prefix}/staff/admin/users/${String(assistant.loginId)}/${op}/`,
      )
      expect(res.statusCode).toBe(303)
      expect(res.headers.location).toBe(`${prefix}/staff/admin/users/`)
      await admin.get(res.headers.location ?? '')
      expect((last(admin, 'admin.users') as AdminUsersVM).chrome.notice).toBe('saved')
    }
    // GET of the op path: the users page too.
    expect(
      (await admin.get(`/en/staff/admin/users/${String(assistant.loginId)}/disable/`)).headers
        .location,
    ).toBe('/en/staff/admin/users/')

    const self = await admin.post(`/en/staff/admin/users/${String(admin.loginId)}/disable/`)
    expect(self.statusCode).toBe(409)
    const page = last(admin, 'admin.users') as AdminUsersVM
    expect(page.form).toEqual({ token: '', values: {}, errors: [], problem: 'self' })
    expect(
      await row(admin.db, `SELECT status FROM login WHERE id = ${String(admin.loginId)}`),
    ).toEqual({ status: 'active' })
  })
})

describe('cr-8-sit10-pen-01 (R64, BA-56, R97): delete removes the pathway and follow-ups; the figures leave deleted records out', () => {
  it('a record with a pathway, post-op follow-ups and a next step: delete removes them all and resets the stage; the figures count nothing of it', async () => {
    const admin = await portalAs(d1(), 'admin')
    const doctor = await portalAs(d1(), 'doctor', admin)
    const p = await record(admin)
    const path = `/en/staff/patients/${String(p)}/path/`
    expect(
      (
        await doctor.post(path, {
          stage: 'surgery_booked',
          year: '2027',
          month: '01',
          day: '20',
          place: 'other',
          procedure: 'Sample secret procedure',
        })
      ).statusCode,
    ).toBe(303)
    expect(
      (await doctor.post(path, { stage: 'operated', year: '2026', month: '12', day: '01' }))
        .statusCode,
    ).toBe(303)
    expect(
      (
        await doctor.post(`${path}next-step/`, {
          op: 'set',
          year: '2026',
          month: '12',
          day: '20',
          note: 'Sample secret next step',
        })
      ).statusCode,
    ).toBe(303)
    const period = { from: '2026-11-01', to: '2027-03-01', doctor: null }
    const before = await figuresOf(admin.db, period)
    expect(before.reachedBooked).toBe(1)
    expect(before.followUpsDue).toBeGreaterThan(0)

    const res = await admin.post(`/en/staff/admin/patients/${String(p)}/delete/`, {
      sure: 'yes',
      reason: 'Sample made by mistake',
    })
    expect(res.statusCode).toBe(303)
    const id = String(p)
    expect(await rows(admin.db, `SELECT id FROM pathway_event WHERE patient_id = ${id}`)).toEqual(
      [],
    )
    expect(await rows(admin.db, `SELECT id FROM follow_up WHERE patient_id = ${id}`)).toEqual([])
    expect(
      await row(
        admin.db,
        `SELECT pathway_stage, deleted_at IS NOT NULL AS d FROM patient WHERE id = ${id}`,
      ),
    ).toEqual({ pathway_stage: 'none', d: 1 })
    const after = await figuresOf(admin.db, period)
    expect([after.reachedBooked, after.followUpsDue]).toEqual([0, 0])
  })

  it('a refused delete (409 not_empty) removes nothing; rows of a record deleted earlier are not counted by the figures', async () => {
    const admin = await portalAs(d1(), 'admin')
    const doctor = await portalAs(d1(), 'doctor', admin)
    const p = await record(admin)
    const path = `/en/staff/patients/${String(p)}/path/`
    await doctor.post(path, { stage: 'operated', year: '2026', month: '12', day: '01' })
    await admin.db
      .prepare(
        `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
         VALUES (?1, 'general', 'visit', 'Sample note', ?2, ?3)`,
      )
      .bind(p, doctor.loginId, NOW)
      .run()
    const count = async () =>
      row(
        admin.db,
        `SELECT (SELECT count(*) FROM pathway_event WHERE patient_id = ${String(p)}) AS events,
           (SELECT count(*) FROM follow_up WHERE patient_id = ${String(p)}) AS follow_ups`,
      )
    const kept = await count()
    expect(
      (
        await admin.post(`/en/staff/admin/patients/${String(p)}/delete/`, {
          sure: 'yes',
          reason: 'Sample',
        })
      ).statusCode,
    ).toBe(409)
    expect(await count()).toEqual(kept)

    // Rows left by a delete before this fix: the figures leave them out.
    const q = await record(admin)
    await admin.db
      .prepare(
        `INSERT INTO pathway_event (patient_id, stage, surgery_date, place_key, at, author)
         VALUES (?1, 'surgery_booked', '2027-01-20', 'other', ?2, ?3)`,
      )
      .bind(q, NOW, doctor.loginId)
      .run()
    await admin.db
      .prepare(
        `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by)
         VALUES (?1, 'requested', '2026-12-20', ?2, ?3)`,
      )
      .bind(q, NOW, doctor.loginId)
      .run()
    const period = { from: '2026-11-01', to: '2027-03-01', doctor: null }
    const live = await figuresOf(admin.db, period)
    await admin.db.prepare('UPDATE patient SET deleted_at = ?2 WHERE id = ?1').bind(q, NOW).run()
    const gone = await figuresOf(admin.db, period)
    expect(gone.reachedBooked).toBe(live.reachedBooked - 1)
    expect(gone.followUpsDue).toBe(live.followUpsDue - 1)
  })
})

async function office() {
  const admin = await portalAs(d1(), 'admin')
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor = await portalAs(d1(), 'doctor', admin)
  const p = await record(admin)
  return { admin, assistant, doctor, p }
}

describe('cr-8-sit10-functional-2 (R75, DS-74): a withdrawn message keeps its text for staff', () => {
  it('a withdrawn staff message shows its text, withdrawn, in the thread and the record’s messages section; a withdrawn talk message keeps its text for staff and not on the patient’s page', async () => {
    const { assistant, doctor, p, admin } = await office()
    await doctor.post('/en/staff/messages/', {
      to: String(assistant.loginId),
      patient: String(p),
      text: 'Sample: please call back',
    })
    const mid = (await row<{ id: number }>(admin.db, 'SELECT id FROM staff_message'))?.id ?? 0
    expect((await doctor.post(`/en/staff/messages/${String(mid)}/withdraw/`, {})).statusCode).toBe(
      303,
    )
    await assistant.get(`/en/staff/messages/${String(mid)}/`)
    expect((last(assistant, 'staffPortal.thread') as StaffThreadVM).messages[0]).toMatchObject({
      text: 'Sample: please call back',
      withdrawn: true,
      can: { edit: false, withdraw: false },
    })
    await assistant.get(`/en/staff/patients/${String(p)}/messages/`)
    const section = recordBody(assistant)
    expect(section.section === 'messages' ? section.messages[0] : null).toMatchObject({
      text: 'Sample: please call back',
      withdrawn: true,
    })

    const patient = await portalAs(d1(), 'patient', admin)
    await link(admin.db, patient.loginId, p)
    await doctor.post(`/en/staff/patients/${String(p)}/talk/`, { text: 'Sample talk line' })
    const tm = (await row<{ id: number }>(admin.db, 'SELECT id FROM patient_message'))?.id ?? 0
    await doctor.post(`/en/staff/talk/${String(tm)}/withdraw/`, {})
    await assistant.get(`/en/staff/patients/${String(p)}/talk/`)
    const talk = recordBody(assistant)
    expect(talk.section === 'talk' ? talk.messages[0] : null).toMatchObject({
      text: 'Sample talk line',
      withdrawn: true,
    })
    await patient.get('/portal/record/')
    expect((last(patient, 'portal.record') as PortalRecordVM).messages[0]).toMatchObject({
      text: '',
      withdrawn: true,
    })
  })
})

describe('cr-8-sit10-functional-3 (WCAG 3.3.1): a refused staff message edit is 422 with the form', () => {
  it('blank or over 4 000: the thread (no record) or the record’s messages section, with values { edit, text } and the error on text; nothing written; a withdrawn one stays 403', async () => {
    const { assistant, doctor, p, admin } = await office()
    await doctor.post('/en/staff/messages/', { to: String(assistant.loginId), text: 'Sample one' })
    await doctor.post('/en/staff/messages/', {
      to: String(assistant.loginId),
      patient: String(p),
      text: 'Sample two',
    })
    const ids = await rows<{ id: number; patient_id: number | null }>(
      admin.db,
      'SELECT id, patient_id FROM staff_message ORDER BY id',
    )
    const [plain, onRecord] = ids.map((r) => r.id)
    const long = 'a'.repeat(4001)

    for (const text of ['   ', long]) {
      const res = await doctor.post(`/en/staff/messages/${String(plain)}/edit/`, { text })
      expect(res.statusCode).toBe(422)
      const thread = last(doctor, 'staffPortal.thread') as StaffThreadVM
      expect(thread.form.values).toEqual({ edit: String(plain), text: text.trim() })
      expect(thread.form.errors.map((e) => e.field)).toEqual(['text'])
      expect(thread.messages[0]?.id).toBe(plain)

      const res2 = await doctor.post(`/en/staff/messages/${String(onRecord)}/edit/`, { text })
      expect(res2.statusCode).toBe(422)
      const section = recordBody(doctor)
      expect(section.section).toBe('messages')
      expect(section.form.values).toEqual({ edit: String(onRecord), text: text.trim() })
      expect(section.form.errors.map((e) => e.field)).toEqual(['text'])
    }
    expect(await rows(admin.db, 'SELECT text, edited_at FROM staff_message ORDER BY id')).toEqual([
      { text: 'Sample one', edited_at: null },
      { text: 'Sample two', edited_at: null },
    ])
    expect(await rows(admin.db, "SELECT id FROM audit WHERE action = 'message_edit'")).toEqual([])
    // Another sender: still 403 before any field rule.
    expect(
      (await assistant.post(`/en/staff/messages/${String(plain)}/edit/`, { text: ' ' })).statusCode,
    ).toBe(403)
    await doctor.post(`/en/staff/messages/${String(plain)}/withdraw/`, {})
    expect(
      (await doctor.post(`/en/staff/messages/${String(plain)}/edit/`, { text: ' ' })).statusCode,
    ).toBe(403)
  })
})

describe('cr-8-sit10-accessibility-3 and -mobile-1: the pathway forms', () => {
  it('-accessibility-3: a date with an empty box is `required` on each empty box; `invalid` only for a box out of range or a whole date that does not exist (next step and stage form)', async () => {
    const { doctor, p } = await office()
    const next = `/en/staff/patients/${String(p)}/path/next-step/`
    const errorsOf = () => {
      const body = recordBody(doctor)
      return body.section === 'path' ? body.form.errors : []
    }
    const cases: [Record<string, string>, { field: string; code: string }[]][] = [
      [
        { day: '3' },
        [
          { field: 'year', code: 'required' },
          { field: 'month', code: 'required' },
        ],
      ],
      [{ day: '3', month: '4' }, [{ field: 'year', code: 'required' }]],
      [{ year: '2027', month: '4' }, [{ field: 'day', code: 'required' }]],
      [
        { day: '45' },
        [
          { field: 'year', code: 'required' },
          { field: 'month', code: 'required' },
          { field: 'day', code: 'invalid' },
        ],
      ],
      [{ year: '2027', month: '2', day: '30' }, [{ field: 'day', code: 'invalid' }]],
    ]
    for (const [date, expected] of cases) {
      const res = await doctor.post(next, { op: 'set', note: 'Sample', ...date })
      expect(res.statusCode, JSON.stringify(date)).toBe(422)
      expect(errorsOf(), JSON.stringify(date)).toEqual(expected)
    }
    const stage = await doctor.post(`/en/staff/patients/${String(p)}/path/`, {
      stage: 'operated',
      day: '3',
    })
    expect(stage.statusCode).toBe(422)
    expect(errorsOf()).toEqual([
      { field: 'year', code: 'required' },
      { field: 'month', code: 'required' },
    ])
  })

  it('-mobile-1: `operated` stores the place and operation sent, and the history shows them; without them it is saved as before; an unknown place is 422', async () => {
    const { doctor, p } = await office()
    const path = `/en/staff/patients/${String(p)}/path/`
    const date = { year: '2026', month: '12', day: '01' }
    expect(
      (
        await doctor.post(path, {
          stage: 'operated',
          ...date,
          place: 'other',
          procedure: 'Sample ptosis repair',
        })
      ).statusCode,
    ).toBe(303)
    await doctor.get(path)
    const body = recordBody(doctor)
    expect(body.section === 'path' ? body.events.at(-1) : null).toMatchObject({
      stage: 'operated',
      surgeryDate: '2026-12-01',
      place: 'other',
      procedure: 'Sample ptosis repair',
    })
    expect((await doctor.post(path, { stage: 'operated', ...date })).statusCode).toBe(303)
    expect(
      await row(
        doctor.db,
        `SELECT place_key, procedure FROM pathway_event WHERE patient_id = ${String(p)} ORDER BY id DESC LIMIT 1`,
      ),
    ).toEqual({ place_key: null, procedure: '' })
    expect(
      (await doctor.post(path, { stage: 'operated', ...date, place: 'nowhere' })).statusCode,
    ).toBe(422)
    // Another stage still drops them (R93 asks for them with surgery_booked and operated only).
    await doctor.post(path, { stage: 'consultation', place: 'other', procedure: 'Sample' })
    expect(
      await row(
        doctor.db,
        `SELECT place_key, procedure FROM pathway_event WHERE patient_id = ${String(p)} ORDER BY id DESC LIMIT 1`,
      ),
    ).toEqual({ place_key: null, procedure: '' })
  })
})

describe('change request admin-action-op (contract 1.18.0)', () => {
  it('the 422 of POST /staff/admin/patients/{pid}/{op}/ carries form.values.op from the path', async () => {
    const admin = await portalAs(d1(), 'admin')
    const p = await record(admin)
    for (const op of ['archive', 'delete'] as const) {
      const res = await admin.post(`/en/staff/admin/patients/${String(p)}/${op}/`, {})
      expect(res.statusCode).toBe(422)
      const body = recordBody(admin)
      expect(body.section === 'details' ? body.form.values.op : null).toBe(op)
    }
  })
})

describe('cr-8-T43 (R81, contract 1.18.0): a refused raise answers the requests page with the form', () => {
  it('422 holds kind, patient, other_patient and reason as sent, with the errors', async () => {
    const { assistant, p } = await office()
    const res = await assistant.post('/en/staff/admin-requests/', {
      kind: 'merge',
      patient: String(p),
      other_patient: '',
      reason: 'Sample: same person twice',
    })
    expect(res.statusCode).toBe(422)
    const page = last(assistant, 'staffPortal.adminRequests') as StaffAdminRequestsVM
    expect(page.form.values).toMatchObject({
      kind: 'merge',
      patient: String(p),
      reason: 'Sample: same person twice',
    })
    expect(page.form.errors).toEqual([{ field: 'other_patient', code: 'required' }])

    // No kind chosen: what was typed is still there.
    await assistant.post('/en/staff/admin-requests/', {
      kind: '',
      patient: String(p),
      other_patient: '2000099',
      reason: 'Sample',
    })
    const again = last(assistant, 'staffPortal.adminRequests') as StaffAdminRequestsVM
    expect(again.form.values).toMatchObject({
      patient: String(p),
      other_patient: '2000099',
      reason: 'Sample',
    })
    expect(again.form.errors.map((e) => e.field)).toContain('kind')
  })
})

describe('bug cr-8-c16-regression-1 (WCAG 3.3.1): the users-page 422 lists the named row', () => {
  it('cr-8-c16-regression-1: a new password without the tick for a login not on page 1 lists that row first, with the error', async () => {
    const admin = await portalAs(d1(), 'admin')
    // 55 staff logins first, so a new one is past the first 50 rows (staff by id, then patients).
    await admin.db
      .prepare(
        `WITH RECURSIVE q(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM q WHERE i < 54)
         INSERT INTO login (sign_in, email, password_hash, created_at, role, name_fa, name_en)
         SELECT 'assistant-c16-' || i || '@example.com', 'assistant-c16-' || i || '@example.com',
           'x', 0, 'assistant', '', '' FROM q`,
      )
      .run()
    const late = await portalAs(d1(), 'assistant', admin)
    const res = await admin.post(`/en/staff/logins/${String(late.loginId)}/password/`, {
      from: 'users',
    })
    expect(res.statusCode).toBe(422)
    const users = last(admin, 'admin.users') as AdminUsersVM
    expect(users.form?.values.login).toBe(String(late.loginId))
    expect(users.form?.errors).toEqual([{ field: 'checked', code: 'required' }])
    expect(users.rows[0]?.id).toBe(late.loginId)
    expect(users.rows[0]?.role).toBe('assistant')
    expect(users.rows).toHaveLength(51)
    expect(users.page).toBe(1)
  })
})
