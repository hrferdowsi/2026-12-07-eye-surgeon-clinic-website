// The audit log view (cr-8-T38; R88, BA-79, R58; openapi.yaml /{plang}/staff/admin/audit/,
// /page/{n}/; P14, P15; change request act-reason-audit). Newest first, 50 a page, filtered by
// who (a sign-in or email: the lines it wrote, or wrote as an acting admin), action, a patient
// number and Tehran dates. Read only: nothing here writes `audit` or `act_reason`. (BA-55,
// migration 0013) A line shows the number of the record it was written about, a merged one too.
import {
  cleanText,
  normaliseDigits,
  normalisePatientNumber,
  one,
  signInKind,
  toInstant,
  type AuditRowVM,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type SiteConfig,
  type StaffRef,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { isRemovedLogin, removedLogin } from '../db/erase.js'
import { all, doctors, first, loginBySignIn, loginsByIds, type PersonRow } from '../db/index.js'
import { doctorRef } from '../diary/doctors.js'
import { dateRange } from './filter.js'

export const AUDIT_PER_PAGE = 50

export interface AuditFilter {
  /** The login typed, resolved; null: anyone. `missing`: typed but no such login (no rows). */
  login: number | 'missing' | null
  action: string | null
  /** A patient number; matched through issued_number to the record it was issued to, so a
   *  merged record's old number finds the merged record's lines (migration 0013). */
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
  // (1.12.0) Every filter field sent is refilled. `action` is only ever a bound value: an unknown
  // one matches nothing.
  const dates = dateRange(body, lang)
  const values: FormValues = { login: loginText, action, patient_no: patientText, ...dates.values }
  const errors: FieldError[] = []
  const patientNo = patientText === '' ? null : normalisePatientNumber(patientText)
  if (patientText !== '' && patientNo === null)
    errors.push({ field: 'patient_no', code: 'invalid' })
  errors.push(...dates.errors)
  if (errors.length > 0) return { ok: false, values, errors }
  let login: AuditFilter['login'] = null
  if (loginText !== '') {
    const found = await loginBySignIn(db, signInKind(loginText))
    login = found === null || isRemovedLogin(found) ? 'missing' : found.id
  }
  return {
    ok: true,
    filter: {
      login,
      action: action || null,
      patientNo,
      from: dates.range.from,
      to: dates.range.to,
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
  /** (cr-11-T45, R103) On a `patient_erase` line: how the deletion was asked. */
  asked_by: string | null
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
    // (Migration 0013, bug cr-8-sit11-functional-4, BA-55) The record the number was issued to:
    // a merged record's old number finds the lines written about the merged record.
    parts.push(
      `a.patient_id = (SELECT coalesce(first_patient_id, patient_id) FROM issued_number
         WHERE number = ${bind(f.patientNo)})`,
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
  // (cr-8-sit4-performance-2, fix 1) The page's lines are chosen first, then given their reason,
  // number and target. With the action filter they are read in order from audit_action
  // (action, at): about the 50 shown, not every line of that action. (Bug
  // cr-8-sit11-performance-1) With dates, too: read in order from audit_at, not sorted.
  const order =
    f.action === null && f.from === null && f.to === null ? 'a.id DESC' : 'a.at DESC, a.id DESC'
  const [lines, count] = await Promise.all([
    all<AuditLine>(
      db,
      `WITH chosen AS MATERIALIZED (
         SELECT a.id FROM audit a ${where.sql}
         ORDER BY ${order} LIMIT ${String(AUDIT_PER_PAGE)} OFFSET ${String((page - 1) * AUDIT_PER_PAGE)}
       )
       SELECT a.id, a.at, a.actor, a.acting_admin, a.action, a.patient_id, a.fields, r.reason,
         (SELECT n.number FROM issued_number n
            WHERE coalesce(n.first_patient_id, n.patient_id) = a.patient_id
            ORDER BY n.alias_since IS NOT NULL, n.issued_at, n.number LIMIT 1) AS number,
         (SELECT sign_in FROM login WHERE id = a.target_login AND NOT ${removedLogin('login')})
           AS target,
         (SELECT asked_by FROM patient_erasure
            WHERE a.action = 'patient_erase' AND patient_id = a.patient_id) AS asked_by
       FROM chosen c JOIN audit a ON a.id = c.id LEFT JOIN act_reason r ON r.audit_id = a.id
       ORDER BY ${order}`,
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
      // R103: the erase line holds no field; how it was asked is on the erasure's own row.
      fields: [
        ...(l.fields === '' ? [] : l.fields.split(',')),
        ...(l.asked_by === null ? [] : [`asked_by=${l.asked_by}`]),
      ],
      reason: l.action === 'act_start' ? l.reason : null,
    }
  })
}

/** (1.27.7) AdminAuditVM.doctors: the doctors named by `doctor=<id>` in the rows. A doctor's id is
 *  a calendar's, not a login's, so the page cannot read it from the rows' people. */
export async function auditDoctors(
  db: D1Database,
  config: SiteConfig,
  rows: readonly AuditRowVM[],
  lang: CoreLang,
): Promise<StaffRef[]> {
  const named = new Set(
    rows.flatMap((r) =>
      r.fields.flatMap((f) => (f.startsWith('doctor=') ? [Number(f.slice(7))] : [])),
    ),
  )
  if (named.size === 0) return []
  return (await doctors(db)).filter((d) => named.has(d.id)).map((d) => doctorRef(config, d, lang))
}
