// cr-8-T4: sign-in for every role, one-time passwords, the forced change, changing one's own
// password, sessions by role and the lockout, through the Worker's fetch handler on local D1
// (R50, R51, R53, R55; BA-38, BA-40, BA-42, BA-44; openapi.yaml P2 to P7, P10, P11, the account
// paths and the 308s of /staff/sign-in/ and /staff/sign-out/; standards 13g; D34). Ported from
// cr-7's auth.test.ts where R30's rules carry over to R55. Times move with the test clock
// (FAKE_NOW's stand-in, standards section 6).
import { normaliseOneTimePassword, type PasswordVM, type SignInVM } from '@clinic/shared/core'
import { FIXED_NOW, PATIENT_NUMBERS, PORTAL_EMAILS } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { generateOneTimePassword, hashCr7Password, hashPassword } from '../src/password.js'
import { count, encode, row, rows } from './helpers/forms.js'
import {
  cookieOf,
  FORM,
  insertAccount,
  PASS,
  SAME,
  signedIn,
  STAFF_KEY,
  staffWorker,
  USER,
} from './helpers/staff.js'
import { insertPatient, link } from './helpers/portal.js'
import { post } from './helpers/forms.js'
import { useLocalD1, type Injected, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const START = Date.parse(FIXED_NOW)
const NOW = Math.floor(START / 1000)
const MIN = 60_000
const HOUR = 3_600_000

const staffApp = (
  options: { production?: boolean; staffKey?: string | null; portal?: false } = {},
) => staffWorker(d1(), options)

interface AccountVmOf {
  'account.signIn': SignInVM
  'account.password': PasswordVM
}

/** The model of the last account render named `name`. */
function vmOf<K extends keyof AccountVmOf>(calls: Rendered[], name: K): AccountVmOf[K] {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  // The stub records what the route passed to this render function.
  return found.vm as AccountVmOf[K]
}

function signIn(
  t: TestWorker,
  body: Record<string, string>,
  remoteAddress = '127.0.0.1',
  headers: Record<string, string> = SAME,
  url = '/sign-in/',
): Promise<Injected> {
  return t.app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': FORM, ...headers },
    payload: encode(body),
    remoteAddress,
  })
}

/** A login with a chosen password (D34). */
async function addLogin(
  t: TestWorker,
  signIn: string,
  password: string,
  more: Parameters<typeof insertAccount>[3] = {},
): Promise<number> {
  return insertAccount(t.db, signIn, await hashPassword(password, STAFF_KEY), more)
}

/** A login holding a one-time password (R51), issued now and valid 7 days. */
async function addOneTime(
  t: TestWorker,
  signIn: string,
  more: Parameters<typeof insertAccount>[3] = {},
): Promise<{ id: number; otp: string }> {
  const otp = generateOneTimePassword()
  const hash = await hashPassword(normaliseOneTimePassword(otp), STAFF_KEY)
  const id = await insertAccount(t.db, signIn, hash, {
    mustChange: true,
    otpExpiresAt: NOW + 7 * 86_400,
    ...more,
  })
  return { id, otp }
}

const logLines = (t: TestWorker) => t.logs.join('\n')
const PATIENT_PASS = 'patient pw 1'
const PATIENT = PATIENT_NUMBERS.adult

describe('cr-8-T4: the guard of every portal path (P2, P6, P11)', () => {
  const PATHS = [
    '/staff/',
    '/staff/day/',
    '/staff/day/2026-12-14/',
    '/staff/bookings/1/cancel/',
    '/staff/not-a-page/',
    '/en/staff/',
    '/sign-out/',
    '/en/sign-out/',
    '/password/',
    '/en/password/',
    '/portal/',
    '/en/portal/visits/',
    '/session/act/stop/',
  ]

  const GET_ONLY = [
    '/staff/',
    '/staff/day/',
    '/staff/day/2026-12-14/',
    '/en/staff/',
    '/portal/',
    '/en/portal/visits/',
  ]

  it('P6: without a live session every portal GET and POST answers 303 to sign-in in its language, no body, no-store, noindex', async () => {
    const t = await staffApp()
    for (const cookie of [undefined, 'session=unknown-value', `staff=anything`]) {
      for (const url of PATHS) {
        for (const method of ['GET', 'POST'] as const) {
          const res = await t.app.inject({
            method,
            url,
            headers: { ...SAME, 'content-type': FORM, ...(cookie ? { cookie } : {}) },
            ...(method === 'POST' ? { payload: 'csrf=x' } : {}),
          })
          // (1.20.0, P2) A path that takes no POST answers 405 before the session is looked at.
          if (method === 'POST' && GET_ONLY.includes(url)) {
            expect(res.statusCode, `${method} ${url}`).toBe(405)
            continue
          }
          expect(res.statusCode, `${method} ${url}`).toBe(303)
          expect(res.headers.location).toBe(url.startsWith('/en/') ? '/en/sign-in/' : '/sign-in/')
          expect(res.body).toBe('')
          expect(res.headers['cache-control']).toBe('no-store')
          expect(res.headers['x-robots-tag']).toBe('noindex')
        }
      }
    }
  })

  it('P6: POST /session/keep/ without a session answers 401 with an empty body', async () => {
    const t = await staffApp()
    const res = await t.app.inject({
      method: 'POST',
      url: '/session/keep/',
      headers: { ...SAME, 'content-type': FORM },
      payload: 'csrf=x',
    })
    expect(res.statusCode).toBe(401)
    expect(res.body).toBe('')
  })

  it('cr-8-sit2-pen-03 (P2): the account paths without their slash answer 308 with no-store and noindex', async () => {
    const t = await staffApp()
    for (const path of [
      '/sign-in',
      '/sign-up',
      '/sign-up/done',
      '/password',
      '/sign-out',
      '/en/sign-in',
      '/en/password',
    ]) {
      const res = await t.app.inject({ method: 'GET', url: path })
      expect(res.statusCode, path).toBe(308)
      expect(res.headers.location).toBe(`${path}/`)
      expect(res.headers['cache-control'], path).toBe('no-store')
      expect(res.headers['x-robots-tag'], path).toBe('noindex')
    }
  })

  it('/staff/sign-in/ and /staff/sign-out/ answer 308 to /sign-in/ and /sign-out/, GET and POST, session or not', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    for (const headers of [{}, s.headers]) {
      for (const method of ['GET', 'POST'] as const) {
        for (const [from, to] of [
          ['/staff/sign-in/', '/sign-in/'],
          ['/staff/sign-out/', '/sign-out/'],
        ] as const) {
          const res = await t.app.inject({ method, url: from, headers })
          expect(res.statusCode, `${method} ${from}`).toBe(308)
          expect(res.headers.location).toBe(to)
          expect(res.headers['cache-control']).toBe('no-store')
          expect(res.headers['x-robots-tag']).toBe('noindex')
        }
      }
    }
  })

  it('P11: a signed-in POST checks session, Origin, content type, then csrf; the first that fails decides', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    const out = (headers: Record<string, string>, payload: string) =>
      t.app.inject({
        method: 'POST',
        url: '/sign-out/',
        headers: { cookie: `session=${s.cookie}`, 'content-type': FORM, ...headers },
        payload,
      })
    expect((await out(SAME, 'csrf=wrong')).statusCode).toBe(403)
    expect((await out(SAME, '')).statusCode).toBe(403)
    expect((await out({ origin: 'https://evil.example' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({ origin: 'null' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({}, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({ 'sec-fetch-site': 'cross-site' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect(
      (await out({ origin: 'https://evil.example', 'content-type': 'text/plain' }, 'x')).statusCode,
    ).toBe(403)
    expect((await out({ ...SAME, 'content-type': 'text/plain' }, 'x')).statusCode).toBe(415)
    const none = await t.app.inject({
      method: 'POST',
      url: '/sign-out/',
      headers: { origin: 'https://evil.example', 'content-type': 'text/plain' },
      payload: 'x',
    })
    expect(none.statusCode).toBe(303)
    expect(await count(t.db, 'session')).toBe(1)

    const ok = await out({ 'sec-fetch-site': 'same-origin' }, `csrf=${s.csrf}`)
    expect(ok.statusCode).toBe(303)
    expect(ok.headers.location).toBe('/sign-in/')
    expect(String(ok.headers['set-cookie'])).toMatch(/^session=;/)
    expect(await count(t.db, 'session')).toBe(0)
    const after = await t.app.inject({ url: '/staff/day/', headers: s.headers })
    expect(after.headers.location).toBe('/sign-in/')
  })

  it('P3: a portal body may be 65 536 bytes; 65 537 is 413', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    const at = (n: number) => {
      const head = `csrf=${s.csrf}&text=`
      return head + 'x'.repeat(n - head.length)
    }
    const send = (payload: string) =>
      t.app.inject({
        method: 'POST',
        url: '/password/',
        headers: { ...s.headers, 'content-type': FORM },
        payload,
      })
    expect((await send(at(65_536))).statusCode).toBe(422)
    expect((await send(at(65_537))).statusCode).toBe(413)
  })

  it('standards 11.6: an Origin of another port or another host is foreign', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    for (const origin of [
      'http://localhost:8787',
      'http://localhost.evil',
      'http://evil.localhost',
    ]) {
      const res = await t.app.inject({
        method: 'POST',
        url: '/staff/find/',
        headers: { ...s.headers, origin, 'content-type': FORM },
        payload: encode({ csrf: s.csrf, q: '12345678' }),
      })
      expect(res.statusCode, origin).toBe(403)
    }
    expect((await s.post('/staff/find/', { q: '12345678' })).statusCode).toBe(200)
  })
})

describe('cr-8-T4: sign-in for every role (R50, BA-38)', () => {
  it('R50: a staff login signs in by user name, a new session id, only its hash stored, a strict HttpOnly cookie; to /staff/', async () => {
    const t = await staffApp()
    const res = await signIn(t, { user: USER, pass: PASS })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/')
    const cookie = cookieOf(res)
    expect(String(res.headers['set-cookie'])).toBe(
      `session=${cookie}; Path=/; HttpOnly; SameSite=Strict`,
    )
    const stored = await rows<{ token_hash: string }>(t.db, 'SELECT token_hash FROM session')
    expect(stored).toHaveLength(1)
    expect(stored[0]?.token_hash).not.toBe(cookie)
    expect(stored[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/)
    // /staff/ sends an admin to the admin home, others to today's list.
    const home = await t.app.inject({ url: '/staff/', headers: { cookie: `session=${cookie}` } })
    expect(home.headers.location).toBe('/staff/admin/')

    // A second sign-in from the same browser ends the first session.
    const again = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      ...SAME,
      cookie: `session=${cookie}`,
    })
    expect(cookieOf(again)).not.toBe(cookie)
    expect(await count(t.db, 'session')).toBe(1)
    const signedInPage = await t.app.inject({
      url: '/sign-in/',
      headers: { cookie: `session=${cookieOf(again)}` },
    })
    expect(signedInPage.headers.location).toBe('/staff/')
  })

  it('BA-38: a patient signs in by number in Persian digits and by email in any case; to /portal/; /en keeps English', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email: PORTAL_EMAILS.mother })
    const persian = PATIENT.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
    for (const user of [
      PATIENT,
      persian,
      PORTAL_EMAILS.mother.toUpperCase(),
      ` ${PORTAL_EMAILS.mother} `,
    ]) {
      const res = await signIn(t, { user, pass: PATIENT_PASS })
      expect(res.statusCode, user).toBe(303)
      expect(res.headers.location).toBe('/portal/')
    }
    const en = await signIn(
      t,
      { user: PATIENT, pass: PATIENT_PASS },
      '127.0.0.1',
      SAME,
      '/en/sign-in/',
    )
    expect(en.headers.location).toBe('/en/portal/')
    const doctor = await addLogin(t, 'doc', 'doctor password', {
      role: 'doctor',
      email: 'doc@example.com',
    })
    expect(doctor).toBeGreaterThan(0)
    const d = await signIn(t, { user: 'doc@example.com', pass: 'doctor password' })
    const home = await t.app.inject({
      url: '/staff/',
      headers: { cookie: `session=${cookieOf(d)}` },
    })
    // (cr-11, Q9) The home of cards, no longer a redirect to the day list.
    expect(home.statusCode).toBe(200)
  })

  it('R50: a wrong password, an unknown login and a disabled login answer the same 401 wrong; a chosen password keeps its case', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient' })
    await addLogin(t, '2000016', PATIENT_PASS, { role: 'patient' })
    await t.db.prepare("UPDATE login SET status = 'disabled' WHERE sign_in = '2000016'").run()
    for (const body of [
      { user: PATIENT, pass: 'not the password' },
      { user: PATIENT, pass: PATIENT_PASS.toUpperCase() },
      { user: '2999999', pass: PATIENT_PASS },
      { user: 'nobody@example.com', pass: PATIENT_PASS },
      { user: '2000016', pass: PATIENT_PASS },
    ]) {
      const res = await signIn(t, body)
      expect(res.statusCode, body.user).toBe(401)
      expect(res.headers['set-cookie']).toBeUndefined()
      expect(vmOf(t.calls, 'account.signIn')).toEqual({
        lang: 'fa',
        testNotice: true,
        problem: 'wrong',
        user: body.user,
        remembered: null,
      })
    }
  })

  it('openapi.yaml: an empty, absent or over-long user or pass answers 401 wrong and is not counted', async () => {
    const t = await staffApp()
    for (const body of [
      {},
      { user: USER },
      { user: USER, pass: '' },
      { user: '', pass: PASS },
      { user: 'u'.repeat(255), pass: PASS },
      { user: USER, pass: 'p'.repeat(257) },
    ]) {
      expect((await signIn(t, body)).statusCode).toBe(401)
    }
    expect(await count(t.db, 'attempt')).toBe(0)
    expect(await row(t.db, 'SELECT count(*) AS n FROM audit')).toEqual({ n: 0 })
  })

  it('P5: in production the cookie is __Host-session and Secure', async () => {
    const t = await staffApp({ production: true })
    const res = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      origin: 'https://drferdousi.com',
    })
    expect(res.statusCode).toBe(303)
    expect(String(res.headers['set-cookie'])).toMatch(
      /^__Host-session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    )
  })

  it('P10: sign-in checks Origin before the content type', async () => {
    const t = await staffApp()
    const foreign = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      origin: 'https://evil.example',
      'content-type': 'text/plain',
    })
    expect(foreign.statusCode).toBe(403)
    const plain = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      ...SAME,
      'content-type': 'text/plain',
    })
    expect(plain.statusCode).toBe(415)
  })
})

describe('cr-8-T4: lockout for every login (R55, BA-44)', () => {
  it('BA-44: 5 wrong from one client lock a patient login 15 minutes, even with the right password; another client is not locked', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email: PORTAL_EMAILS.mother })
    for (let i = 0; i < 5; i += 1) {
      // Persian digits and spaces are the same login as typed: one lock.
      const user = i % 2 === 0 ? PATIENT : PATIENT_NUMBERS.motherPersian.replace('۱۱', '۱۵')
      expect((await signIn(t, { user, pass: `wrong-${String(i)}` })).statusCode).toBe(401)
    }
    const locked = await signIn(t, { user: PATIENT, pass: PATIENT_PASS })
    expect(locked.statusCode).toBe(429)
    expect(vmOf(t.calls, 'account.signIn').problem).toBe('locked')
    expect(
      (await signIn(t, { user: PATIENT, pass: PATIENT_PASS }, '198.51.100.7')).statusCode,
    ).toBe(303)
    t.setNow(START + 15 * MIN + 1000)
    expect((await signIn(t, { user: PATIENT, pass: PATIENT_PASS })).statusCode).toBe(303)
  })

  it('R55: a right password after 4 wrong ones signs in and gives its place back', async () => {
    const t = await staffApp()
    for (let i = 0; i < 4; i += 1) await signIn(t, { user: USER, pass: `wrong-${String(i)}` })
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
    expect(await count(t.db, 'attempt')).toBe(8)
  })

  it('R55: 20 wrong in an hour from all clients pause the login 15 minutes', async () => {
    const t = await staffApp()
    for (let i = 1; i <= 20; i += 1) {
      expect(
        (await signIn(t, { user: USER, pass: 'wrong' }, `198.51.100.${String(i)}`)).statusCode,
      ).toBe(401)
    }
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(429)
    t.setNow(START + 15 * MIN + 1000)
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(303)
  })

  it('R55 (guarded statements): 12 concurrent wrong tries from one client count exactly 5', async () => {
    const t = await staffApp()
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, i) => signIn(t, { user: USER, pass: `wrong-${String(i)}` })),
    )
    const codes = answers.map((a) => a.statusCode)
    expect(codes.filter((c) => c === 401)).toHaveLength(5)
    expect(codes.filter((c) => c === 429)).toHaveLength(7)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(429)
  })

  it('R55 (guarded statements): 25 concurrent wrong tries from 25 clients pause the login', async () => {
    const t = await staffApp()
    await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        signIn(t, { user: USER, pass: 'wrong' }, `198.51.100.${String(i + 1)}`),
      ),
    )
    expect(await count(t.db, 'attempt')).toBeGreaterThanOrEqual(21)
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(429)
    t.setNow(START + 15 * MIN + 1000)
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(303)
  })

  it('R55: the locks are the login’s as typed, so 5 wrong by number then the email from that client answer as for an unknown email (no link between them is shown)', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email: PORTAL_EMAILS.mother })
    for (let i = 0; i < 5; i += 1) await signIn(t, { user: PATIENT, pass: `wrong-${String(i)}` })
    const known = await signIn(t, { user: PORTAL_EMAILS.mother, pass: 'wrong' })
    const unknown = await signIn(t, { user: 'nobody.sample@example.com', pass: 'wrong' })
    expect([known.statusCode, unknown.statusCode]).toEqual([401, 401])
    expect(known.body).toBe(unknown.body)
  })
})

// Bug cr-8-sit1-pen-01 (standards 13f, R50, R55): after 20 wrong tries from 4 clients, the 21st
// from a fifth client answered 429 for a real login and 401 for an unknown one, because only an
// existing login row could be paused. The pause is now decided from attempt rows for the login as
// typed, so both answer alike, for every kind of login (cr-8-T4).
describe('bug cr-8-sit1-pen-01: the all-clients pause reveals no login', () => {
  const KINDS: [string, string, string, Parameters<typeof insertAccount>[3]][] = [
    ['user name', 'penb', 'nobody-here', {}],
    ['email', PORTAL_EMAILS.mother, 'nobody.sample@example.com', { role: 'patient' }],
    ['patient number', PATIENT, '2000099', { role: 'patient' }],
  ]
  for (const [label, real, unknown, more] of KINDS) {
    it(`${label}: 20 wrong from 4 clients, then one from a fifth, answer the same for an existing and an unknown login`, async () => {
      const t = await staffApp()
      await addLogin(
        t,
        label === 'email' ? PATIENT : real,
        PATIENT_PASS,
        label === 'email' ? { ...more, email: real } : more,
      )
      const answers: { status: number; problem: unknown; body: string }[] = []
      for (const user of [real, unknown]) {
        for (let c = 1; c <= 4; c += 1) {
          for (let i = 0; i < 5; i += 1) {
            const res = await signIn(t, { user, pass: `x${String(i)}` }, `10.6.${String(c)}.1`)
            expect(res.statusCode, `${user} client ${String(c)} try ${String(i)}`).toBe(401)
          }
        }
        const fifth = await signIn(t, { user, pass: 'x20' }, '10.6.9.9')
        answers.push({
          status: fifth.statusCode,
          problem: vmOf(t.calls, 'account.signIn').problem,
          body: fifth.body,
        })
      }
      const [a, b] = answers
      expect(a).toEqual(b)
      expect(a?.status).toBe(429)
      expect(a?.problem).toBe('locked')
      // The real login is paused even with its right password; 15 minutes later it signs in.
      expect((await signIn(t, { user: real, pass: PATIENT_PASS }, '10.6.8.8')).statusCode).toBe(429)
      t.setNow(START + 15 * MIN + 1000)
      expect((await signIn(t, { user: real, pass: PATIENT_PASS }, '10.6.8.8')).statusCode).toBe(303)
    })
  }
})

describe('cr-8-T4: sessions by role (R55, P5)', () => {
  async function at(t: TestWorker, cookie: string, ms: number): Promise<string | undefined> {
    t.setNow(ms)
    return (await t.app.inject({ url: '/password/', headers: { cookie: `session=${cookie}` } }))
      .headers.location
  }

  it('BA-44: a patient session ends after 30 idle minutes; the sign-in page says ended once and clears the cookie', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient' })
    const cookie = cookieOf(await signIn(t, { user: PATIENT, pass: PATIENT_PASS }))
    expect(await at(t, cookie, START + 29 * MIN)).toBeUndefined()
    expect(await at(t, cookie, START + 58 * MIN)).toBeUndefined()
    expect(await at(t, cookie, START + 88 * MIN)).toBe('/sign-in/')
    expect(await count(t.db, 'session')).toBe(0)
    const ended = await t.app.inject({ url: '/sign-in/', headers: { cookie: `session=${cookie}` } })
    expect(ended.statusCode).toBe(200)
    expect(vmOf(t.calls, 'account.signIn').problem).toBe('ended')
    expect(String(ended.headers['set-cookie'])).toBe(
      'session=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict',
    )
    await t.app.inject({ url: '/sign-in/' })
    expect(vmOf(t.calls, 'account.signIn').problem).toBeNull()
  })

  it('BA-44: a staff session ends after 2 idle hours', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    expect(await at(t, s.cookie, START + 119 * MIN)).toBeUndefined()
    expect(await at(t, s.cookie, START + 238 * MIN)).toBeUndefined()
    expect(await at(t, s.cookie, START + 358 * MIN)).toBe('/sign-in/')
  })

  it('BA-44: every session ends 12 hours after sign-in, however active; the keep-alive does not extend it', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    for (let h = 1; h < 12; h += 1) {
      t.setNow(START + h * HOUR)
      const kept = await s.post('/session/keep/')
      expect(kept.statusCode, String(h)).toBe(204)
      expect(kept.body).toBe('')
    }
    t.setNow(START + 12 * HOUR)
    expect((await s.post('/session/keep/')).statusCode).toBe(401)
  })

  it('/session/keep/: 204 restarts the idle clock; a wrong csrf is 403; GET goes to sign-in', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient' })
    const s = await signedIn(t, PATIENT, PATIENT_PASS)
    t.setNow(START + 25 * MIN)
    expect((await s.post('/session/keep/')).statusCode).toBe(204)
    expect(await row(t.db, 'SELECT last_seen_at FROM session')).toEqual({
      last_seen_at: NOW + 25 * 60,
    })
    expect((await s.post('/session/keep/', { csrf: 'wrong' })).statusCode).toBe(403)
    t.setNow(START + 50 * MIN)
    expect((await s.get('/session/keep/')).headers.location).toBe('/sign-in/')
  })
})

describe('cr-8-T4: one-time passwords and the forced change (R51, P7, BA-40)', () => {
  it('BA-40: a one-time password signs in, in any case and with a dash, only to /password/; every other path redirects there', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    const typed = `${otp.slice(0, 5).toUpperCase()}-${otp.slice(5)}`
    const res = await signIn(t, { user: PATIENT, pass: typed })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/password/')
    const s = await (async () => {
      const cookie = cookieOf(res)
      const csrf = (await row<{ csrf: string }>(t.db, 'SELECT csrf FROM session'))?.csrf ?? ''
      return { cookie, csrf, headers: { ...SAME, cookie: `session=${cookie}` } }
    })()
    for (const url of ['/portal/', '/staff/day/', '/en/portal/', '/sign-in/', '/session/keep/']) {
      const got = await t.app.inject({ url, headers: s.headers })
      expect(got.statusCode, url).toBe(303)
      expect(got.headers.location, url).toBe(
        url.startsWith('/en/') ? '/en/password/' : '/password/',
      )
    }
    const post = await t.app.inject({
      method: 'POST',
      url: '/staff/find/',
      headers: { ...s.headers, 'content-type': FORM },
      payload: encode({ csrf: s.csrf, q: '12345678' }),
    })
    expect(post.headers.location).toBe('/password/')
    const page = await t.app.inject({ url: '/password/', headers: s.headers })
    expect(page.statusCode).toBe(200)
    expect(vmOf(t.calls, 'account.password')).toMatchObject({
      first: true,
      staff: false,
    })
    // Sign-out is allowed.
    const out = await t.app.inject({
      method: 'POST',
      url: '/sign-out/',
      headers: { ...s.headers, 'content-type': FORM },
      payload: encode({ csrf: s.csrf }),
    })
    expect(out.headers.location).toBe('/sign-in/')
  })

  it('BA-40: used twice it fails, 401 with problem `expired` (A4), counted as a wrong try', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    expect((await signIn(t, { user: PATIENT, pass: otp })).statusCode).toBe(303)
    const attempts = await count(t.db, 'attempt')
    const second = await signIn(t, { user: PATIENT, pass: otp })
    expect(second.statusCode).toBe(401)
    expect(vmOf(t.calls, 'account.signIn').problem).toBe('expired')
    // The place stays and the all-clients row is added: a wrong try (R55).
    expect(await count(t.db, 'attempt')).toBe(attempts + 2)
    const actions = await rows<{ action: string }>(t.db, 'SELECT action FROM audit ORDER BY id')
    expect(actions.at(-1)?.action).toBe('sign_in_wrong')
  })

  it('openapi.yaml 1.8.1: `expired` only for the one-time password itself; a wrong password on that login, an unknown login and a disabled one stay `wrong`', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    const off = await addOneTime(t, '2000016', { role: 'patient', status: 'disabled' })
    t.setNow(START + 8 * 24 * HOUR)
    const cases: [string, string, string][] = [
      [PATIENT, 'not the one-time password', 'wrong'],
      ['2000099', otp, 'wrong'],
      ['2000016', off.otp, 'wrong'],
      [PATIENT, otp, 'expired'],
    ]
    for (const [user, pass, problem] of cases) {
      const res = await signIn(t, { user, pass })
      expect(res.statusCode, `${user} ${problem}`).toBe(401)
      expect(vmOf(t.calls, 'account.signIn').problem, `${user} ${problem}`).toBe(problem)
    }
  })

  it('`expired` counts toward the lock: 5 tries of a spent one-time password from one client, then the 6th is 429', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    t.setNow(START + 8 * 24 * HOUR)
    for (let i = 0; i < 5; i += 1) {
      expect((await signIn(t, { user: PATIENT, pass: otp })).statusCode).toBe(401)
    }
    expect((await signIn(t, { user: PATIENT, pass: otp })).statusCode).toBe(429)
  })

  it('BA-40: two sign-ins with one one-time password at once: exactly one gets a session', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    const answers = await Promise.all([
      signIn(t, { user: PATIENT, pass: otp }, '198.51.100.1'),
      signIn(t, { user: PATIENT, pass: otp }, '198.51.100.2'),
    ])
    expect(answers.map((a) => a.statusCode).sort()).toEqual([303, 401])
    expect(await count(t.db, 'session')).toBe(1)
  })

  it('BA-40: at 7 days and 1 minute it fails with the same 401 as a wrong password (problem `expired`, A4); at 7 days less a minute it works', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    t.setNow(START + 7 * 24 * HOUR + MIN)
    const late = await signIn(t, { user: PATIENT, pass: otp })
    expect(late.statusCode).toBe(401)
    expect(vmOf(t.calls, 'account.signIn')).toMatchObject({
      problem: 'expired',
      user: PATIENT,
    })
    t.setNow(START + 7 * 24 * HOUR - MIN)
    expect((await signIn(t, { user: PATIENT, pass: otp })).statusCode).toBe(303)
  })
})

describe('cr-8-T4: changing one’s own password (R53, BA-42)', () => {
  async function changeAs(t: TestWorker, user: string, pass: string) {
    const s = await signedIn(t, user, pass)
    return {
      s,
      change: (body: Record<string, string>) => s.post('/password/', body),
    }
  }

  it('BA-42, BA-103: a patient: 7 characters refused (too_short), 8 accepted; the passwords never come back', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email: PORTAL_EMAILS.mother })
    const { change } = await changeAs(t, PATIENT, PATIENT_PASS)
    const short = await change({ current: PATIENT_PASS, new: '1234567', again: '1234567' })
    expect(short.statusCode).toBe(422)
    const vm = vmOf(t.calls, 'account.password')
    expect(vm.form.errors).toEqual([{ field: 'new', code: 'too_short' }])
    expect(vm.form.values).toEqual({})
    expect(JSON.stringify(vm)).not.toContain(PATIENT_PASS)
    const ok = await change({ current: PATIENT_PASS, new: 'kite-9fz', again: 'kite-9fz' })
    expect(ok.statusCode).toBe(303)
    // (bug cr-11-sit7-accessibility-2-1) The address puts focus on the notice.
    expect(ok.headers.location).toBe('/portal/#done')
    expect((await signIn(t, { user: PATIENT, pass: 'kite-9fz' })).statusCode).toBe(303)
  })

  it('BA-103: staff: the same 8 as a patient; mismatch is reported on again', async () => {
    const t = await staffApp()
    const { change } = await changeAs(t, USER, PASS)
    expect((await change({ current: PASS, new: 'kite-9f', again: 'kite-9f' })).statusCode).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'too_short' },
    ])
    expect((await change({ current: PASS, new: 'kite-9fz', again: 'kite-9fy' })).statusCode).toBe(
      422,
    )
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'again', code: 'mismatch' },
    ])
    const ok = await change({ current: PASS, new: 'kite-9fz', again: 'kite-9fz' })
    expect(ok.headers.location).toBe('/staff/#done')
  })

  it('BA-42, Q7: the sign-in or the email (any case) as the new password is personal', async () => {
    const t = await staffApp()
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email: PORTAL_EMAILS.mother })
    const patient = await changeAs(t, PATIENT, PATIENT_PASS)
    const email = PORTAL_EMAILS.mother.toUpperCase()
    expect(
      (await patient.change({ current: PATIENT_PASS, new: email, again: email })).statusCode,
    ).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'personal' },
    ])
    // A patient number has 7 digits, under the 8 of R53, so it is refused as too short first
    // (Q7's order); a sign-in long enough to pass the length is personal.
    expect(
      (await patient.change({ current: PATIENT_PASS, new: PATIENT, again: PATIENT })).statusCode,
    ).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'too_short' },
    ])
    const long = 'receptionist-desk'
    await addLogin(t, long, 'desk password 1', { role: 'assistant' })
    const staff = await changeAs(t, long, 'desk password 1')
    const upper = long.toUpperCase()
    expect(
      (await staff.change({ current: 'desk password 1', new: upper, again: upper })).statusCode,
    ).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'personal' },
    ])
  })

  it('BA-42: after a one-time password, the one-time password itself as the new one is refused; then the change clears must_change', async () => {
    const t = await staffApp()
    const { otp } = await addOneTime(t, PATIENT, { role: 'patient' })
    const s = await signedIn(t, PATIENT, otp)
    const same = await s.post('/password/', { new: otp.toUpperCase(), again: otp.toUpperCase() })
    expect(same.statusCode).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'personal' },
    ])
    const ok = await s.post('/password/', { new: 'a-new-one!', again: 'a-new-one!' })
    expect(ok.headers.location).toBe('/portal/#done')
    expect(
      await row(
        t.db,
        'SELECT must_change, otp_expires_at FROM login WHERE sign_in = ' + `'${PATIENT}'`,
      ),
    ).toEqual({
      must_change: 0,
      otp_expires_at: null,
    })
    // The forced change is over: the session reaches its pages again, with the notice.
    expect((await s.get('/password/')).statusCode).toBe(200)
    expect(vmOf(t.calls, 'account.password').chrome.notice).toBe('password_changed')
  })

  it('BA-42: saving ends every other session of the login, and keeps this one', async () => {
    const t = await staffApp()
    const other = await signedIn(t)
    const { s, change } = await changeAs(t, USER, PASS)
    expect(await count(t.db, 'session')).toBe(2)
    expect(
      (await change({ current: PASS, new: 'green-kite-12', again: 'green-kite-12' })).statusCode,
    ).toBe(303)
    expect(await count(t.db, 'session')).toBe(1)
    expect((await other.get('/password/')).headers.location).toBe('/sign-in/')
    expect((await s.get('/password/')).statusCode).toBe(200)
  })

  it('R55: a wrong current password is `current invalid` and counts as a wrong try; the sixth is locked', async () => {
    const t = await staffApp()
    const { change } = await changeAs(t, USER, PASS)
    for (let i = 0; i < 5; i += 1) {
      const res = await change({
        current: `wrong-${String(i)}`,
        new: 'brown-kite-12',
        again: 'brown-kite-12',
      })
      expect(res.statusCode).toBe(422)
      expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
        { field: 'current', code: 'invalid' },
      ])
    }
    const locked = await change({ current: PASS, new: 'brown-kite-12', again: 'brown-kite-12' })
    expect(locked.statusCode).toBe(429)
    expect(vmOf(t.calls, 'account.password').form.problem).toBe('locked')
  })

  it('P13: while the admin acts as another user, POST /password/ is 403 and nothing changes', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    const other = await addLogin(t, 'reza', 'reza password 1', { role: 'assistant' })
    // (cr-8-T16, D41) An act has its reason and start time; one without a start has ended.
    await t.db
      .prepare(
        "UPDATE session SET acting_as = ?1, acting_reason = 'Sample reason', acting_since = ?2",
      )
      .bind(other, NOW)
      .run()
    const before = await row(t.db, 'SELECT password_hash FROM login WHERE id = 1')
    const res = await s.post('/password/', {
      current: PASS,
      new: 'black-kite-12',
      again: 'black-kite-12',
    })
    expect(res.statusCode).toBe(403)
    expect(await row(t.db, 'SELECT password_hash FROM login WHERE id = 1')).toEqual(before)
  })

  it('D34: a cr-7 hmac-sha256 hash signs in and is rewritten as pbkdf2 at the change', async () => {
    const t = await staffApp()
    const cr7 = 'abcde-fghij-klmno-pqrst-uvwxy-z'
    await insertAccount(t.db, 'old', await hashCr7Password(cr7, STAFF_KEY))
    const { change } = await changeAs(t, 'old', cr7.toUpperCase())
    expect(
      (await change({ current: cr7, new: 'the-new-password', again: 'the-new-password' }))
        .statusCode,
    ).toBe(303)
    const stored = await row<{ password_hash: string }>(
      t.db,
      "SELECT password_hash FROM login WHERE sign_in = 'old'",
    )
    expect(stored?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/)
    expect((await signIn(t, { user: 'old', pass: 'the-new-password' })).statusCode).toBe(303)
    expect((await signIn(t, { user: 'old', pass: cr7 })).statusCode).toBe(401)
  })
})

describe('cr-8-T4: failing closed (standards 13f and 13g)', () => {
  for (const [label, key] of [
    ['unset', null],
    ['empty', ''],
    ['31 bytes', Buffer.alloc(31, 1).toString('base64')],
  ] as const) {
    it(`STAFF_PASSWORD_KEY ${label}: every sign-in is refused as wrong, nothing is counted, the log says why; public pages still work`, async () => {
      const t = await staffApp({ staffKey: key })
      for (const body of [
        { user: USER, pass: PASS },
        { user: 'nobody', pass: PASS },
      ]) {
        const res = await signIn(t, body)
        expect(res.statusCode).toBe(401)
        expect(res.headers['set-cookie']).toBeUndefined()
      }
      expect(await count(t.db, 'attempt')).toBe(0)
      expect(await count(t.db, 'session')).toBe(0)
      expect(t.logs.filter((l) => l.includes('"msg":"staff key missing"'))).toHaveLength(2)
      expect(t.logs.join('\n')).not.toContain(PASS)
      for (const url of ['/', '/booking/', '/check/', '/healthz']) {
        expect((await t.app.inject({ url })).statusCode, url).toBe(200)
      }
    })
  }

  it('without a portal renderer the account pages are a fault (500), never a page made up here', async () => {
    const t = await staffApp({ portal: false })
    expect((await t.app.inject({ url: '/sign-in/' })).statusCode).toBe(500)
    expect((await t.app.inject({ url: '/booking/' })).statusCode).toBe(200)
  })
})

describe('cr-11-T22: one rule for every role (BA-103)', () => {
  for (const role of ['patient', 'assistant', 'doctor', 'admin'] as const) {
    it(`BA-103: ${role}: each refusal by its code, 7 refused, 8 and 128 accepted, 129 refused`, async () => {
      const t = await staffApp()
      const user = role === 'patient' ? PATIENT : `${role}.sample@example.com`
      await addLogin(t, user, PATIENT_PASS, {
        role,
        ...(role === 'patient' ? {} : { email: user }),
      })
      const s = await signedIn(t, user, PATIENT_PASS)
      let current = PATIENT_PASS
      const change = (next: string) => s.post('/password/', { current, new: next, again: next })
      for (const [next, code] of [
        ['kite-9f', 'too_short'],
        [`${'kx7#mQ2v'.repeat(16)}!`, 'too_long'],
        ['12345678', 'repeat'],
        ['aaaaaaaa', 'repeat'],
        ['kite 9fzq', 'space'],
      ] as const) {
        expect((await change(next)).statusCode, next).toBe(422)
        expect(vmOf(t.calls, 'account.password').form.errors).toEqual([{ field: 'new', code }])
      }
      for (const next of ['kite-9fz', 'kx7#mQ2v'.repeat(16)]) {
        expect((await change(next)).statusCode).toBe(303)
        current = next
      }
    })
  }

  it('Q7: the name of the record is refused; sign-in still takes an older, shorter password', async () => {
    const t = await staffApp()
    const id = await addLogin(t, PATIENT, 'old5x', { role: 'patient' })
    const record = { number: PATIENT, first: 'Mitra', last: 'Testfield', key: 'mitratestfield' }
    await link(t.db, id, await insertPatient(t.db, record), 'self')
    const s = await signedIn(t, PATIENT, 'old5x')
    const res = await s.post('/password/', {
      current: 'old5x',
      new: 'testfield-9',
      again: 'testfield-9',
    })
    expect(res.statusCode).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'new', code: 'personal' },
    ])
  })
})

describe('cr-11-T23: the remembered patient number (Q6, BA-112, BA-151)', () => {
  const OTHER = '2000016'
  const remember = 'on'
  const NUMBER_COOKIE = /(?:^|\n)number=([^;]*); Max-Age=(\d+);[^\n]*/

  /** What the answer does to the number cookie: the value set, '' to clear, null when nothing. */
  function numberSet(res: { headers: Record<string, string | undefined> }): string | null {
    return NUMBER_COOKIE.exec(res.headers['set-cookie'] ?? '')?.[1] ?? null
  }

  async function app() {
    const t = await staffApp()
    const email = PORTAL_EMAILS.mother
    await addLogin(t, PATIENT, PATIENT_PASS, { role: 'patient', email })
    await addLogin(t, OTHER, PATIENT_PASS, { role: 'patient' })
    return t
  }

  const send = (t: TestWorker, body: Record<string, string>, cookie?: string) =>
    signIn(t, body, '127.0.0.1', { ...SAME, ...(cookie === undefined ? {} : { cookie }) })

  it('BA-112: the tick and a successful patient sign-in set the 7 digits alone, Lax, 365 days', async () => {
    const t = await app()
    const res = await send(t, { user: PORTAL_EMAILS.mother, pass: PATIENT_PASS, remember })
    expect(res.statusCode).toBe(303)
    expect(res.headers['set-cookie']?.split('\n')).toContain(
      `number=${PATIENT}; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax`,
    )
    expect(logLines(t)).not.toContain(PATIENT)
  })

  it('BA-112: nothing is stored without the tick, after a failed sign-in, or for staff', async () => {
    const t = await app()
    for (const body of [
      { user: PATIENT, pass: PATIENT_PASS },
      { user: PATIENT, pass: 'wrong-password', remember },
      { user: USER, pass: PASS, remember },
    ]) {
      expect(numberSet(await send(t, body)), body.user).toBeNull()
    }
    // A staff sign-in with the tick on leaves a patient's number as it is.
    expect(
      numberSet(await send(t, { user: USER, pass: PASS, remember }, `number=${PATIENT}`)),
    ).toBe(null)
  })

  it('BA-151: sent without the tick it is cleared, right password, wrong or none', async () => {
    const t = await app()
    for (const body of [
      { user: PATIENT, pass: PATIENT_PASS },
      { user: PATIENT, pass: 'wrong-password' },
      { user: '', pass: '' },
    ]) {
      const res = await send(t, body, `number=${PATIENT}`)
      expect(numberSet(res), body.pass).toBe('')
      if (res.statusCode !== 303) {
        expect(vmOf(t.calls, 'account.signIn').remembered).toBeNull()
      }
    }
  })

  it('BA-151: a second patient leaves neither number; theirs is kept the next time', async () => {
    const t = await app()
    const first = await send(t, { user: OTHER, pass: PATIENT_PASS, remember }, `number=${PATIENT}`)
    expect(first.statusCode).toBe(303)
    expect(numberSet(first)).toBe('')
    const next = await send(t, { user: OTHER, pass: PATIENT_PASS, remember })
    expect(numberSet(next)).toBe(OTHER)
  })

  it('Q6: the page is filled with the number, a wrong password with the tick keeps it, and there is no forget route', async () => {
    const t = await app()
    const headers = { cookie: `number=${PATIENT}` }
    const page = await t.app.inject({ url: '/sign-in/', headers })
    expect(page.statusCode).toBe(200)
    expect(page.headers['set-cookie']).toBeUndefined()
    expect(vmOf(t.calls, 'account.signIn').remembered).toBe(PATIENT)
    await send(t, { user: PATIENT, pass: 'wrong-password', remember }, headers.cookie)
    expect(vmOf(t.calls, 'account.signIn').remembered).toBe(PATIENT)
    for (const url of ['/sign-in/forget-number/', '/en/sign-in/forget-number/']) {
      expect((await t.app.inject({ url, headers })).statusCode).toBe(404)
      expect((await post(t.app, url, {}, { headers: { ...SAME, ...headers } })).statusCode).toBe(
        404,
      )
    }
  })
})

describe('cr-11-T24: agreement at the first sign-in (Q8, BA-110)', () => {
  const next = { new: 'kite-9fz', again: 'kite-9fz' }

  async function firstSignIn(consent: number | null) {
    const t = await staffApp()
    const { otp, id } = await addOneTime(t, PATIENT, { role: 'patient' })
    const record = { number: PATIENT, first: 'Mitra', last: 'Testfield', key: 'mitratestfield' }
    const patient = await insertPatient(t.db, record)
    await link(t.db, id, patient, 'self')
    await t.db.prepare('UPDATE patient SET consent_at = ?1').bind(consent).run()
    return { t, s: await signedIn(t, PATIENT, otp) }
  }

  const stored = (t: TestWorker) =>
    row(t.db, 'SELECT consent_at, consent_by, consent_source FROM patient')

  it('BA-110: asked for when missing; without the tick refused and nothing changes', async () => {
    const { t, s } = await firstSignIn(null)
    await s.get('/password/')
    expect(vmOf(t.calls, 'account.password').askAgreement).toBe(true)
    const before = await row(t.db, 'SELECT password_hash FROM login WHERE must_change = 1')
    const refused = await s.post('/password/', next)
    expect(refused.statusCode).toBe(422)
    expect(vmOf(t.calls, 'account.password').form.errors).toEqual([
      { field: 'agree', code: 'required' },
    ])
    expect(await row(t.db, 'SELECT password_hash FROM login WHERE must_change = 1')).toEqual(before)
    expect(await stored(t)).toMatchObject({ consent_at: null, consent_source: null })

    expect((await s.post('/password/', { ...next, agree: 'on' })).statusCode).toBe(303)
    expect(await stored(t)).toEqual({
      consent_at: NOW,
      consent_by: null,
      consent_source: 'first_sign_in',
    })
  })

  it('not asked of a record that has its agreement', async () => {
    const { t, s } = await firstSignIn(7)
    await s.get('/password/')
    expect(vmOf(t.calls, 'account.password').askAgreement).toBe(false)
    expect((await s.post('/password/', next)).statusCode).toBe(303)
    expect(await stored(t)).toMatchObject({ consent_at: 7 })
  })
})
