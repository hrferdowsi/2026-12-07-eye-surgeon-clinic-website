// The one insert on `audit` (R88, D37; openapi.yaml P14). Append-only: no statement here or
// anywhere in the Worker updates or deletes it, and the migration's triggers abort any that would.
import type { D1Database, D1PreparedStatement } from '../bindings.js'

export interface AuditRow {
  at: number
  /** The login that acted (the acted-as login while acting), or null for an unknown sign-in. */
  actor: number | null
  actingAdmin: number | null
  action: string
  patient: number | null
  targetLogin: number | null
  /** Names of the fields changed, comma-separated; never values. */
  fields: string
}

/** The insert, bound, for the caller's batch(). */
export function auditStatement(db: D1Database, row: AuditRow): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(row.at, row.actor, row.actingAdmin, row.action, row.patient, row.targetLogin, row.fields)
}
