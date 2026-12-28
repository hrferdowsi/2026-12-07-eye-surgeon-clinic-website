// cr-8-T12: patient self sign-up (R52, BA-41; openapi.yaml /{plang}/sign-up/; P10, P12). Through
// the fetch handler on local D1; test data only.
import { windowAt } from '@clinic/backend/pure'
import { testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, encode, row, rows } from './helpers/forms.js'
import { insertPatient, NOW, portalAs, vm } from './helpers/portal.js'
import { FORM, SAME, staffVm, staffWorker } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const BODY = { first: 'سارا', last: 'نمونه‌فر', tel: '0912 000 0031', consent: 'on' }

function signUp(
  t: TestWorker,
  body: Record<string, string>,
  url = '/sign-up/',
  client = '127.0.0.1',
) {
  return t.app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': FORM, ...SAME },
    payload: encode(body),
    remoteAddress: client,
  })
}

describe('cr-8-T12: self sign-up (R52, BA-41)', () => {
  it('BA-41: names and a mobile make one login, one unverified record and one self link, and show the number and the password once', async () => {
    const t = await staffWorker(d1())
    const res = await signUp(t, { ...BODY, form_token: 'signup-token-0001' })
    expect(res.statusCode).toBe(200)
    const page = vm(t.calls, 'account.oneTimePassword')
    expect(page).toMatchObject({ kind: 'signup', chrome: null, lang: 'fa', back: null })
    expect(page.signIn).toMatch(/^[1-9]\d{6}$/)
    expect(page.password).toMatch(/^[a-hjkmnp-z2-9]{10}$/)
    expect(
      await row(
        t.db,
        `SELECT l.role, l.must_change, p.verified, p.possible_duplicate, p.mobile, lp.relationship
         FROM login l JOIN login_patient lp ON lp.login_id = l.id JOIN patient p ON p.id = lp.patient_id
         WHERE l.sign_in = '${page.signIn}'`,
      ),
    ).toEqual({
      role: 'patient',
      must_change: 1,
      verified: 0,
      possible_duplicate: 0,
      mobile: '+989120000031',
      relationship: 'self',
    })
    expect(await rows(t.db, "SELECT action FROM audit WHERE action = 'sign_up'")).toHaveLength(1)
    // (cr-11-T24) The tick of this form is the agreement, and where it was given is recorded.
    expect(await row(t.db, 'SELECT consent_source FROM patient')).toEqual({
      consent_source: 'sign_up',
    })
    // Sent again: no password (P12); a GET of the done path shows nothing.
    const again = await signUp(t, { ...BODY, form_token: 'signup-token-0001' })
    expect(again.statusCode).toBe(409)
    expect(vm(t.calls, 'account.signUp').form.problem).toBe('token_reused')
    expect((await t.app.inject({ url: '/sign-up/done/' })).headers.location).toBe('/sign-up/')
    // The password signs in, to the password page.
    const signIn = await t.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: page.signIn, pass: page.password }),
    })
    expect(signIn.headers.location).toBe('/password/')
  })

  it('BA-41: without phone and email it is refused beside the fields; nothing is made', async () => {
    const t = await staffWorker(d1())
    const res = await signUp(t, { first: 'Sample', last: 'None', consent: 'on' }, '/en/sign-up/')
    expect(res.statusCode).toBe(422)
    expect(vm(t.calls, 'account.signUp').form.errors).toEqual(
      expect.arrayContaining([
        { field: 'tel', code: 'required' },
        { field: 'email', code: 'required' },
      ]),
    )
    expect(await count(t.db, 'patient')).toBe(0)
  })

  it('BA-41: an existing mobile gives the same screen; staff search shows the new record as a possible duplicate', async () => {
    const t = await staffWorker(d1())
    await insertPatient(t.db, {
      number: '2400001',
      first: 'Sample',
      last: 'Existing',
      key: 'sampleexisting',
      mobile: '+989120000031',
    })
    const res = await signUp(t, BODY)
    expect(res.statusCode).toBe(200)
    const page = vm(t.calls, 'account.oneTimePassword')
    expect(Object.keys(page).sort()).toEqual(
      ['back', 'chrome', 'expiresAt', 'kind', 'lang', 'password', 'signIn'].sort(),
    )
    const doctor = await portalAs(d1(), 'doctor', t)
    await doctor.post('/staff/find/', { q: '0912 000 0031' })
    const found = staffVm(doctor.calls, 'staff.find').patients ?? []
    expect(found.map((p) => [p.number, p.possibleDuplicate]).sort()).toEqual(
      [
        ['2400001', false],
        [page.signIn, true],
      ].sort(),
    )
  })

  it('R52: the trap is refused `failed`; an email another login uses is refused beside the field', async () => {
    const t = await staffWorker(d1())
    expect((await signUp(t, { ...BODY, company_site: 'x' })).statusCode).toBe(422)
    expect(vm(t.calls, 'account.signUp').form.problem).toBe('failed')
    await t.db
      .prepare("UPDATE login SET email = 'taken.sample@example.com' WHERE sign_in = 'maryam'")
      .run()
    const res = await signUp(t, { ...BODY, tel: '', email: 'Taken.Sample@example.com' })
    expect(res.statusCode).toBe(422)
    expect(vm(t.calls, 'account.signUp').form.errors).toEqual([{ field: 'email', code: 'taken' }])
    expect(await count(t.db, 'patient')).toBe(0)
  })

  it('R52 (as R26): the per-client limit, then the daily ceiling across the site, answer 429 `failed`', async () => {
    const t = await staffWorker(d1())
    const perClient = testConfig().booking.per_client_hour
    for (let i = 0; i < perClient; i += 1) {
      expect((await signUp(t, { first: '' }, '/sign-up/', '198.51.100.40')).statusCode).toBe(422)
    }
    expect((await signUp(t, BODY, '/sign-up/', '198.51.100.40')).statusCode).toBe(429)
    // The ceiling: the day's places are all taken.
    const day = windowAt(testConfig(), NOW).today
    const ceiling = testConfig().portal.signup_daily_ceiling
    for (let i = 0; i < ceiling; i += 1) {
      await t.db
        .prepare("INSERT INTO attempt (kind, subject, at) VALUES ('signup', ?1, ?2)")
        .bind(`day|${day}`, NOW)
        .run()
    }
    const res = await signUp(t, BODY, '/sign-up/', '198.51.100.41')
    expect(res.statusCode).toBe(429)
    expect(vm(t.calls, 'account.signUp').form.problem).toBe('failed')
    expect(await count(t.db, 'patient')).toBe(0)
  })

  it('P6, P10: GET with a session goes home; POST checks Origin', async () => {
    const t = await staffWorker(d1())
    const s = await portalAs(d1(), 'patient', t)
    expect((await s.get('/sign-up/')).headers.location).toBe('/portal/')
    const foreign = await t.app.inject({
      method: 'POST',
      url: '/sign-up/',
      headers: { 'content-type': FORM, origin: 'http://elsewhere.example.com' },
      payload: encode(BODY),
    })
    expect(foreign.statusCode).toBe(403)
    expect((await t.app.inject({ url: '/en/sign-up/' })).statusCode).toBe(200)
  })
})
