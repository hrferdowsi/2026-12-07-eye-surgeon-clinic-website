// The one insert on `audit` (R88, D37; openapi.yaml P14). Append-only: no statement here or
// anywhere in the Worker updates or deletes it, and the migration's triggers abort any that would.
import type { D1Database, D1PreparedStatement } from '../bindings.js'

export interface AuditRow {
  at: number
  /** The login that acted (the acted-as login while acting), or null for an unknown sign-in. */
  actor: number | null
  actingAdmin: number | null
  action: string
  /** A record id, (cr-8-T10) the number of a record made earlier in the same batch, or (bug
   *  cr-11-sit5-pen-01) a visit, whose record is read as the line is written. */
  patient: number | { number: string } | { booking: number } | null
  /** A login id, or (cr-8-T11) the sign-in of a login made earlier in the same batch. */
  targetLogin: number | { signIn: string } | null
  /** Names of the fields changed, comma-separated; never values. */
  fields: string
  /** (cr-8-T18) Written only when the statement before it in the batch changed one row, so a
   *  guarded change that was refused leaves no line. */
  afterChange?: boolean
  /** (cr-8-T24) Written only when the statement before it changed exactly this many rows (one
   *  insert of several bookings, all or none). */
  afterRows?: number
}

function guardOf(row: AuditRow): string {
  if (row.afterRows !== undefined) {
    if (!Number.isInteger(row.afterRows) || row.afterRows < 1) throw new Error('audit: afterRows')
    return ` WHERE changes() = ${String(row.afterRows)}`
  }
  return row.afterChange === true ? ' WHERE changes() = 1' : ''
}

/** The insert, bound, for the caller's batch(). */
function patientOf(patient: AuditRow['patient']): { sql: string; bind: number | string | null } {
  if (patient === null || typeof patient !== 'object') return { sql: '?5', bind: patient }
  return 'booking' in patient
    ? { sql: '(SELECT patient_id FROM booking WHERE id = ?5)', bind: patient.booking }
    : { sql: '(SELECT patient_id FROM issued_number WHERE number = ?5)', bind: patient.number }
}

export function auditStatement(db: D1Database, row: AuditRow): D1PreparedStatement {
  const patient = patientOf(row.patient)
  const login =
    row.targetLogin !== null && typeof row.targetLogin === 'object'
      ? '(SELECT id FROM login WHERE sign_in = ?6)'
      : '?6'
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       SELECT ?1, ?2, ?3, ?4, ${patient.sql}, ${login}, ?7${guardOf(row)}`,
    )
    .bind(
      row.at,
      row.actor,
      row.actingAdmin,
      row.action,
      patient.bind,
      row.targetLogin !== null && typeof row.targetLogin === 'object'
        ? row.targetLogin.signIn
        : row.targetLogin,
      row.fields,
    )
}

/** (change request act-reason-audit; migration 0004) The acting reason, kept with the `act_start`
 *  line written just before it in the same batch: written only when that line was. */
export function actReasonStatement(db: D1Database, reason: string): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO act_reason (audit_id, reason) SELECT last_insert_rowid(), ?1 WHERE changes() = 1',
    )
    .bind(reason)
}

/** (cr-11, Q17) The line that says a login reached the search limit: at most one a minute, and
 *  nothing that was typed. */
export function searchLimitStatement(
  db: D1Database,
  at: number,
  actor: number,
  actingAdmin: number | null,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       SELECT ?1, ?2, ?3, 'search_limit', NULL, NULL, ''
       WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action = 'search_limit' AND at > ?1 - 60
         AND actor = ?2)`,
    )
    .bind(at, actor, actingAdmin)
}
