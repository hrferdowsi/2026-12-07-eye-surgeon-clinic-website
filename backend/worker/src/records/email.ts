// One email for a patient and their own account (cr-11-T67; openapi.yaml Q13; R104, R105,
// BA-114). The record's own (`self`) patient login and the record share one address. Where the two
// meet (a) is `selfLinkEmailStatements` of ./links.ts; a changed record email (b), "use this for
// both" and "add" (c) are here. An address another login holds stays on the record only (d), and
// that test is inside every write of `login.email`, so two requests cannot both take it. Staff
// logins are outside the rule. No password, session or sign-in number changes.
import { recordOpen } from '../db/live.js'
import { NOT_ARRIVED } from '../db/visits.js'
import { audit, type AuditCtx } from '../audit.js'
import type { D1PreparedStatement, D1Database } from '../bindings.js'
import { all, first, removedLogin } from '../db/index.js'

export interface OwnLogin {
  id: number
  email: string | null
  /** Another login, of any role, holds `wanted`. */
  held: number
}

const SELF = `FROM login_patient lp JOIN login l ON l.id = lp.login_id
  WHERE lp.patient_id = ?1 AND lp.relationship = 'self' AND l.role = 'patient'`

/** The record's own login and whether `wanted` is another login's; null without one. */
export function ownLogin(
  db: D1Database,
  patient: number,
  wanted: string,
): Promise<OwnLogin | null> {
  return first<OwnLogin>(
    db,
    `SELECT l.id, l.email, EXISTS (SELECT 1 FROM login o WHERE o.email = ?2 AND o.id <> l.id) AS held
     ${SELF} ORDER BY lp.id LIMIT 1`,
    patient,
    wanted,
  )
}

/** The logins with a `self` link to any of these records, the first record's first. */
export async function ownLoginIds(db: D1Database, patients: readonly number[]): Promise<number[]> {
  const found = await Promise.all(
    patients.map((p) => all<{ id: number }>(db, `SELECT l.id ${SELF} ORDER BY lp.id`, p)),
  )
  return [...new Set(found.flat().map((r) => r.id))]
}

/** The login takes the record's email, an empty one included, unless another login holds it. */
const TAKE = `UPDATE login SET email = (SELECT nullif(email, '') FROM patient WHERE id = ?2)
  WHERE id = ?1 AND NOT ${removedLogin('login')}
    AND email IS NOT (SELECT nullif(email, '') FROM patient WHERE id = ?2)
    AND NOT EXISTS (SELECT 1 FROM login o WHERE o.id <> ?1
      AND o.email = (SELECT nullif(email, '') FROM patient WHERE id = ?2))`

const loginLine = (ctx: AuditCtx, patient: number, login: number): D1PreparedStatement =>
  audit(ctx, 'patient_edit', { patient, login, fields: ['email'], afterChange: true })

/** (cr-11-T69) True while the booking `?3` can still be linked to `record`: the guard of the link
 *  statement (db/visits.ts). A write that carries it stands **before** that statement in its batch,
 *  so it happens exactly when the link does. */
export const linkableVisit = (record: string, relink = false): string =>
  `EXISTS (SELECT 1 FROM booking WHERE id = ?3 AND status = 'booked' AND ${
    // (cr-11-T113) A changed link: still linked to the record ?4, and not seen.
    relink
      ? `patient_id = ?4 AND coalesce(visit_state, '') <> 'seen' AND ${recordOpen('patient_id')}`
      : `patient_id IS NULL AND ${NOT_ARRIVED}`
  })
   AND EXISTS (SELECT 1 FROM patient WHERE id = ${record} AND archived_at IS NULL
     AND merged_into IS NULL AND deleted_at IS NULL)`

/** (b) For the batch of a change of the record's email, **straight after** the statement that
 *  wrote the record: it runs only when that one changed its row. */
export function emailChangedStatements(
  ctx: AuditCtx,
  patient: number,
  login: number,
): [D1PreparedStatement, D1PreparedStatement] {
  return [
    ctx.db.prepare(`${TAKE} AND changes() = 1`).bind(login, patient),
    loginLine(ctx, patient, login),
  ]
}

/** (c) `both`: the record and its own login take `email`. It must still be the address of one of
 *  the two, and no other login's: tested in the first write, and the second follows the record. */
export function settleEmailStatements(
  ctx: AuditCtx,
  patient: number,
  login: number,
  email: string,
): D1PreparedStatement[] {
  return [
    ctx.db
      .prepare(
        `UPDATE patient SET email = ?3
         WHERE id = ?2 AND merged_into IS NULL AND deleted_at IS NULL AND email IS NOT ?3
           AND EXISTS (SELECT 1 FROM login WHERE id = ?1 AND email = ?3)
           AND NOT EXISTS (SELECT 1 FROM login o WHERE o.id <> ?1 AND o.email = ?3)`,
      )
      .bind(login, patient, email),
    audit(ctx, 'patient_edit', { patient, fields: ['email'], afterChange: true }),
    ctx.db
      .prepare(`${TAKE} AND (SELECT email FROM patient WHERE id = ?2) = ?3`)
      .bind(login, patient, email),
    loginLine(ctx, patient, login),
  ]
}

/** (c) `add`, first half: the address goes on a record that has none. The caller puts the meeting
 *  statements (Q13 a) after it. With `visit` (cr-11-T69) it is the record a booking is being linked
 *  to at check-in: it writes only while that link can still be made. */
export function addEmailStatements(
  ctx: AuditCtx,
  patient: number,
  email: string,
  visit: number | null = null,
  /** (cr-11-T113) The record the visit is linked to now, when the link is being changed. */
  from: number | null = null,
): [D1PreparedStatement, D1PreparedStatement] {
  return [
    ctx.db
      .prepare(
        `UPDATE patient SET email = ?2
         WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND coalesce(email, '') = ''
         ${visit === null ? '' : `AND ${linkableVisit('?1', from !== null)}`}`,
      )
      .bind(patient, email, ...(visit === null ? [] : [visit, ...(from === null ? [] : [from])])),
    audit(ctx, 'patient_edit', { patient, fields: ['email'], afterChange: true }),
  ]
}
