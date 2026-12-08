import { createHash, randomBytes } from 'node:crypto'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import type { LightMyRequestResponse } from 'fastify'
import { describe, expect, it } from 'vitest'
import { hashPassword } from '../src/auth/index.js'
import { insertAccount } from '../src/db/index.js'
import { seconds } from '../src/diary/index.js'
import { testApp, type TestApp } from './helpers/app.js'
import { count, encode, lastVm } from './helpers/forms.js'

const HOST = 'clinic.test'
const SAME = { host: HOST, origin: `https://${HOST}` }
const FORM = 'application/x-www-form-urlencoded'
const USER = 'maryam'
// A test value made per run; no password is written in the repository (standards 11 item 7).
const PASS = randomBytes(12).toString('base64url')
const HASH = await hashPassword(PASS)

async function staffApp(options: { production?: boolean } = {}): Promise<TestApp> {
  const t = await testApp(undefined, options)
  insertAccount(t.db, USER, HASH, seconds(FIXED_NOW))
  return t
}

function signIn(
  t: TestApp,
  body: Record<string, string>,
  remoteAddress = '127.0.0.1',
  headers: Record<string, string> = SAME,
): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/staff/sign-in/',
    headers: { 'content-type': FORM, ...headers },
    payload: encode(body),
    remoteAddress,
  })
}

function cookieOf(res: LightMyRequestResponse): string {
  const set = String(res.headers['set-cookie'])
  const m = /^(?:__Host-)?staff=([^;]+)/.exec(set)
  if (!m?.[1]) throw new Error(`no session cookie: ${set}`)
  return m[1]
}

async function session(t: TestApp): Promise<{ cookie: string; csrf: string }> {
  const res = await signIn(t, { user: USER, pass: PASS })
  expect(res.statusCode).toBe(303)
  const cookie = cookieOf(res)
  const row = t.db
    .prepare<[string], { csrf: string }>('SELECT csrf FROM session WHERE token_hash = ?')
    .get(createHash('sha256').update(cookie).digest('hex'))
  if (!row) throw new Error('session not stored by its hash')
  return { cookie, csrf: row.csrf }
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
    const { cookie, csrf } = await session(t)
    const out = (headers: Record<string, string>, payload: string) =>
      t.app.inject({
        method: 'POST',
        url: '/staff/sign-out/',
        headers: { cookie: `staff=${cookie}`, 'content-type': FORM, ...headers },
        payload,
      })
    expect((await out(SAME, 'csrf=wrong')).statusCode).toBe(403)
    expect((await out(SAME, '')).statusCode).toBe(403)
    expect(
      (await out({ host: HOST, origin: 'https://evil.example' }, `csrf=${csrf}`)).statusCode,
    ).toBe(403)
    expect((await out({ host: HOST, origin: 'null' }, `csrf=${csrf}`)).statusCode).toBe(403)
    expect((await out({ host: HOST }, `csrf=${csrf}`)).statusCode).toBe(403)
    // Origin (2) comes before the content type (3); the content type before csrf (4).
    expect(
      (await out({ host: HOST, origin: 'https://evil.example', 'content-type': 'text/plain' }, 'x'))
        .statusCode,
    ).toBe(403)
    expect((await out({ ...SAME, 'content-type': 'text/plain' }, 'x')).statusCode).toBe(415)
    // Session (1) comes first of all.
    const none = await t.app.inject({
      method: 'POST',
      url: '/staff/sign-out/',
      headers: { host: HOST, origin: 'https://evil.example', 'content-type': 'text/plain' },
      payload: 'x',
    })
    expect(none.statusCode).toBe(303)
    expect(count(t.db, 'session')).toBe(1)

    // Without Origin, Sec-Fetch-Site: same-origin is accepted (standards 11 item 6).
    const ok = await out({ host: HOST, 'sec-fetch-site': 'same-origin' }, `csrf=${csrf}`)
    expect(ok.statusCode).toBe(303)
    expect(ok.headers.location).toBe('/staff/sign-in/')
    expect(String(ok.headers['set-cookie'])).toMatch(/^staff=;/)
    expect(count(t.db, 'session')).toBe(0)
    const after = await t.app.inject({ url: '/staff/day/', headers: { cookie: `staff=${cookie}` } })
    expect(after.headers.location).toBe('/staff/sign-in/')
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
    const stored = t.db.prepare<[], { token_hash: string }>('SELECT token_hash FROM session').all()
    expect(stored).toEqual([{ token_hash: createHash('sha256').update(cookie).digest('hex') }])

    const again = await t.app.inject({
      method: 'POST',
      url: '/staff/sign-in/',
      headers: { 'content-type': FORM, ...SAME, cookie: `staff=${cookie}` },
      payload: encode({ user: USER, pass: PASS }),
    })
    expect(cookieOf(again)).not.toBe(cookie)
    expect(count(t.db, 'session')).toBe(1)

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

  it('R30: in production the cookie is __Host-staff and Secure', async () => {
    const t = await staffApp({ production: true })
    const res = await signIn(t, { user: USER, pass: PASS })
    expect(String(res.headers['set-cookie'])).toMatch(
      /^__Host-staff=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    )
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
      expect(lastVm(t.calls, 'staff.signIn')).toEqual({
        problem: 'wrong',
        user: body.user,
      })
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
    expect(count(t.db, 'attempt')).toBe(0)
  })

  it('R30: 5 wrong tries from one client lock the account for that client for 15 minutes', async () => {
    const t = await staffApp()
    for (let i = 0; i < 5; i += 1) {
      expect((await signIn(t, { user: USER, pass: `wrong-${String(i)}` })).statusCode).toBe(401)
    }
    const locked = await signIn(t, { user: USER, pass: PASS })
    expect(locked.statusCode).toBe(429)
    expect(lastVm(t.calls, 'staff.signIn')).toEqual({
      problem: 'locked',
      user: USER,
    })
    expect((await signIn(t, { user: USER, pass: PASS }, '198.51.100.7')).statusCode).toBe(303)
    t.setNow(Date.parse(FIXED_NOW) + 15 * 60_000 + 1000)
    expect((await signIn(t, { user: USER, pass: PASS })).statusCode).toBe(303)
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
  }, 30_000)

  it('R30: a session idle for 8 hours is refused and the sign-in model says ended once', async () => {
    const t = await staffApp()
    const { cookie } = await session(t)
    const headers = { cookie: `staff=${cookie}` }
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
    expect(count(t.db, 'session')).toBe(0)

    const ended = await t.app.inject({ url: '/staff/sign-in/', headers })
    expect(ended.statusCode).toBe(200)
    expect(lastVm(t.calls, 'staff.signIn')).toEqual({ problem: 'ended', user: '' })
    expect(String(ended.headers['set-cookie'])).toMatch(
      /^staff=; Max-Age=0; Path=\/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict$/,
    )
    await t.app.inject({ url: '/staff/sign-in/' })
    expect(lastVm(t.calls, 'staff.signIn')).toEqual({ problem: null, user: '' })
  })

  it('rule 16: sign-in checks Origin before the content type', async () => {
    const t = await staffApp()
    const foreign = await signIn(t, { user: USER, pass: PASS }, '127.0.0.1', {
      host: HOST,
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
