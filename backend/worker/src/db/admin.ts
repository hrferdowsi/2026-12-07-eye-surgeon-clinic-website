// Queries of the admin's pages (cr-8-T12; openapi.yaml /{plang}/staff/admin/,
// /{plang}/staff/admin/users/new/, /{plang}/staff/admin/users/{lid}/{op}/; R56, R81, BA-45).
import type { LinkedRecordVM, Relationship, PersonRef, Role } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all, first } from './run.js'
import { endSessionsStatements, removedLogin } from './staff.js'

export interface AdminRequestRow {
  id: number
  kind: 'general' | 'archive' | 'delete' | 'merge' | 'detail_change'
  status: 'open' | 'done' | 'declined'
  raised_by: number
  acting_admin: number | null
  patient_id: number | null
  other_patient_id: number | null
  reason: string
  proposed: string
  reply: string
  created_at: number
  /** 1: the patient asked for their information to be deleted (R103). */
  erase: 0 | 1
}

/** The open requests to the admin, oldest first, at most 50 (P15). */
export function openAdminRequests(db: D1Database): Promise<AdminRequestRow[]> {
  return all<AdminRequestRow>(
    db,
    `SELECT id, kind, status, raised_by, acting_admin, patient_id, other_patient_id, reason,
       proposed, reply, created_at, erase
     FROM admin_request WHERE status = 'open' ORDER BY created_at, id LIMIT 50`,
  )
}

export interface RequestEventRow {
  request_id: number
  action: string
  author: number
  acting_admin: number | null
  at: number
}

/** The events of the given requests, in time order. One read. */
export function eventsOfRequests(
  db: D1Database,
  ids: readonly number[],
): Promise<RequestEventRow[]> {
  return all<RequestEventRow>(
    db,
    `SELECT request_id, action, author, acting_admin, at FROM admin_request_event
     WHERE request_id IN (SELECT value FROM json_each(?1)) ORDER BY at, id`,
    JSON.stringify(ids),
  )
}

export interface PersonRow {
  id: number
  role: Role
  name_fa: string
  name_en: string
  sign_in: string
  title: 'doctor' | 'optometrist' | null
  /** The name of the login's self record and its English spelling; null without one. */
  self_first: string | null
  self_last: string | null
  self_first_en: string | null
  self_last_en: string | null
}

/** Logins by id, with a doctor login's title (AuthorVM, StaffRef). One read. */
export function loginsByIds(db: D1Database, ids: readonly number[]): Promise<PersonRow[]> {
  return all<PersonRow>(
    db,
    // A removed login has no sign-in to show: history lines name no account (Q11 (e)).
    `SELECT l.id, l.role, l.name_fa, l.name_en,
       CASE WHEN ${removedLogin('l')} THEN '' ELSE l.sign_in END AS sign_in, d.title,
       p.first_name AS self_first, p.last_name AS self_last,
       p.first_name_en AS self_first_en, p.last_name_en AS self_last_en
     FROM login l LEFT JOIN doctor d ON d.login_id = l.id
       LEFT JOIN login_patient lp ON lp.login_id = l.id AND lp.relationship = 'self'
       LEFT JOIN patient p ON p.id = lp.patient_id
     WHERE l.id IN (SELECT value FROM json_each(?1))`,
    JSON.stringify(ids),
  )
}

export interface PatientRefRow {
  id: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}

/** (cr-11-T175, Q25) Every PersonRef the Worker builds: the name as typed and the English
 *  spelling, '' when there is none. The page, or `nameFor`, chooses. */
export const personRefOf = (p: PatientRefRow): Required<PersonRef> => ({
  id: p.id,
  number: p.number,
  first: p.first_name,
  last: p.last_name,
  firstEn: p.first_name_en,
  lastEn: p.last_name_en,
})

/** Records by id (PersonRef), with their own number. One read. */
export function patientRefsByIds(db: D1Database, ids: readonly number[]): Promise<PatientRefRow[]> {
  return all<PatientRefRow>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.first_name_en, p.last_name_en,
       (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id AND n.alias_since IS NULL
        ORDER BY n.issued_at, n.rowid LIMIT 1) AS number
     FROM patient p WHERE p.id IN (SELECT value FROM json_each(?1)) AND p.deleted_at IS NULL`,
    JSON.stringify(ids),
  )
}

/** (1.27.9) The records linked to each of the given logins, by name, oldest link first; merged
 *  and deleted records are left out (UserRowVM.linkedRecords). One read. */
export async function linkedRecordsOf(
  db: D1Database,
  loginIds: readonly number[],
): Promise<Map<number, LinkedRecordVM[]>> {
  const rows = await all<PatientRefRow & { login_id: number; relationship: Relationship }>(
    db,
    `SELECT lp.login_id, lp.relationship, p.id, p.first_name, p.last_name, p.first_name_en,
       p.last_name_en,
       (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id AND n.alias_since IS NULL
        ORDER BY n.issued_at, n.rowid LIMIT 1) AS number
     FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
     WHERE lp.login_id IN (SELECT value FROM json_each(?1))
       AND p.merged_into IS NULL AND p.deleted_at IS NULL
     ORDER BY lp.id`,
    JSON.stringify(loginIds),
  )
  const out = new Map<number, LinkedRecordVM[]>()
  for (const r of rows) {
    const linked = out.get(r.login_id) ?? []
    linked.push({ ...personRefOf(r), relationship: r.relationship })
    out.set(r.login_id, linked)
  }
  return out
}

/** Active logins per role (AdminHomeVM.counts). */
export async function activeLoginsPerRole(db: D1Database): Promise<Record<Role, number>> {
  const rows = await all<{ role: Role; n: number }>(
    db,
    `SELECT role, count(*) AS n FROM login WHERE status = 'active' AND NOT ${removedLogin('login')}
     GROUP BY role`,
  )
  const out: Record<Role, number> = { admin: 0, doctor: 0, assistant: 0, patient: 0 }
  for (const r of rows) out[r.role] = r.n
  return out
}

export interface CalendarRow {
  id: number
  title: 'doctor' | 'optometrist'
  name_fa: string
  name_en: string
}

/** Calendars (doctor rows) that have no login yet (AdminNewUserVM). */
export function calendarsWithoutLogin(
  db: D1Database,
  now: number,
): Promise<(CalendarRow & { upcoming: number })[]> {
  // (cr-11, R56) With each calendar's upcoming bookings, in one statement.
  return all<CalendarRow & { upcoming: number }>(
    db,
    `SELECT d.id, d.title, d.name_fa, d.name_en,
       (SELECT count(*) FROM booking b WHERE b.doctor_id = d.id AND b.status = 'booked'
          AND b.starts_at >= ?1) AS upcoming
     FROM doctor d WHERE d.login_id IS NULL AND d.active = 1 ORDER BY d.id`,
    now,
  )
}

export function calendarWithoutLogin(db: D1Database, id: number): Promise<CalendarRow | null> {
  return first<CalendarRow>(
    db,
    'SELECT id, title, name_fa, name_en FROM doctor WHERE id = ?1 AND login_id IS NULL',
    id,
  )
}

/** R56: a doctor login's calendar: an existing one with no login, or a new one. For the batch
 *  that makes the login (`signIn`). */
export function calendarStatement(
  db: D1Database,
  row: {
    signIn: string
    doctor: number | null
    title: 'doctor' | 'optometrist'
    nameFa: string
    nameEn: string
    at: number
  },
): D1PreparedStatement {
  if (row.doctor !== null) {
    return db
      .prepare(
        `UPDATE doctor SET login_id = (SELECT id FROM login WHERE sign_in = ?1), title = ?3
         WHERE id = ?2 AND login_id IS NULL`,
      )
      .bind(row.signIn, row.doctor, row.title)
  }
  return db
    .prepare(
      `INSERT INTO doctor (login_id, title, name_fa, name_en, active, created_at)
       VALUES ((SELECT id FROM login WHERE sign_in = ?1), ?2, ?3, ?4, 1, ?5)`,
    )
    .bind(row.signIn, row.title, row.nameFa, row.nameEn, row.at)
}

/** R56, BA-45: disables a login, never the last active admin. One guarded statement; 0 when
 *  refused or already disabled. */
export function disableLoginStatement(db: D1Database, id: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE login SET status = 'disabled' WHERE id = ?1 AND status = 'active'
       AND (role <> 'admin'
         OR (SELECT count(*) FROM login WHERE role = 'admin' AND status = 'active') > 1)`,
    )
    .bind(id)
}

/** (cr-8-sit2-pen-02) Guarded: enabling an active login changes nothing. */
export function enableLoginStatement(db: D1Database, id: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE login SET status = 'active' WHERE id = ?1 AND status = 'disabled'
       AND NOT ${removedLogin('login')}`,
    )
    .bind(id)
}

/** R56: a disabled login's sessions end with it (only when the disable took effect). */
export function endSessionsIfDisabledStatements(
  db: D1Database,
  id: number,
  at: number,
): D1PreparedStatement[] {
  const where = "account_id = ?1 AND (SELECT status FROM login WHERE id = ?1) = 'disabled'"
  return endSessionsStatements(db, at, where, id)
}
