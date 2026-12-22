// audit(ctx, action, target) (cr-8-T5; R88; openapi.yaml P13 and P14; architecture 3.9 and D37;
// standards 13g "Audit"). It returns the line's insert for the caller's batch(), so the line and
// the change it records are written together or not at all. A line holds who acted (the acted-as
// login and the admin while acting, R58), the action, the record and login it concerns and the
// names of the fields changed: never a value, a password, a phone or an email.
import type { PortalSession } from './auth/sessions.js'
import type { D1Database, D1PreparedStatement } from './bindings.js'
import { auditStatement } from './db/index.js'

/** The actions written so far; later tasks add theirs (P14). */
export type AuditAction =
  'sign_in' | 'sign_in_wrong' | 'sign_in_locked' | 'sign_out' | 'password_change'

export interface AuditCtx {
  db: D1Database
  now: number
  /** The session that acts; null on sign-in, where `target.actor` names the login. */
  session: PortalSession | null
}

export interface AuditTarget {
  /** Without a session: the login that acted, or null when the sign-in named none. */
  actor?: number | null
  patient?: number | null
  login?: number | null
  /** Names of the fields changed (lower case and `_`), never their values. */
  fields?: readonly string[]
}

const FIELD_NAME = /^[a-z][a-z_]{0,39}$/

export function audit(
  ctx: AuditCtx,
  action: AuditAction,
  target: AuditTarget = {},
): D1PreparedStatement {
  const fields = target.fields ?? []
  for (const name of fields) {
    // A value in place of a name would put personal data in the log; refuse it loudly.
    if (!FIELD_NAME.test(name)) throw new Error('audit: a field name was expected')
  }
  const s = ctx.session
  const actor = s === null ? (target.actor ?? null) : (s.actingAs ?? s.loginId)
  const actingAdmin = s !== null && s.actingAs !== null ? s.loginId : null
  return auditStatement(ctx.db, {
    at: ctx.now,
    actor,
    actingAdmin,
    action,
    patient: target.patient ?? null,
    targetLogin: target.login ?? null,
    fields: fields.join(','),
  })
}
