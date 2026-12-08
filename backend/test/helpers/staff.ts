// A test app with one staff account and a signed-in session, and GET and POST as that session.
import { createHash, randomBytes } from 'node:crypto'
import type {
  StaffBookingFormVM,
  StaffClosuresVM,
  StaffConfirmVM,
  StaffDayVM,
  StaffEditVM,
  StaffFindVM,
  StaffRequestsVM,
  StaffWeekVM,
} from '@clinic/shared'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import type { LightMyRequestResponse } from 'fastify'
import { hashPassword } from '../../src/auth/index.js'
import { insertAccount } from '../../src/db/index.js'
import { seconds } from '../../src/diary/index.js'
import { testApp, type Rendered, type TestApp, type TestAppOptions } from './app.js'
import { encode, type Body } from './forms.js'

export const HOST = 'clinic.test'
export const SAME = { host: HOST, origin: `https://${HOST}` }
export const USER = 'maryam'
// A test value made per run; no password is written in the repository (standards 11 item 7).
const PASS = randomBytes(12).toString('base64url')
const HASH = await hashPassword(PASS)

export interface StaffTest extends TestApp {
  accountId: number
  csrf: string
  /** Host, Origin and the session cookie, for a request the helpers below do not make. */
  headers: Record<string, string>
  get(url: string): Promise<LightMyRequestResponse>
  /** A staff POST with the session's CSRF value added unless the body names its own. */
  post(url: string, body?: Body): Promise<LightMyRequestResponse>
}

export async function staffTest(options: TestAppOptions = {}): Promise<StaffTest> {
  const t = await testApp(undefined, options)
  const accountId = insertAccount(t.db, USER, HASH, seconds(FIXED_NOW))
  const res = await t.app.inject({
    method: 'POST',
    url: '/staff/sign-in/',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...SAME },
    payload: encode({ user: USER, pass: PASS }),
  })
  const m = /^staff=([^;]+)/.exec(String(res.headers['set-cookie']))
  const cookie = m?.[1]
  if (cookie === undefined) throw new Error('sign-in gave no session cookie')
  const row = t.db
    .prepare<[string], { csrf: string }>('SELECT csrf FROM session WHERE token_hash = ?')
    .get(createHash('sha256').update(cookie).digest('hex'))
  if (!row) throw new Error('session not stored')
  const headers = { ...SAME, cookie: `staff=${cookie}` }
  return {
    ...t,
    accountId,
    csrf: row.csrf,
    headers,
    get: (url) => t.app.inject({ url, headers }),
    post: (url, body = {}) =>
      t.app.inject({
        method: 'POST',
        url,
        headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
        payload: encode({ csrf: row.csrf, ...body }),
      }),
  }
}

interface StaffVmOf {
  'staff.day': StaffDayVM
  'staff.find': StaffFindVM
  'staff.requests': StaffRequestsVM
  'staff.bookingForm': StaffBookingFormVM
  'staff.confirm': StaffConfirmVM
  'staff.edit': StaffEditVM
  'staff.closures': StaffClosuresVM
  'staff.week': StaffWeekVM
}

/** The model of the last staff render named `name`. */
export function staffVm<K extends keyof StaffVmOf>(calls: Rendered[], name: K): StaffVmOf[K] {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  // The stub records what the route passed to this render function, typed by the Renderer.
  return found.vm as StaffVmOf[K]
}
