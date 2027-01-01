// A test Worker with one staff account and a signed-in session, and GET and POST as that session
// (backend/test/helpers/staff.ts and staff-data.ts, on local D1). The account's password and the
// STAFF_PASSWORD_KEY are made per run: none is written in the repository (standards 11 item 7).
import { createHash, randomBytes } from 'node:crypto'
import { seconds } from '@clinic/backend/pure'
import {
  fromSlotValue,
  type Role,
  type StaffBookingFormVM,
  type StaffCloseVM,
  type StaffDaysVM,
  type StaffHoursVM,
  type StaffOpenVM,
  type StaffConfirmVM,
  type StaffDayVM,
  type StaffEditVM,
  type StaffFindVM,
  type StaffRequestsVM,
  type StaffSignInVM,
  type StaffWeekVM,
} from '@clinic/shared/core'
import { FIXED_NOW, NAMES, PHONES } from '@clinic/shared/fixtures'
import type { D1Database } from '../../src/bindings.js'
import type { NewBooking, NewClosure, NewRequest } from '../../src/db/index.js'
import { generatePassword, hashPassword } from '../../src/password.js'
import { encode, type Body } from './forms.js'
import type { LocalD1 } from './d1.js'
import {
  testWorker,
  type Injected,
  type Rendered,
  type TestWorker,
  type TestWorkerOptions,
} from './worker.js'

export const USER = 'maryam'
export const STAFF_KEY = randomBytes(32).toString('base64')
export const PASS = generatePassword()
const HASH = await hashPassword(PASS, STAFF_KEY)
export const FORM = 'application/x-www-form-urlencoded'
/** The Worker's own origin in the tests (helpers/worker.ts). */
export const ORIGIN = 'http://localhost'
export const SAME = { origin: ORIGIN }

/** SHA-256 of a cookie value, as the session table holds it. */
export const hashOf = (token: string): string => createHash('sha256').update(token).digest('hex')

/** (cr-8) A login; staff made before cr-8 became admins (migration 0003), so `admin` by default. */
export async function insertAccount(
  db: D1Database,
  signIn: string,
  hash: string = HASH,
  more: {
    role?: Role
    email?: string | null
    mustChange?: boolean
    otpExpiresAt?: number | null
    status?: 'active' | 'disabled'
  } = {},
): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO login (sign_in, password_hash, created_at, role, email, name_fa, name_en,
         must_change, otp_expires_at, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?1, ?1, ?6, ?7, ?8) RETURNING id`,
    )
    .bind(
      signIn,
      hash,
      seconds(FIXED_NOW),
      more.role ?? 'admin',
      more.email ?? null,
      more.mustChange === true ? 1 : 0,
      more.otpExpiresAt ?? null,
      more.status ?? 'active',
    )
    .first<{ id: number }>()
  if (row === null) throw new Error('account not stored')
  return row.id
}

/** A test Worker with the account `maryam` and STAFF_PASSWORD_KEY set (`staffKey`: another value,
 *  or null for none). */
export async function staffWorker(
  d1: LocalD1,
  options: TestWorkerOptions & { staffKey?: string | null } = {},
): Promise<TestWorker> {
  const { staffKey = STAFF_KEY, ...rest } = options
  const key = staffKey === null ? {} : { STAFF_PASSWORD_KEY: staffKey }
  const t = await testWorker(d1, { ...rest, env: { ...key, ...rest.env } })
  if (options.keepDb !== true) await insertAccount(t.db, USER)
  return t
}

/** The session cookie value a sign-in answer set. */
export function cookieOf(res: Injected): string {
  const set = String(res.headers['set-cookie'])
  const m = /^(?:__Host-)?session=([^;]+)/.exec(set)
  if (!m?.[1]) throw new Error(`no session cookie: ${set}`)
  return m[1]
}

export interface StaffTest extends TestWorker {
  accountId: number
  csrf: string
  cookie: string
  /** Origin and the session cookie, for a request the helpers below do not make. */
  headers: Record<string, string>
  get(url: string): Promise<Injected>
  /** A staff POST with the session's CSRF value added unless the body names its own. */
  post(url: string, body?: Body): Promise<Injected>
}

/** Signs `user` in on `t` and returns the session's helpers. */
export async function signedIn(t: TestWorker, user = USER, pass = PASS): Promise<StaffTest> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/sign-in/',
    headers: { 'content-type': FORM, ...SAME },
    payload: encode({ user, pass }),
  })
  const cookie = cookieOf(res)
  const row = await t.db
    .prepare('SELECT csrf, account_id FROM session WHERE token_hash = ?1')
    .bind(hashOf(cookie))
    .first<{ csrf: string; account_id: number }>()
  if (row === null) throw new Error('session not stored')
  const headers = { ...SAME, cookie: `session=${cookie}` }
  return {
    ...t,
    accountId: row.account_id,
    csrf: row.csrf,
    cookie,
    headers,
    get: (url) => t.app.inject({ url, headers }),
    post: (url, body = {}) =>
      t.app.inject({
        method: 'POST',
        url,
        headers: { ...headers, 'content-type': FORM },
        payload: encode({ csrf: row.csrf, ...body }),
      }),
  }
}

export async function staffTest(d1: LocalD1, options: TestWorkerOptions = {}): Promise<StaffTest> {
  return signedIn(await staffWorker(d1, options))
}

interface StaffVmOf {
  'staff.signIn': StaffSignInVM
  'staff.day': StaffDayVM
  'staff.find': StaffFindVM
  'staff.requests': StaffRequestsVM
  'staff.bookingForm': StaffBookingFormVM
  'staff.confirm': StaffConfirmVM
  'staff.edit': StaffEditVM
  'staff.days': StaffDaysVM
  'staff.hours': StaffHoursVM
  'staff.closeDay': StaffCloseVM
  'staff.openDay': StaffOpenVM
  'staff.week': StaffWeekVM
}

/** The model of the last staff render named `name`. */
export function staffVm<K extends keyof StaffVmOf>(calls: Rendered[], name: K): StaffVmOf[K] {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  // The stub records what the route passed to this render function, typed by the Renderer.
  return found.vm as StaffVmOf[K]
}

/** UTC seconds of a Tehran time "YYYY-MM-DDTHH:mm". */
export function tehran(slot: string): number {
  const instant = fromSlotValue(slot)
  if (instant === null) throw new Error(`not a Tehran time: ${slot}`)
  return seconds(instant)
}

const BOOKING_COLUMNS = [
  'reference',
  'view_key',
  'form_token',
  'starts_at',
  'ends_at',
  'name',
  'phone',
  'is_child',
  'age',
  'reason',
  'note',
  'heard_from',
  'lang',
  'source',
  'created_at',
] as const

/** A booking row as it is, with no rule checked (the Node tests' insertBooking). */
export async function insertBooking(db: D1Database, row: NewBooking): Promise<number> {
  const marks = BOOKING_COLUMNS.map((_, i) => `?${String(i + 1)}`).join(', ')
  const made = await db
    .prepare(
      `INSERT INTO booking (${BOOKING_COLUMNS.join(', ')}, doctor_id) VALUES (${marks}, 1) RETURNING id`,
    )
    .bind(...BOOKING_COLUMNS.map((c) => row[c]))
    .first<{ id: number }>()
  if (made === null) throw new Error('booking not stored')
  return made.id
}

export async function insertClosure(db: D1Database, row: NewClosure): Promise<number> {
  const made = await db
    .prepare(
      `INSERT INTO closure (starts_at, ends_at, note, created_by, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id`,
    )
    .bind(row.starts_at, row.ends_at, row.note, row.created_by, row.created_at)
    .first<{ id: number }>()
  if (made === null) throw new Error('closure not stored')
  return made.id
}

let n = 0

/** A request row with a unique reference and view key. */
export async function addRequest(db: D1Database, over: Partial<NewRequest> = {}): Promise<number> {
  n += 1
  const row: NewRequest = {
    reference: String(50_000_000 + n),
    view_key: `request-key-${String(n).padStart(11, '0')}`,
    form_token: null,
    kind: 'call',
    cause: 'chosen',
    name: NAMES.fa2,
    phone: PHONES.mobile2,
    email: null,
    country: null,
    country_other: null,
    reach_by: 'call',
    reason: 'eyelids',
    preferred_days: 'sat,wed',
    note: '',
    lang: 'fa',
    created_at: tehran('2026-12-12T09:00'),
    ...over,
  }
  const made = await db
    .prepare(
      `INSERT INTO request (reference, view_key, form_token, kind, cause, name, phone, email,
         country, country_other, reach_by, reason, preferred_days, note, lang, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) RETURNING id`,
    )
    .bind(
      row.reference,
      row.view_key,
      row.form_token,
      row.kind,
      row.cause,
      row.name,
      row.phone,
      row.email,
      row.country,
      row.country_other,
      row.reach_by,
      row.reason,
      row.preferred_days,
      row.note,
      row.lang,
      row.created_at,
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('request not stored')
  return made.id
}
