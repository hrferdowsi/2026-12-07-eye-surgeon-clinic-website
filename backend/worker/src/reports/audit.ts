// The audit log view (cr-8-T38; R88, BA-79, R58; openapi.yaml /{plang}/staff/admin/audit/,
// /page/{n}/; P14, P15; change request act-reason-audit). Newest first, 50 a page, filtered by
// who (a sign-in or email: the lines it wrote, or wrote as an acting admin), action, a patient
// number and Tehran dates. Read only: nothing here writes `audit` or `act_reason`.
import {
  cleanText,
  normaliseDigits,
  normalisePatientNumber,
  one,
  readDate,
  signInKind,
  toInstant,
  type AuditRowVM,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type StaffRef,
  instantOf,
} from '@clinic/shared/core'
import { addDays, seconds } from '@clinic/backend/pure'
import type { D1Database } from '../bindings.js'
import { all, first, loginBySignIn, loginsByIds, type PersonRow } from '../db/index.js'

export const AUDIT_PER_PAGE = 50

export interface AuditFilter {
  /** The login typed, resolved; null: anyone. `missing`: typed but no such login (no rows). */
  login: number | 'missing' | null
  action: string | null
  /** A patient number; matched through issued_number (an alias after a merge included). */
  patientNo: string | null
  /** UTC seconds: from the start of `from`, before the start of the day after `to`. */
  from: number | null
  to: number | null
}

export const NO_AUDIT_FILTER: AuditFilter = {
  login: null,
  action: null,
  patientNo: null,
  from: null,
  to: null,
}

/** The filter POST: dates read as Jalali on a Persian page, Gregorian on an English one (P16). */
export async function auditFilterForm(
  db: D1Database,
  body: FormBody,
  lang: CoreLang,
): Promise<
  | { ok: true; filter: AuditFilter; values: FormValues }
  | { ok: false; values: FormValues; errors: FieldError[] }
> {
  const loginText = cleanText(normaliseDigits(one(body, 'login')))
  const action = cleanText(one(body, 'action'))
  const patientText = cleanText(one(body, 'patient_no'))
  // FieldName has no `action` or date-part names (change request audit-filter-fields): those
  // values are not refilled. `action` is only ever a bound value: an unknown one matches nothing.
  const values: FormValues = { login: loginText, patient_no: patientText }
  const errors: FieldError[] = []
  const patientNo = patientText === '' ? null : normalisePatientNumber(patientText)
  if (patientText !== '' && patientNo === null)
    errors.push({ field: 'patient_no', code: 'invalid' })
  const dates = (['from', 'to'] as const).map((side) => {
    const read = readDate(
      {
        year: one(body, `${side}_year`),
        month: one(body, `${side}_month`),
        day: one(body, `${side}_day`),
      },
      lang,
    )
    if (!read.ok && !read.empty) errors.push({ field: side, code: 'invalid' })
    if (!read.ok) return null
    return seconds(instantOf(side === 'from' ? read.date : addDays(read.date, 1)))
  })
  if (errors.length > 0) return { ok: false, values, errors }
  let login: AuditFilter['login'] = null
  if (loginText !== '') {
    const found = await loginBySignIn(db, signInKind(loginText))
    login = found === null ? 'missing' : found.id
  }
  return {
    ok: true,
    filter: {
      login,
      action: action || null,
      patientNo,
      from: dates[0] ?? null,
      to: dates[1] ?? null,
    },
    values,
  }
}

interface AuditLine {
  id: number
  at: number
  actor: number | null
  acting_admin: number | null
  action: string
  patient_id: number | null
  fields: string
  reason: string | null
  number: string | null
  target: string | null
}

function whereOf(f: AuditFilter): { sql: string; values: (string | number)[] } {
  const values: (string | number)[] = []
  const bind = (v: string | number) => {
    values.push(v)
    return `?${String(values.length)}`
  }
  const parts: string[] = []
  if (f.login === 'missing') parts.push('0')
  else if (f.login !== null) {
    const id = bind(f.login)
    parts.push(`(a.actor = ${id} OR a.acting_admin = ${id})`)
  }
  if (f.action !== null) parts.push(`a.action = ${bind(f.action)}`)
  if (f.patientNo !== null) {
    parts.push(
      `a.patient_id = (SELECT patient_id FROM issued_number WHERE number = ${bind(f.patientNo)})`,
    )
  }
  if (f.from !== null) parts.push(`a.at >= ${bind(f.from)}`)
  if (f.to !== null) parts.push(`a.at < ${bind(f.to)}`)
  return { sql: parts.length === 0 ? '' : `WHERE ${parts.join(' AND ')}`, values }
}

/** One page of lines, newest first, with the reason of an act_start line, and the total. */
export async function auditPage(
  db: D1Database,
  f: AuditFilter,
  page: number,
): Promise<{ lines: AuditLine[]; total: number }> {
  const where = whereOf(f)
  const [lines, count] = await Promise.all([
    all<AuditLine>(
      db,
      `SELECT a.id, a.at, a.actor, a.acting_admin, a.action, a.patient_id, a.fields, r.reason,
         (SELECT n.number FROM issued_number n WHERE n.patient_id = a.patient_id
            ORDER BY n.issued_at, n.number LIMIT 1) AS number,
         (SELECT sign_in FROM login WHERE id = a.target_login) AS target
       FROM audit a LEFT JOIN act_reason r ON r.audit_id = a.id
       ${where.sql}
       ORDER BY a.id DESC LIMIT ${String(AUDIT_PER_PAGE)} OFFSET ${String((page - 1) * AUDIT_PER_PAGE)}`,
      ...where.values,
    ),
    first<{ n: number }>(db, `SELECT count(*) AS n FROM audit a ${where.sql}`, ...where.values),
  ])
  return { lines, total: count?.n ?? 0 }
}

const instant = (s: number) => toInstant(new Date(s * 1000))

type Who = StaffRef | { id: number; patient: true; name: string }

function whoOf(people: ReadonlyMap<number, PersonRow>, lang: CoreLang, id: number): Who {
  const p = people.get(id)
  const name = p === undefined ? '' : (lang === 'fa' ? p.name_fa : p.name_en) || p.sign_in
  if (p === undefined || p.role === 'patient') return { id, patient: true, name }
  return { id, name, role: p.role, title: p.title }
}

/** The view rows: who acted, and "[admin] as [user]" through `actingAdmin` (R58). One read for
 *  the people of the page. */
export async function auditRowsVM(
  db: D1Database,
  lines: readonly AuditLine[],
  lang: CoreLang,
): Promise<AuditRowVM[]> {
  const ids = new Set<number>()
  for (const l of lines) {
    if (l.actor !== null) ids.add(l.actor)
    if (l.acting_admin !== null) ids.add(l.acting_admin)
  }
  const people = new Map(
    (ids.size === 0 ? [] : await loginsByIds(db, [...ids])).map((p) => [p.id, p]),
  )
  return lines.map((l) => {
    const admin = l.acting_admin === null ? null : whoOf(people, lang, l.acting_admin)
    return {
      at: instant(l.at),
      actor: l.actor === null ? null : whoOf(people, lang, l.actor),
      actingAdmin: admin === null || 'patient' in admin ? null : admin,
      action: l.action,
      patient: l.number,
      targetLogin: l.target,
      fields: l.fields === '' ? [] : l.fields.split(','),
      reason: l.action === 'act_start' ? l.reason : null,
    }
  })
}
