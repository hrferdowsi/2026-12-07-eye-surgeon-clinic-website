// The users table and its export (cr-8-T38; R84, BA-76; openapi.yaml /{plang}/staff/admin/users/,
// /page/{n}/, /export/; P15; architecture 3.9). Every login with its role and title, sign-in and
// email, status, linked record numbers, created and last sign-in; filtered by role, status and a
// name, sign-in or email (`q`), 50 a page.
//
// "Locked" (change request lockout-keyed-by-typed-login): R55's all-clients pause is a row in
// `attempt` keyed by the keyed hash of the sign-in as typed, never by login id. A login is locked
// while a pause row is live for one of the forms it signs in with: its sign-in, its email, and
// `login:<id>` (the password change's form). The live pause rows are read first; with none (the
// usual case) nobody is locked and nothing is hashed.
import {
  cleanText,
  normaliseDigits,
  one,
  signInKind,
  toInstant,
  toSlotValue,
  type CoreLang,
  type DoctorTitle,
  type FieldError,
  type FormBody,
  type FormValues,
  type LoginStatus,
  type Role,
  type UserRowVM,
} from '@clinic/shared/core'
import { subjectOf, PAUSE_SECONDS } from '../auth/sign-in.js'
import type { D1Database } from '../bindings.js'
import { all, first } from '../db/index.js'
import { dateRange, type DateRange } from './filter.js'

export const USERS_PER_PAGE = 50

const ROLES: readonly Role[] = ['admin', 'doctor', 'assistant', 'patient']
const STATUSES: readonly LoginStatus[] = ['active', 'must_change', 'locked', 'disabled']

export interface UsersFilter {
  role: Role | null
  status: LoginStatus | null
  q: string
  /** (1.12.0) Created between two Tehran dates, inclusive (R84, P16): UTC seconds. */
  created: DateRange
}

export const NO_FILTER: UsersFilter = {
  role: null,
  status: null,
  q: '',
  created: { from: null, to: null },
}

/** UsersFilterForm (openapi 1.12.0): role and status from their enums, `q` up to 80 code points,
 *  created from and to as three fields each. Every field sent is refilled. */
export function usersFilterForm(
  body: FormBody,
  lang: CoreLang,
):
  | { ok: true; filter: UsersFilter; values: FormValues }
  | { ok: false; values: FormValues; errors: FieldError[] } {
  const roleText = one(body, 'role')
  const statusText = one(body, 'status')
  const q = cleanText(normaliseDigits(one(body, 'q')))
  const dates = dateRange(body, lang)
  const values: FormValues = { role: roleText, status: statusText, q, ...dates.values }
  const role = ROLES.find((r) => r === roleText) ?? null
  const status = STATUSES.find((s) => s === statusText) ?? null
  const errors: FieldError[] = [
    ...(roleText !== '' && role === null
      ? [{ field: 'role' as const, code: 'invalid' as const }]
      : []),
    ...(statusText !== '' && status === null
      ? [{ field: 'status' as const, code: 'invalid' as const }]
      : []),
    ...(Array.from(q).length > 80 ? [{ field: 'q' as const, code: 'too_long' as const }] : []),
    ...dates.errors,
  ]
  if (errors.length > 0) return { ok: false, values, errors }
  return { ok: true, filter: { role, status, q, created: dates.range }, values }
}

/** The names of the filters set, for the export's audit line (never their values). */
export function filterNames(f: UsersFilter): string[] {
  return [
    ...(f.role === null ? [] : ['role']),
    ...(f.status === null ? [] : ['status']),
    ...(f.q === '' ? [] : ['q']),
    ...(f.created.from === null ? [] : ['from']),
    ...(f.created.to === null ? [] : ['to']),
  ]
}

interface UserRow {
  id: number
  sign_in: string
  email: string | null
  role: Role
  name_fa: string
  name_en: string
  status: 'active' | 'disabled'
  must_change: 0 | 1
  created_at: number
  last_sign_in_at: number | null
  title: DoctorTitle | null
  linked: string | null
}

/** The ids of the logins whose all-clients pause is live now. */
export async function lockedLoginIds(
  db: D1Database,
  now: number,
  hashOf: (subject: string) => Promise<string>,
): Promise<number[]> {
  const live = await all<{ subject: string }>(
    db,
    `SELECT DISTINCT subject FROM attempt
     WHERE kind = 'sign-in' AND subject LIKE 'pause|%' AND at > ?1`,
    now - PAUSE_SECONDS,
  )
  if (live.length === 0) return []
  const paused = new Set(live.map((r) => r.subject))
  const logins = await all<{ id: number; sign_in: string; email: string | null }>(
    db,
    'SELECT id, sign_in, email FROM login',
  )
  const locked: number[] = []
  for (const l of logins) {
    const forms = [
      subjectOf(signInKind(l.sign_in)),
      ...(l.email === null ? [] : [subjectOf(signInKind(l.email))]),
      `login:${String(l.id)}`,
    ]
    for (const form of forms) {
      if (paused.has(`pause|${await hashOf(form)}`)) {
        locked.push(l.id)
        break
      }
    }
  }
  return locked
}

/** The WHERE clause of a filter and its values, numbered in order. */
function whereOf(
  f: UsersFilter,
  locked: readonly number[],
): { sql: string; values: (string | number)[] } {
  const values: (string | number)[] = []
  const bind = (v: string | number) => {
    values.push(v)
    return `?${String(values.length)}`
  }
  const parts: string[] = []
  if (f.role !== null) parts.push(`role = ${bind(f.role)}`)
  if (f.q !== '') {
    const like = bind(`%${f.q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    parts.push(
      `(${['name_fa', 'name_en', 'sign_in', 'email'].map((c) => `${c} LIKE ${like} ESCAPE '\\'`).join(' OR ')})`,
    )
  }
  if (f.status !== null && f.status !== 'disabled') {
    const ids = `id IN (SELECT value FROM json_each(${bind(JSON.stringify(locked))}))`
    if (f.status === 'locked') parts.push(`status = 'active' AND ${ids}`)
    if (f.status === 'must_change')
      parts.push(`status = 'active' AND must_change = 1 AND NOT ${ids}`)
    if (f.status === 'active') parts.push(`status = 'active' AND must_change = 0 AND NOT ${ids}`)
  }
  if (f.status === 'disabled') parts.push("status = 'disabled'")
  if (f.created.from !== null) parts.push(`created_at >= ${bind(f.created.from)}`)
  if (f.created.to !== null) parts.push(`created_at < ${bind(f.created.to)}`)
  return { sql: parts.length === 0 ? '' : `WHERE ${parts.join(' AND ')}`, values }
}

/** One page of the filtered logins (every row, `page` null, for the export) and the total. */
export async function usersPage(
  db: D1Database,
  f: UsersFilter,
  locked: readonly number[],
  page: number | null,
): Promise<{ rows: UserRow[]; total: number }> {
  const where = whereOf(f, locked)
  const limit =
    page === null
      ? ''
      : `LIMIT ${String(USERS_PER_PAGE)} OFFSET ${String((page - 1) * USERS_PER_PAGE)}`
  const [rows, count] = await Promise.all([
    all<UserRow>(
      db,
      `WITH chosen AS MATERIALIZED (
         SELECT id, sign_in, email, role, name_fa, name_en, status, must_change, created_at,
           last_sign_in_at
         FROM login ${where.sql} ORDER BY role = 'patient', id ${limit}
       )
       SELECT c.*, d.title,
         (SELECT group_concat(n.number, ' ') FROM login_patient lp
            JOIN issued_number n ON n.patient_id = lp.patient_id WHERE lp.login_id = c.id) AS linked
       FROM chosen c LEFT JOIN doctor d ON d.login_id = c.id
       ORDER BY c.role = 'patient', c.id`,
      ...where.values,
    ),
    first<{ n: number }>(db, `SELECT count(*) AS n FROM login ${where.sql}`, ...where.values),
  ])
  return { rows, total: count?.n ?? 0 }
}

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

function statusOf(r: UserRow, locked: ReadonlySet<number>): LoginStatus {
  if (r.status === 'disabled') return 'disabled'
  if (locked.has(r.id)) return 'locked'
  return r.must_change === 1 ? 'must_change' : 'active'
}

export function userRowVM(r: UserRow, lang: CoreLang, locked: ReadonlySet<number>): UserRowVM {
  return {
    id: r.id,
    name: (lang === 'fa' ? r.name_fa : r.name_en) || r.sign_in,
    role: r.role,
    title: r.title,
    signIn: r.sign_in,
    email: r.email ?? '',
    status: statusOf(r, locked),
    linked: r.linked === null ? [] : r.linked.split(' '),
    createdAt: instant(r.created_at),
    lastSignInAt: r.last_sign_in_at === null ? null : instant(r.last_sign_in_at),
  }
}

const WORDS = {
  fa: {
    head: [
      'نام',
      'نقش',
      'عنوان',
      'شمارهٔ ورود',
      'ایمیل',
      'وضعیت',
      'پرونده‌های پیوسته',
      'ساخته شده',
      'آخرین ورود',
    ],
    role: { admin: 'مدیر', doctor: 'پزشک', assistant: 'منشی', patient: 'بیمار' },
    title: { doctor: 'پزشک', optometrist: 'بینایی‌سنج (اپتومتریست)' },
    status: {
      active: 'فعال',
      must_change: 'باید رمز را عوض کند',
      locked: 'قفل',
      disabled: 'غیرفعال',
    },
  },
  en: {
    head: [
      'Name',
      'Role',
      'Title',
      'Sign-in',
      'Email',
      'Status',
      'Linked records',
      'Created',
      'Last sign-in',
    ],
    role: { admin: 'Admin', doctor: 'Doctor', assistant: 'Assistant', patient: 'Patient' },
    title: { doctor: 'Doctor', optometrist: 'Optometrist' },
    status: {
      active: 'Active',
      must_change: 'Must change password',
      locked: 'Locked',
      disabled: 'Disabled',
    },
  },
} as const

/** Tehran date and time, `YYYY-MM-DD HH:MM`. */
const when = (i: string | null) => (i === null ? '' : toSlotValue(i).replace('T', ' '))

/** The export's rows, headings first, in the contract's column order. */
export function usersCsvRows(rows: readonly UserRowVM[], lang: CoreLang): string[][] {
  const w = WORDS[lang]
  return [
    [...w.head],
    ...rows.map((r) => [
      r.name,
      w.role[r.role],
      r.title === null ? '' : w.title[r.title],
      r.signIn,
      r.email,
      w.status[r.status],
      r.linked.join(' '),
      when(r.createdAt),
      when(r.lastSignInAt),
    ]),
  ]
}
