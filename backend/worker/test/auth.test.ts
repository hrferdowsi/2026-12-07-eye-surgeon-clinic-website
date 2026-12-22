// Ported from backend/test/auth.test.ts (cr-7-T4): the staff guard and sign-in through the Worker's
// fetch handler on local D1, plus what only the Worker has: the R30 limits as guarded statements
// under concurrent tries, and a missing STAFF_PASSWORD_KEY (standards 13f).
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, encode, lastVm, rows } from './helpers/forms.js'
import {
  cookieOf,
  FORM,
  hashOf,
  PASS,
  SAME,
  signedIn,
  staffVm,
  staffWorker,
  USER,
} from './helpers/staff.js'
import { useLocalD1, type Injected, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const staffApp = (options: { production?: boolean; env?: { STAFF_PASSWORD_KEY?: string } } = {}) =>
  staffWorker(d1(), options)

function signIn(
  t: TestWorker,
  body: Record<string, string>,
  remoteAddress = '127.0.0.1',
  headers: Record<string, string> = SAME,
): Promise<Injected> {
  return t.app.inject({
    method: 'POST',
    url: '/staff/sign-in/',
    headers: { 'content-type': FORM, ...headers },
    payload: encode(body),
    remoteAddress,
  })
}

const STAFF_PATHS = [
  '/staff/',
  '/staff/day/',
  '/staff/day/2026-12-14/',
  '/staff/requests/',
  '/staff/find/',
  '/staff/bookings/1/cancel/',
  '/staff/sign-out/',
  '/staff/not-a-page/',
]

describe('staff: the guard (criterion 7)', () => {
  it('criterion 7: without a session every staff GET and POST answers 303 to sign-in with no body', async () => {
    const t = await staffApp()
    for (const cookie of [undefined, 'staff=unknown-value']) {
      for (const url of STAFF_PATHS) {
        for (const method of ['GET', 'POST'] as const) {
          const res = await t.app.inject({
            method,
            url,
            headers: { ...SAME, 'content-type': FORM, ...(cookie ? { cookie } : {}) },
            ...(method === 'POST' ? { payload: 'csrf=x' } : {}),
          })
          expect(res.statusCode, `${method} ${url}`).toBe(303)
          expect(res.headers.location).toBe('/staff/sign-in/')
          expect(res.body).toBe('')
          expect(res.headers['cache-control']).toBe('no-store')
          expect(res.headers['x-robots-tag']).toBe('noindex')
        }
      }
    }
  })

  it('criterion 7: a staff POST with a session but a wrong CSRF value or a foreign Origin answers 403, in rule 16 order', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    const out = (headers: Record<string, string>, payload: string) =>
      t.app.inject({
        method: 'POST',
        url: '/staff/sign-out/',
        headers: { cookie: `staff=${s.cookie}`, 'content-type': FORM, ...headers },
        payload,
      })
    expect((await out(SAME, 'csrf=wrong')).statusCode).toBe(403)
    expect((await out(SAME, '')).statusCode).toBe(403)
    expect((await out({ origin: 'https://evil.example' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({ origin: 'null' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({}, `csrf=${s.csrf}`)).statusCode).toBe(403)
    expect((await out({ 'sec-fetch-site': 'cross-site' }, `csrf=${s.csrf}`)).statusCode).toBe(403)
    // Origin (2) comes before the content type (3); the content type before csrf (4).
    expect(
      (await out({ origin: 'https://evil.example', 'content-type': 'text/plain' }, 'x')).statusCode,
    ).toBe(403)
    expect((await out({ ...SAME, 'content-type': 'text/plain' }, 'x')).statusCode).toBe(415)
    // Session (1) comes first of all.
    const none = await t.app.inject({
      method: 'POST',
      url: '/staff/sign-out/',
      headers: { origin: 'https://evil.example', 'content-type': 'text/plain' },
      payload: 'x',
    })
    expect(none.statusCode).toBe(303)
    expect(await count(t.db, 'session')).toBe(1)

    // Without Origin, Sec-Fetch-Site: same-origin is accepted (standards 11 item 6).
    const ok = await out({ 'sec-fetch-site': 'same-origin' }, `csrf=${s.csrf}`)
    expect(ok.statusCode).toBe(303)
    expect(ok.headers.location).toBe('/staff/sign-in/')
    expect(String(ok.headers['set-cookie'])).toMatch(/^staff=;/)
    expect(await count(t.db, 'session')).toBe(0)
    const after = await t.app.inject({
      url: '/staff/day/',
      headers: { cookie: `staff=${s.cookie}` },
    })
    expect(after.headers.location).toBe('/staff/sign-in/')
  })

  it('standards 11.6: an Origin of another port or another host is foreign (the host is compared, as on Node)', async () => {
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

describe('staff: sign-in (R30)', () => {
  it('R30: sign-in issues a new session id, stores only its hash and sets a strict HttpOnly cookie', async () => {
    const t = await staffApp()
    const first = await signIn(t, { user: USER, pass: PASS })
    expect(first.statusCode).toBe(303)
    expect(first.headers.location).toBe('/staff/day/')
    expect(first.headers['x-robots-tag']).toBe('noindex')
    expect(first.headers['cache-control']).toBe('no-store')
    const set = String(first.headers['set-cookie'])
    expect(set).toMatch(/^staff=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict$/)
    const cookie = cookieOf(first)
    expect(await rows(t.db, 'SELECT token_hash FROM session')).toEqual([
      { token_hash: hashOf(cookie) },
    ])

    const again = await t.app.inject({
      method: 'POST',
      url: '/staff/sign-in/',
      headers: { 'content-type': FORM, ...SAME, cookie: `staff=${cookie}` },
      payload: encode({ user: USER, pass: PASS }),
    })
    expect(cookieOf(again)).not.toBe(cookie)
    expect(await count(t.db, 'session')).toBe(1)

    const home = await t.app.inject({
      url: '/staff/',
      headers: { cookie: `staff=${cookieOf(again)}` },
    })
    expect(home.headers.location).toBe('/staff/day/')
    const form = await t.app.inject({
      url: '/staff/sign-in/',
      headers: { cookie: `staff=${cookieOf(again)}` },
    })
    expect(form.headers.location).toBe('/staff/day/')
  })

  it('R30: a generated password is accepted in lower or upper case and without its dashes', async () => {
    const t = await staffApp()
    for (const pass of [PASS.toUpperCase(), PASS.replace(/-/g, ''), ` ${PASS} `]) {
      expect((await signIn(t, { user: USER, pass })).statusCode, pass).toBe(303)
    }
  })

  it('R30: in production the cookie is __Host-staff and Secure', async () => {
    const t = await staffApp({ production: true })
    const res = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      origin: new URL(testConfig('sample').site.url).origin,
    })
    expect(res.statusCode).toBe(303)
    expect(String(res.headers['set-cookie'])).toMatch(
      /^__Host-staff=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    )
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains')
  })

  it('R30: a wrong password or an unknown user answers 401 wrong, the same for both', async () => {
    const t = await staffApp()
    for (const body of [
      { user: USER, pass: 'not the password' },
      { user: 'nobody', pass: PASS },
    ]) {
      const res = await signIn(t, body)
      expect(res.statusCode).toBe(401)
      expect(res.headers['set-cookie']).toBeUndefined()
      expect(staffVm(t.calls, 'staff.signIn')).toEqual({ problem: 'wrong', user: body.user })
    }
  })

  it('R30: an empty, absent or over-long user or pass answers 401 and is not counted', async () => {
    const t = await staffApp()
    for (const body of [
      {},
      { user: USER },
      { user: USER, pass: '' },
      { user: '', pass: PASS },
      { user: 'u'.repeat(65), pass: PASS },
      { user: USER, pass: 'p'.repeat(257) },
    ]) {
      expect((await signIn(t, body)).statusCode).toBe(401)
    }
    expect(await count(t.db, 'attempt')).toBe(0)
  })

  it('R30: 5 wrong tries from one client lock the account for that client for 15 minutes', async () => {
    const t = await staffApp()
    for (let i = 0; i < 5; i += 1) {
      expect((await signIn(t, { user: USER, pass: `wrong-${String(i)}` })).statusCode).toBe(401)
    }
    const locked = await signIn(t, { user: USER, pass: PASS })
    expect(locked.statusCode).toBe(429)
    expect(staffVm(t.calls, 'staff.signIn')).toEqual({ problem: 'locked', user: USER })
    expect((await signIn(t, { user: USER, pass: PASS }, '198.51.100.7')).statusCode).toBe(303)
    t.setNow(Date.parse(FIXED_NOW) + 15 * 60_000 + 1000)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
  })

  it('R30: a right password after 4 wrong ones signs in, and gives its place back', async () => {
    const t = await staffApp()
    for (let i = 0; i < 4; i += 1) await signIn(t, { user: USER, pass: `wrong-${String(i)}` })
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
    // 4 wrong tries for this client and 4 for the account: the right ones left nothing behind.
    expect(await count(t.db, 'attempt')).toBe(8)
  })

  it('R30: 20 wrong tries in an hour from all clients pause the account for 15 minutes', async () => {
    const t = await staffApp()
    for (let i = 1; i <= 20; i += 1) {
      const res = await signIn(t, { user: USER, pass: 'wrong' }, `198.51.100.${String(i)}`)
      expect(res.statusCode).toBe(401)
    }
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(429)
    t.setNow(Date.parse(FIXED_NOW) + 15 * 60_000 + 1000)
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(303)
  })

  it('R30 (guarded statements): 12 concurrent wrong tries from one client count exactly 5; the rest are locked', async () => {
    const t = await staffApp()
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, i) => signIn(t, { user: USER, pass: `wrong-${String(i)}` })),
    )
    const codes = answers.map((a) => a.statusCode).sort()
    expect(codes.filter((c) => c === 401)).toHaveLength(5)
    expect(codes.filter((c) => c === 429)).toHaveLength(7)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(429)
  })

  it('R30 (guarded statements): 25 concurrent wrong tries from 25 clients pause the account', async () => {
    const t = await staffApp()
    await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        signIn(t, { user: USER, pass: 'wrong' }, `198.51.100.${String(i + 1)}`),
      ),
    )
    const paused = await rows<{ paused_until: number | null }>(
      t.db,
      'SELECT paused_until FROM staff_account',
    )
    expect(paused[0]?.paused_until).toBe(Math.floor(Date.parse(FIXED_NOW) / 1000) + 15 * 60)
    expect((await signIn(t, { user: USER, pass: PASS }, '203.0.113.9')).statusCode).toBe(429)
  })

  it('R30: a session idle for 8 hours is refused and the sign-in model says ended once', async () => {
    const t = await staffApp()
    const s = await signedIn(t)
    const headers = { cookie: `staff=${s.cookie}` }
    const start = Date.parse(FIXED_NOW)
    t.setNow(start + 7 * 3_600_000)
    expect((await t.app.inject({ url: '/staff/', headers })).headers.location).toBe('/staff/day/')
    // Seen at 7 hours, so the 8 idle hours run from there.
    t.setNow(start + 15 * 3_600_000 - 1000)
    expect((await t.app.inject({ url: '/staff/', headers })).headers.location).toBe('/staff/day/')
    t.setNow(start + 23 * 3_600_000)
    expect((await t.app.inject({ url: '/staff/', headers })).headers.location).toBe(
      '/staff/sign-in/',
    )
    expect(await count(t.db, 'session')).toBe(0)

    const ended = await t.app.inject({ url: '/staff/sign-in/', headers })
    expect(ended.statusCode).toBe(200)
    expect(staffVm(t.calls, 'staff.signIn')).toEqual({ problem: 'ended', user: '' })
    expect(String(ended.headers['set-cookie'])).toMatch(
      /^staff=; Max-Age=0; Path=\/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict$/,
    )
    await t.app.inject({ url: '/staff/sign-in/' })
    expect(staffVm(t.calls, 'staff.signIn')).toEqual({ problem: null, user: '' })
  })

  it('rule 16: sign-in checks Origin before the content type', async () => {
    const t = await staffApp()
    const foreign = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      origin: 'https://evil.example',
      'content-type': 'text/plain',
    })
    expect(foreign.statusCode).toBe(403)
    expect(foreign.headers['x-robots-tag']).toBe('noindex')
    const plain = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      ...SAME,
      'content-type': 'text/plain',
    })
    expect(plain.statusCode).toBe(415)
  })
})

describe('staff: STAFF_PASSWORD_KEY missing or short (standards 13f, fail closed)', () => {
  for (const [label, key] of [
    ['unset', undefined],
    ['empty', ''],
    ['31 bytes', Buffer.alloc(31, 1).toString('base64')],
    ['not base64', '!'.repeat(44)],
  ] as const) {
    it(`${label}: every sign-in is refused as wrong, nothing is counted, the log says why, and public pages still work`, async () => {
      const t = await staffWorker(d1(), { staffKey: key ?? null })
      for (const body of [
        { user: USER, pass: PASS },
        { user: 'nobody', pass: PASS },
      ]) {
        const res = await signIn(t, body)
        expect(res.statusCode).toBe(401)
        expect(res.headers['set-cookie']).toBeUndefined()
        expect(staffVm(t.calls, 'staff.signIn')).toEqual({ problem: 'wrong', user: body.user })
      }
      expect(await count(t.db, 'attempt')).toBe(0)
      expect(await count(t.db, 'session')).toBe(0)
      expect(t.logs.filter((l) => l.includes('"msg":"staff key missing"'))).toHaveLength(2)
      expect(t.logs.join('\n')).not.toContain(PASS)

      for (const url of ['/', '/booking/', '/en/booking/', '/check/', '/healthz']) {
        expect((await t.app.inject({ url })).statusCode, url).toBe(200)
      }
      expect(lastVm(t.calls, 'booking').mode).toBe('times')
      expect((await t.app.inject({ url: '/staff/sign-in/' })).statusCode).toBe(200)
    })
  }
})
