// cr-8-T11: links between logins and records, staff-issued one-time passwords, a person added by a
// patient login, the switch (R54, R65, R66, R86; BA-43, BA-47, BA-57, BA-58; openapi.yaml P9, P12,
// P14). Through the fetch handler on local D1; test data only.
import { testConfig } from '@clinic/shared/fixtures'
import type { D1Database } from '../src/bindings.js'
import { describe, expect, it } from 'vitest'
import { count, row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { FORM, SAME } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'
import { encode } from './helpers/forms.js'

const d1 = useLocalD1()

const SON = {
  first: 'علی',
  last: 'نمونه‌زاده',
  rel: 'mother',
  birth_year: '2018',
  birth_month: '9',
  birth_day: '10',
}

describe('cr-8-T11: a patient login adds a person (R65, BA-57)', () => {
  it('bug cr-8-sit5-pen-01: past the per-client limit, adding a person answers 429 failed and adds no one', async () => {
    const mother = await portalAs(d1(), 'patient')
    const limit = testConfig().booking.per_client_hour
    for (let i = 0; i < limit; i += 1) {
      expect((await mother.post('/en/portal/people/new/', {})).statusCode).toBe(422)
    }
    const res = await mother.post('/en/portal/people/new/', {
      ...SON,
      form_token: 'add-son-limit-token-1',
    })
    expect(res.statusCode).toBe(429)
    expect(vm(mother.calls, 'portal.addPerson').form.problem).toBe('failed')
    expect(await count(mother.db, 'patient')).toBe(0)
  })

  it('BA-57: a mother’s login adds her son: a new, unverified, numbered record in her switcher, opened', async () => {
    const mother = await portalAs(d1(), 'patient')
    const self = await insertPatient(mother.db, {
      number: '2100001',
      first: 'مریم',
      last: 'نمونه‌زاده',
      key: 'مریمنمونهزاده',
    })
    await link(mother.db, mother.loginId, self)
    const res = await mother.post('/en/portal/people/new/', {
      ...SON,
      form_token: 'add-son-token-0001',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/en/portal/')
    const son = await row<{ id: number; verified: number; number: string }>(
      mother.db,
      `SELECT p.id, p.verified, n.number FROM patient p JOIN issued_number n ON n.patient_id = p.id
       WHERE p.first_name = 'علی'`,
    )
    expect(son?.verified).toBe(0)
    expect(son?.number).toMatch(/^[1-9]\d{6}$/)
    await mother.get('/en/portal/')
    const home = vm(mother.calls, 'portal.home')
    expect(home.people.map((p) => [p.id, p.relationship])).toEqual([
      [self, 'self'],
      [son?.id, 'mother'],
    ])
    expect(home.open?.id).toBe(son?.id)
    expect(home.chrome.notice).toBe('person_added')
    // The same form sent twice adds one person.
    expect(
      (await mother.post('/en/portal/people/new/', { ...SON, form_token: 'add-son-token-0001' }))
        .statusCode,
    ).toBe(409)
    expect(await count(mother.db, 'patient')).toBe(2)
  })

  it('BA-57: a second self link is refused `self_exists`', async () => {
    const s = await portalAs(d1(), 'patient')
    const self = await insertPatient(s.db, {
      number: '2100002',
      first: 'Sample',
      last: 'Self',
      key: 'sampleself',
    })
    await link(s.db, s.loginId, self)
    const res = await s.post('/en/portal/people/new/', { ...SON, rel: 'self' })
    expect(res.statusCode).toBe(409)
    expect(vm(s.calls, 'portal.addPerson').form.problem).toBe('self_exists')
    expect(await count(s.db, 'patient')).toBe(1)
  })

  it('R86, P9: the switch opens only a linked record; another is 404 and nothing changes', async () => {
    const s = await portalAs(d1(), 'patient')
    const mine = await insertPatient(s.db, {
      number: '2100003',
      first: 'Sample',
      last: 'Mine',
      key: 'samplemine',
    })
    const ward = await insertPatient(s.db, {
      number: '2100004',
      first: 'Sample',
      last: 'Ward',
      key: 'sampleward',
    })
    const stranger = await insertPatient(s.db, {
      number: '2100005',
      first: 'Sample',
      last: 'Other',
      key: 'sampleother',
    })
    await link(s.db, s.loginId, mine)
    await link(s.db, s.loginId, ward, 'guardian')
    const res = await s.post('/portal/switch/', { patient: String(ward), back: 'home' })
    expect(res.headers.location).toBe('/portal/')
    await s.get('/portal/')
    expect(vm(s.calls, 'portal.home').open?.id).toBe(ward)
    expect((await s.post('/portal/switch/', { patient: String(stranger) })).statusCode).toBe(404)
    await s.get('/portal/')
    expect(vm(s.calls, 'portal.home').open?.id).toBe(ward)
    expect((await s.get('/portal/switch/')).headers.location).toBe('/portal/')
  })
})

describe('cr-8-T11: staff-issued one-time passwords (R54, BA-43)', () => {
  async function patientLogin() {
    const assistant = await portalAs(d1(), 'assistant')
    const patient = await portalAs(d1(), 'patient', assistant)
    const record = await insertPatient(assistant.db, {
      number: '2200001',
      first: 'Sample',
      last: 'Reset',
      key: 'samplereset',
    })
    await link(assistant.db, patient.loginId, record)
    return { assistant, patient, record }
  }

  it('BA-43: an assistant issues one to a patient login only with checked=yes; every session ends; the audit line names the issuer', async () => {
    const { assistant, patient, record } = await patientLogin()
    const url = `/staff/logins/${String(patient.loginId)}/password/`
    const unchecked = await assistant.post(url, { form_token: 'reset-token-00001' })
    expect(unchecked.statusCode).toBe(422)
    expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
      section: 'links',
      form: { errors: [{ field: 'checked', code: 'required' }] },
    })
    expect(await count(assistant.db, 'session')).toBe(2)

    const res = await assistant.post(url, { checked: 'yes', form_token: 'reset-token-00002' })
    expect(res.statusCode).toBe(200)
    const page = vm(assistant.calls, 'staffPortal.oneTimePassword')
    expect(page).toMatchObject({
      kind: 'reset',
      signIn: patient.signIn,
      back: `/staff/patients/${String(record)}/links/`,
    })
    expect(page.password).toMatch(/^[a-hjkmnp-z2-9]{10}$/)
    // (bug cr-11-sit7-functional-2-02) A patient's page names nobody.
    expect(page).not.toHaveProperty('owner')
    // The patient's session ended; the assistant's stays.
    expect(await rows(assistant.db, 'SELECT account_id FROM session')).toEqual([
      { account_id: assistant.loginId },
    ])
    expect(
      await row(
        assistant.db,
        `SELECT must_change FROM login WHERE id = ${String(patient.loginId)}`,
      ),
    ).toEqual({ must_change: 1 })
    expect(
      await rows(assistant.db, "SELECT actor, target_login FROM audit WHERE action = 'otp_issue'"),
    ).toEqual([{ actor: assistant.loginId, target_login: patient.loginId }])
    // The new password signs in, to the password page (R51).
    const signIn = await assistant.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: patient.signIn, pass: page.password }),
    })
    expect(signIn.headers.location).toBe('/password/')
  })

  it('P12: sent again with the same token, no password is shown (409); a GET of the path shows nothing', async () => {
    const { assistant, patient } = await patientLogin()
    const url = `/staff/logins/${String(patient.loginId)}/password/`
    expect(
      (await assistant.post(url, { checked: 'yes', form_token: 'reset-token-once1' })).statusCode,
    ).toBe(200)
    const shown = assistant.calls.filter((c) => c.name === 'staffPortal.oneTimePassword').length
    const again = await assistant.post(url, { checked: 'yes', form_token: 'reset-token-once1' })
    expect(again.statusCode).toBe(409)
    expect(assistant.calls.filter((c) => c.name === 'staffPortal.oneTimePassword')).toHaveLength(
      shown,
    )
    const get = await assistant.get(url)
    expect(get.statusCode).toBe(303)
    expect(get.body).toBe('')
  })

  it('1.13.0 (change request issue-password-which-login): the 422 and the 409 token_reused name the login in form.values.login', async () => {
    const { assistant, patient } = await patientLogin()
    const url = `/staff/logins/${String(patient.loginId)}/password/`
    const login = String(patient.loginId)
    expect((await assistant.post(url, { form_token: 'reset-token-which1' })).statusCode).toBe(422)
    expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
      section: 'links',
      form: { values: { login }, errors: [{ field: 'checked', code: 'required' }] },
    })
    await assistant.post(url, { checked: 'yes', form_token: 'reset-token-which2' })
    const again = await assistant.post(url, { checked: 'yes', form_token: 'reset-token-which2' })
    expect(again.statusCode).toBe(409)
    expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
      section: 'links',
      form: { values: { login }, problem: 'token_reused' },
    })
  })

  it('BA-43: to a staff login, an assistant gets 403 and nothing changes; the admin may', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', assistant)
    const before = await row(
      assistant.db,
      `SELECT password_hash FROM login WHERE id = ${String(doctor.loginId)}`,
    )
    expect(
      (
        await assistant.post(`/staff/logins/${String(doctor.loginId)}/password/`, {
          checked: 'yes',
        })
      ).statusCode,
    ).toBe(403)
    expect(
      await row(
        assistant.db,
        `SELECT password_hash FROM login WHERE id = ${String(doctor.loginId)}`,
      ),
    ).toEqual(before)
    // A doctor may not issue one at all (R87).
    expect(
      (
        await doctor.post(`/staff/logins/${String(assistant.loginId)}/password/`, {
          checked: 'yes',
        })
      ).statusCode,
    ).toBe(403)
    const admin = await portalAs(d1(), 'admin', assistant)
    const res = await admin.post(`/staff/logins/${String(doctor.loginId)}/password/`, {
      checked: 'yes',
      form_token: 'reset-token-admin01',
    })
    expect(res.statusCode).toBe(200)
    expect(vm(admin.calls, 'staffPortal.oneTimePassword').signIn).toBe(doctor.signIn)
  })

  it('bug cr-11-sit7-functional-2-02: the password page of a staff login names its owner in the page’s language', async () => {
    const admin = await portalAs(d1(), 'admin')
    const doctor = await portalAs(d1(), 'doctor', admin)
    await admin.db
      .prepare("UPDATE login SET name_fa = 'سارا نمونه', name_en = 'Sara Sample' WHERE id = ?1")
      .bind(doctor.loginId)
      .run()
    for (const [prefix, owner] of [
      ['', 'سارا نمونه'],
      ['/en', 'Sara Sample'],
    ] as const) {
      const res = await admin.post(`${prefix}/staff/logins/${String(doctor.loginId)}/password/`, {
        checked: 'yes',
        form_token: `reset-token-owner-${owner.length.toString()}${prefix.slice(1)}`,
      })
      expect(res.statusCode).toBe(200)
      expect(vm(admin.calls, 'staffPortal.oneTimePassword')).toMatchObject({ kind: 'reset', owner })
    }
  })
})

describe('bug cr-11-sit3-functional-3-01 (P12, BA-142): reload or "back" makes no new password', () => {
  const stored = (db: D1Database, login: number) =>
    row(db, `SELECT password_hash FROM login WHERE id = ${String(login)}`)
  const shown = (t: { calls: { name: string }[] }) =>
    t.calls.filter((c) => c.name === 'staffPortal.oneTimePassword').length
  const issued = async (db: D1Database) =>
    (await rows(db, "SELECT 1 FROM audit WHERE action = 'otp_issue'")).length

  for (const role of ['patient', 'assistant'] as const) {
    for (const page of ['the users table', 'the profile'] as const) {
      it(`a ${role} login, from ${page}: sent again with the page's token is 409 and nothing changes`, async () => {
        const admin = await portalAs(d1(), 'admin')
        const target = await portalAs(d1(), role, admin)
        if (role === 'patient') {
          const record = await insertPatient(admin.db, {
            number: '2200002',
            first: 'Sample',
            last: 'Again',
            key: 'sampleagain',
          })
          await link(admin.db, target.loginId, record)
        }
        let token: string | undefined
        if (page === 'the users table') {
          await admin.get('/en/staff/admin/users/')
          token = vm(admin.calls, 'admin.users').issue?.token
        } else {
          await admin.get(`/en/staff/admin/act/${String(target.loginId)}/`)
          token = vm(admin.calls, 'admin.profile').issue?.token
        }
        const form = { from: 'users', checked: 'yes', form_token: token ?? '' }
        const url = `/en/staff/logins/${String(target.loginId)}/password/`
        expect((await admin.post(url, form)).statusCode).toBe(200)
        const hash = await stored(admin.db, target.loginId)
        const password = vm(admin.calls, 'staffPortal.oneTimePassword').password
        const sessions = await count(admin.db, 'session')

        // The browser's reload and "back, send again" are the same request again.
        for (let i = 0; i < 2; i += 1) {
          const again = await admin.post(url, form)
          expect(again.statusCode).toBe(409)
          expect(again.body).not.toContain(password)
        }
        const users = vm(admin.calls, 'admin.users')
        expect(users.issue?.reused).toBe(target.loginId)
        expect(users.issue?.token).not.toBe(token)
        expect(users.rows.map((r) => r.id)).toContain(target.loginId)
        expect(await stored(admin.db, target.loginId)).toEqual(hash)
        expect(await count(admin.db, 'session')).toBe(sessions)
        expect(shown(admin)).toBe(1)
        expect(await issued(admin.db)).toBe(1)
      })
    }
  }

  it('an absent or malformed token is 409: no password, no session ends; the accounts section says token_reused', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const patient = await portalAs(d1(), 'patient', assistant)
    const record = await insertPatient(assistant.db, {
      number: '2200003',
      first: 'Sample',
      last: 'Bare',
      key: 'samplebare',
    })
    await link(assistant.db, patient.loginId, record)
    const url = `/staff/logins/${String(patient.loginId)}/password/`
    const hash = await stored(assistant.db, patient.loginId)
    for (const extra of [{}, { form_token: '' }, { form_token: 'short' }]) {
      const res = await assistant.post(url, { checked: 'yes', ...extra })
      expect(res.statusCode).toBe(409)
      expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
        section: 'links',
        form: { problem: 'token_reused', values: { login: String(patient.loginId) } },
      })
    }
    expect(await stored(assistant.db, patient.loginId)).toEqual(hash)
    expect(await count(assistant.db, 'session')).toBe(2)
    expect(shown(assistant)).toBe(0)
    expect(await issued(assistant.db)).toBe(0)
  })

  it('a staff login has no record: without from=users the admin still gets the users page', async () => {
    const admin = await portalAs(d1(), 'admin')
    const doctor = await portalAs(d1(), 'doctor', admin)
    const res = await admin.post(`/staff/logins/${String(doctor.loginId)}/password/`, {
      checked: 'yes',
    })
    expect(res.statusCode).toBe(409)
    expect(vm(admin.calls, 'admin.users').issue?.reused).toBe(doctor.loginId)
  })
})

describe('cr-8-T11: links on the record (R65, R66, BA-47, BA-58)', () => {
  it('BA-58: own_login gives a sign-in number equal to the patient number; the mother still opens his record until her link is removed (BA-47)', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const mother = await portalAs(d1(), 'patient', assistant)
    const son = await insertPatient(assistant.db, {
      number: '2300001',
      first: 'علی',
      last: 'نمونه‌زاده',
      key: 'علینمونهزاده',
    })
    await link(assistant.db, mother.loginId, son, 'mother')
    const url = `/staff/patients/${String(son)}/links/`
    await assistant.get(url)
    const links = vm(assistant.calls, 'staffPortal.record').body
    expect(links).toMatchObject({ section: 'links', canEdit: true, canGiveOwnLogin: true })

    const res = await assistant.post(url, { op: 'own_login', form_token: 'own-login-token-01' })
    expect(res.statusCode).toBe(200)
    const page = vm(assistant.calls, 'staffPortal.oneTimePassword')
    expect(page).toMatchObject({ kind: 'own', signIn: '2300001' })
    expect(
      await rows(
        assistant.db,
        `SELECT l.sign_in, lp.relationship FROM login_patient lp JOIN login l ON l.id = lp.login_id WHERE lp.patient_id = ${String(son)} ORDER BY lp.id`,
      ),
    ).toEqual([
      { sign_in: mother.signIn, relationship: 'mother' },
      { sign_in: '2300001', relationship: 'self' },
    ])
    // A second own login is refused.
    expect((await assistant.post(url, { op: 'own_login' })).statusCode).toBe(409)
    // The mother still opens him.
    expect((await mother.post('/portal/switch/', { patient: String(son) })).statusCode).toBe(303)
    // Until her link is removed.
    expect(
      (await assistant.post(url, { op: 'remove', login: String(mother.loginId) })).statusCode,
    ).toBe(303)
    expect((await mother.post('/portal/switch/', { patient: String(son) })).statusCode).toBe(404)
    expect(
      (await assistant.post(url, { op: 'remove', login: String(mother.loginId) })).statusCode,
    ).toBe(404)
    const actions = await rows<{ action: string }>(
      assistant.db,
      'SELECT action FROM audit ORDER BY id',
    )
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['open', 'login_create', 'link_add', 'link_remove']),
    )
  })

  it('R65: add links an existing patient login by number or email; already linked 409; unknown login 404; a second self 409', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const guardian = await portalAs(d1(), 'patient', assistant)
    const ward = await insertPatient(assistant.db, {
      number: '2300002',
      first: 'کیان',
      last: 'نمونه‌پور',
      key: 'کیاننمونهپور',
    })
    const url = `/staff/patients/${String(ward)}/links/`
    expect(
      (await assistant.post(url, { op: 'add', login: guardian.signIn, rel: 'guardian' }))
        .statusCode,
    ).toBe(303)
    expect(
      (await assistant.post(url, { op: 'add', login: guardian.signIn, rel: 'guardian' }))
        .statusCode,
    ).toBe(409)
    expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
      form: { problem: 'already_linked' },
    })
    // (1.15.0, bug cr-8-sit7-accessibility-4) A login no patient has: 422, the form again.
    expect(
      (await assistant.post(url, { op: 'add', login: '9999999', rel: 'other' })).statusCode,
    ).toBe(422)
    expect(vm(assistant.calls, 'staffPortal.record').body).toMatchObject({
      form: {
        values: { login: '9999999', rel: 'other' },
        errors: [{ field: 'login', code: 'invalid' }],
        problem: null,
      },
    })
    const other = await portalAs(d1(), 'patient', assistant)
    const own = await insertPatient(assistant.db, {
      number: '2300003',
      first: 'Sample',
      last: 'Own',
      key: 'sampleown',
    })
    await link(assistant.db, other.loginId, own)
    expect(
      (await assistant.post(url, { op: 'add', login: other.signIn, rel: 'self' })).statusCode,
    ).toBe(409)
    expect(await count(assistant.db, 'link')).toBe(2)
  })

  it('R87: a doctor opens the links page but may not change links', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    const p = await insertPatient(doctor.db, {
      number: '2300004',
      first: 'Sample',
      last: 'Doc',
      key: 'sampledoc',
    })
    const url = `/staff/patients/${String(p)}/links/`
    expect((await doctor.get(url)).statusCode).toBe(200)
    expect(vm(doctor.calls, 'staffPortal.record').body).toMatchObject({
      canEdit: false,
      canGiveOwnLogin: false,
    })
    expect((await doctor.post(url, { op: 'own_login' })).statusCode).toBe(403)
    expect(await count(doctor.db, 'link')).toBe(0)
  })

  it('P12: staff create a record with a new login (desk): the once-only page; sent again it shows no password', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const body = {
      first: 'Sample',
      last: 'Desk',
      email: 'desk.sample@example.com',
      consent: 'on',
      login: 'new',
      form_token: 'desk-login-token-1',
    }
    const res = await assistant.post('/staff/patients/new/', body)
    expect(res.statusCode).toBe(200)
    const page = vm(assistant.calls, 'staffPortal.oneTimePassword')
    expect(page.kind).toBe('desk')
    expect(
      await row(
        assistant.db,
        `SELECT role, must_change FROM login WHERE sign_in = '${page.signIn}'`,
      ),
    ).toEqual({ role: 'patient', must_change: 1 })
    const again = await assistant.post('/staff/patients/new/', body)
    expect(again.statusCode).toBe(409)
    expect(vm(assistant.calls, 'staffPortal.newPatient').form.problem).toBe('token_reused')
    expect(await count(assistant.db, 'patient')).toBe(1)
  })
})

describe('cr-8-sit3-functional-2: a login made by staff takes the record’s email when it is free (R50)', () => {
  it('R50: login=new stores the record’s email on the login; when another login holds it, the login gets none and the record is still made', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    const body = {
      first: 'Sample',
      last: 'Slipmail',
      email: 'slipmail.sample@example.com',
      consent: 'on',
      login: 'new',
      form_token: 'desk-email-token-1',
    }
    expect((await assistant.post('/staff/patients/new/', body)).statusCode).toBe(200)
    const made = vm(assistant.calls, 'staffPortal.oneTimePassword').signIn
    expect(await row(assistant.db, `SELECT email FROM login WHERE sign_in = '${made}'`)).toEqual({
      email: 'slipmail.sample@example.com',
    })

    // The same email on a second record (a parent's address): the first login keeps it.
    const second = {
      ...body,
      first: 'Sample',
      last: 'Child',
      anyway: 'yes',
      form_token: 'desk-email-token-2',
    }
    expect((await assistant.post('/staff/patients/new/', second)).statusCode).toBe(200)
    const child = vm(assistant.calls, 'staffPortal.oneTimePassword').signIn
    expect(await row(assistant.db, `SELECT email FROM login WHERE sign_in = '${child}'`)).toEqual({
      email: null,
    })
    expect(await count(assistant.db, 'patient')).toBe(2)
  })

  it('R50: own_login and new_login store the record’s email on the new login', async () => {
    const assistant = await portalAs(d1(), 'assistant')
    for (const [op, number, email] of [
      ['own_login', '2300011', 'own.sample@example.com'],
      ['new_login', '2300012', 'new.sample@example.com'],
    ] as const) {
      const id = await insertPatient(assistant.db, {
        number,
        first: 'Sample',
        last: 'Own',
        key: `sampleown${number}`,
        email,
      })
      const res = await assistant.post(`/staff/patients/${String(id)}/links/`, {
        op,
        form_token: `${op}-email-token`,
      })
      expect(res.statusCode, op).toBe(200)
      expect(
        await row(assistant.db, `SELECT email FROM login WHERE sign_in = '${number}'`),
      ).toEqual({
        email,
      })
    }
  })
})

describe('cr-11-T4, bug cr-11-25: one email for a record and its own login (Q13 a, d; BA-114)', () => {
  let made = 0

  /** A record, a patient login to link to it, and an assistant who links them. */
  async function pair(recordEmail: string | null, loginEmail: string | null, on = d1()) {
    made += 1
    const desk = await portalAs(on, 'assistant')
    const patient = await portalAs(on, 'patient', desk)
    await desk.db
      .prepare('UPDATE login SET email = ?2 WHERE id = ?1')
      .bind(patient.loginId, loginEmail)
      .run()
    const pid = await insertPatient(desk.db, {
      number: String(2_500_000 + made),
      first: 'Sample',
      last: 'Email',
      key: 'sampleemail',
      email: recordEmail,
    })
    return { desk, patient, pid }
  }

  const add = (p: Awaited<ReturnType<typeof pair>>, rel: string) =>
    p.desk.post(`/en/staff/patients/${String(p.pid)}/links/`, {
      op: 'add',
      login: p.patient.signIn,
      rel,
    })

  const emails = async (p: Awaited<ReturnType<typeof pair>>) => ({
    record: (
      await row<{ email: string | null }>(
        p.desk.db,
        `SELECT email FROM patient WHERE id = ${String(p.pid)}`,
      )
    )?.email,
    login: (
      await row<{ email: string | null }>(
        p.desk.db,
        `SELECT email FROM login WHERE id = ${String(p.patient.loginId)}`,
      )
    )?.email,
  })

  const edits = (p: Awaited<ReturnType<typeof pair>>) =>
    rows(
      p.desk.db,
      "SELECT patient_id, target_login, fields FROM audit WHERE action = 'patient_edit'",
    )

  const section = async (p: Awaited<ReturnType<typeof pair>>) => {
    await p.desk.get(`/en/staff/patients/${String(p.pid)}/details/`)
    const body = vm(p.desk.calls, 'staffPortal.record').body
    return body.section === 'details' ? body.emails : undefined
  }

  it('a login with an email fills a record that has none, audited by field name', async () => {
    const p = await pair(null, 'own@example.com')
    expect((await add(p, 'self')).statusCode).toBe(303)
    expect(await emails(p)).toEqual({ record: 'own@example.com', login: 'own@example.com' })
    expect(await edits(p)).toEqual([
      { patient_id: p.pid, target_login: p.patient.loginId, fields: 'email' },
    ])
    expect(await section(p)).toEqual({
      record: 'own@example.com',
      account: 'own@example.com',
      recordInUse: false,
      canSettle: false,
    })
  })

  it('a guardian link never gives or takes an email', async () => {
    const p = await pair(null, 'parent@example.com')
    expect((await add(p, 'mother')).statusCode).toBe(303)
    expect(await emails(p)).toEqual({ record: null, login: 'parent@example.com' })
    expect(await edits(p)).toEqual([])
    expect(await section(p)).toEqual({
      record: '',
      account: null,
      recordInUse: false,
      canSettle: false,
    })
    const q = await pair('ward@example.com', null)
    await add(q, 'father')
    expect(await emails(q)).toEqual({ record: 'ward@example.com', login: null })
  })

  it('a login without an email takes the record’s', async () => {
    const p = await pair('record@example.com', null)
    await add(p, 'self')
    expect(await emails(p)).toEqual({ record: 'record@example.com', login: 'record@example.com' })
    expect(await edits(p)).toEqual([
      { patient_id: p.pid, target_login: p.patient.loginId, fields: 'email' },
    ])
  })

  it('not when another login holds it: it stays on the record only', async () => {
    const p = await pair('held@example.com', null)
    const other = await portalAs(d1(), 'patient', p.desk)
    await p.desk.db
      .prepare("UPDATE login SET email = 'held@example.com' WHERE id = ?1")
      .bind(other.loginId)
      .run()
    expect((await add(p, 'self')).statusCode).toBe(303)
    expect(await emails(p)).toEqual({ record: 'held@example.com', login: null })
    expect(await edits(p)).toEqual([])
    expect(await section(p)).toEqual({
      record: 'held@example.com',
      account: '',
      recordInUse: true,
      canSettle: true,
    })
  })

  it('two different emails stay as they are; staff see both, a doctor cannot settle them', async () => {
    const p = await pair('record2@example.com', 'account2@example.com')
    await add(p, 'self')
    expect(await emails(p)).toEqual({
      record: 'record2@example.com',
      login: 'account2@example.com',
    })
    expect(await edits(p)).toEqual([])
    expect(await section(p)).toEqual({
      record: 'record2@example.com',
      account: 'account2@example.com',
      recordInUse: false,
      canSettle: true,
    })
    const doctor = await portalAs(d1(), 'doctor', p.desk)
    await doctor.get(`/en/staff/patients/${String(p.pid)}/details/`)
    const body = vm(doctor.calls, 'staffPortal.record').body
    expect(body.section === 'details' && body.emails?.canSettle).toBe(false)
  })

  it('a refused details form carries them too', async () => {
    const p = await pair(null, 'kept@example.com')
    await add(p, 'self')
    const res = await p.desk.post(`/en/staff/patients/${String(p.pid)}/details/`, {})
    expect(res.statusCode).toBe(422)
    const body = vm(p.desk.calls, 'staffPortal.record').body
    expect(body.section === 'details' && body.emails?.account).toBe('kept@example.com')
  })

  it('no patient page carries them', async () => {
    const p = await pair('mine@example.com', 'other@example.com')
    await add(p, 'self')
    const before = p.patient.calls.length
    for (const path of ['', 'details/', 'visits/', 'details/change/']) {
      await p.patient.get(`/en/portal/${path}`)
    }
    const seen = p.patient.calls.slice(before)
    expect(seen.map((c) => c.name)).toContain('portal.details')
    const text = JSON.stringify(seen.map((c) => c.vm))
    expect(text).not.toMatch(/recordInUse|canSettle|"emails"/)
  })

  it('a login that adds itself puts its email on the new record', async () => {
    const s = await portalAs(d1(), 'patient')
    await s.db
      .prepare("UPDATE login SET email = 'me@example.com' WHERE id = ?1")
      .bind(s.loginId)
      .run()
    const res = await s.post('/en/portal/people/new/', {
      ...SON,
      rel: 'self',
      form_token: 'add-self-email-token-01',
    })
    expect(res.statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT email FROM patient')).toEqual([{ email: 'me@example.com' }])
    expect(
      await rows(s.db, "SELECT target_login, fields FROM audit WHERE action = 'patient_edit'"),
    ).toEqual([{ target_login: s.loginId, fields: 'email' }])
    // A person added for someone else gets none.
    await s.post('/en/portal/people/new/', { ...SON, form_token: 'add-son-email-token-01' })
    expect(await rows(s.db, 'SELECT id FROM patient WHERE email IS NULL')).toHaveLength(1)
  })
})
