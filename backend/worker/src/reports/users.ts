// The users table and its export (cr-8-T38; R84, BA-76; openapi.yaml /{plang}/staff/admin/users/,
// /page/{n}/, /export/; P15; architecture 3.9). Every login with its role and title, sign-in and
// email, status, linked record numbers, created and last sign-in; filtered by role, status and a
// name, sign-in or email (`q`), 50 a page.
//
// "Locked" (change request lockout-keyed-by-typed-login): R55's all-clients pause is a row in
// `attempt` keyed by the keyed hash of the sign-in as typed, never by login id. (cr-8-sit4-
// performance-1) When a pause row is written for a typed sign-in that is a login's, a lock row
// with that login's id is written beside it (db/staff.ts, wrongSignInStatements); a login is
// locked while one of its lock rows is live. One indexed read, no hashing.
//
// (cr-8-sit4-functional-2) A login's name, shown and searched: its own name, else the name on its
// own (self-linked) record, read when the page is built, else its sign-in.
import {
  cleanText,
  normaliseDigits,
  one,
  toInstant,
  toSlotValue,
  type CoreLang,
  type DoctorTitle,
  type FieldError,
  type FormBody,
  type FormValues,
  type LinkedRecordVM,
  type LoginStatus,
  type Role,
  type UserRowVM,
} from '@clinic/shared/core'
import { PAUSE_SECONDS } from '../auth/sign-in.js'
import type { D1Database } from '../bindings.js'
import { removedLogin } from '../db/staff.js'
import {
  all,
  displayName,
  first,
  LOCK_PREFIX,
  selfNameFor,
  selfNameSql,
  selfSpellingNameSql,
  selfSpellingSql,
} from '../db/index.js'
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
  /** (1.19.0, bug cr-8-c16-regression-1) Only this login: the row a form names. Never typed. */
  login?: number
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
  self_name: string
  self_first_en: string
  self_last_en: string
}

/** The ids of the logins whose all-clients pause is live now: their lock rows, read by a range on
 *  the index attempt_subject (`lock|` < subject < `lock}`). */
export async function lockedLoginIds(db: D1Database, now: number): Promise<number[]> {
  const live = await all<{ id: number }>(
    db,
    `SELECT DISTINCT CAST(substr(subject, ?3) AS INTEGER) AS id FROM attempt
     WHERE kind = 'sign-in' AND subject > ?1 AND subject < ?2 AND at > ?4`,
    LOCK_PREFIX,
    `${LOCK_PREFIX.slice(0, -1)}}`,
    LOCK_PREFIX.length + 1,
    now - PAUSE_SECONDS,
  )
  return live.map((r) => r.id)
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
  // A removed login is in no list, count or export (Q11 (e)).
  const parts: string[] = [`NOT ${removedLogin('login')}`]
  if (f.role !== null) parts.push(`role = ${bind(f.role)}`)
  if (f.q !== '') {
    // (cr-8-sit4-functional-1) instr has no pattern limit (D1 refuses a LIKE pattern over 50
    // bytes) and no wildcard: `%`, `_` and `\` are matched as typed.
    const q = bind(f.q.toLowerCase())
    const columns = [
      'name_fa',
      'name_en',
      'sign_in',
      "coalesce(email, '')",
      selfNameSql('login.id'),
      // (bug cr-11-sit11-functional-1, BA-167) The name an English page shows.
      selfSpellingNameSql('login.id'),
    ]
    parts.push(`(${columns.map((c) => `instr(lower(${c}), ${q}) > 0`).join(' OR ')})`)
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
  if (f.login !== undefined) parts.push(`id = ${bind(f.login)}`)
  return { sql: `WHERE ${parts.join(' AND ')}`, values }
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
       SELECT c.*, d.title, ${selfNameSql('c.id')} AS self_name, ${selfSpellingSql('c.id')},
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

export function userRowVM(
  r: UserRow,
  lang: CoreLang,
  locked: ReadonlySet<number>,
  /** (1.27.9) The linked records by name, for the table; the export holds numbers only. */
  records?: LinkedRecordVM[],
): UserRowVM {
  return {
    ...(records === undefined ? {} : { linkedRecords: records }),
    id: r.id,
    name: displayName(r, lang),
    // (Q25) The name as typed, when `name` is the English spelling of the self record.
    typed:
      lang === 'en' && r.name_en === '' && selfNameFor(lang, r) !== r.self_name ? r.self_name : '',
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
      // (Q25) An export keeps the name as typed.
      r.typed === undefined || r.typed === '' ? r.name : r.typed,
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
