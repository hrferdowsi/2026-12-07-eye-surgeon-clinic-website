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
  | 'sign_in'
  | 'sign_in_wrong'
  | 'sign_in_locked'
  | 'sign_out'
  | 'password_change'
  // cr-8-T10: a staff record page read (P14 `open`), a record made, changed or verified.
  | 'open'
  | 'patient_create'
  | 'patient_edit'
  | 'patient_verify'
  // cr-8-T11: links, one-time passwords, people added by a patient login.
  | 'link_add'
  | 'link_remove'
  | 'login_create'
  | 'otp_issue'
  // cr-8-T12: self sign-up; staff logins by the admin.
  | 'sign_up'
  | 'login_disable'
  | 'login_enable'
  // cr-8-T18: check-in (R70), a booking linked to a record, a visit state set.
  | 'visit_check_in'
  | 'visit_link'
  // (cr-11-T113, Q23) The link of a visit changed or removed.
  | 'booking_relink'
  | 'booking_unlink'
  | 'visit_state'
  // cr-8-T23: a patient cancels a visit (R72); a patient asks to change details (R82).
  | 'booking_cancel'
  | 'change_request'
  // cr-8-T16: the admin starts and ends acting as another user (R58, P13).
  | 'act_start'
  | 'act_end'
  // (cr-11-T34, Q12) Another login's profile opened.
  | 'profile_open'
  // (cr-11-T78, Q17) A login reached the limit of the plain searches.
  | 'search_limit'
  // (cr-11-T77, Q15) The limit of the look-up that suggests.
  | 'suggest_limit'
  // cr-8-T17b: a booking moved to another doctor at the same time (R68).
  | 'booking_move'
  // cr-8-sit3-pen-01 (openapi 1.11.0 P13, P14): every staff write on the calendar and requests,
  // so a write made while acting is traceable to the admin.
  // cr-8-T24 also writes booking_create from the portal (R67, R72), one line per person.
  | 'booking_create'
  | 'booking_edit'
  | 'booking_delete'
  | 'booking_confirm'
  | 'closure_create'
  | 'closure_reopen'
  // (cr-11-T108, Q21) A day opened for one calendar or several, and an opening removed.
  | 'opening_create'
  | 'opening_delete'
  | 'hours_set'
  | 'request_mark'
  // (1.12.0, change request request-edit-delete-audit) a request corrected or deleted by staff.
  | 'request_edit'
  | 'request_delete'
  // cr-8-T25: a payment recorded or corrected (R79), a fee set or cleared (R80).
  | 'payment_record'
  | 'payment_correct'
  | 'fee_set'
  | 'fee_clear'
  // cr-8-T26: a note written, edited, withdrawn, shared or unshared (R73 to R75, R78).
  | 'note_create'
  | 'note_edit'
  | 'note_withdraw'
  | 'note_share'
  | 'note_unshare'
  // cr-8-T38: the users table exported (R84, R88); fields name the filters used.
  | 'users_export'
  // cr-8-T33: a request to the admin raised (fields: its kind) or decided (fields: the decision
  // and the record's columns a done detail change wrote) (R81, R82).
  | 'admin_request_raise'
  | 'admin_request_decide'
  // cr-8-T31: a staff message sent, edited or withdrawn (fields: the table), a message written in
  // a record's conversation (R75 to R77).
  | 'message_send'
  | 'message_edit'
  | 'message_withdraw'
  | 'talk_write'
  // cr-8-T39 part 1: a patient's satisfaction answer stored (R96); no fields, never the answer.
  | 'satisfaction_answer'
  // cr-8-T32: a pathway stage set (fields: stage) or the next step set or cleared (next_step).
  | 'pathway_set'
  // cr-8-T34: records merged (one line on each record; fields: details taken from the merged
  // one), archived, restored or (change request admin-delete-tombstone) deleted by the admin
  // (R63, R64).
  | 'patient_merge'
  | 'patient_archive'
  | 'patient_restore'
  | 'patient_delete'
  // cr-11-T44: the patient's information deleted because they asked (R103).
  | 'patient_erase'
  // cr-11-T45: the admin opened a sealed record (R103).
  | 'sealed_open'

export interface AuditCtx {
  db: D1Database
  now: number
  /** The session that acts; null on sign-in, where `target.actor` names the login. */
  session: PortalSession | null
}

export interface AuditTarget {
  /** Without a session: the login that acted, or null when the sign-in named none. */
  actor?: number | null
  /** (cr-11, bug cr-11-sit5-pen-01; P14) A line about a visit gives the booking, and the record is
   *  the one it has when the line is written, not the one an earlier read found. */
  patient?: number | { number: string } | { booking: number } | null
  login?: number | { signIn: string } | null
  /** Names of the fields changed (lower case and `_`), never their values. */
  fields?: readonly string[]
  /** (cr-11-T108, Q21) The days, hours and calendar a calendar action was on, after `fields`:
   *  `day=`, `from=`, `to=`, `hours=`, `<weekday>=`, `doctor=`, `slot_minutes=` or `office`. */
  about?: readonly string[]
  /** Only when the statement before it in the batch changed one row (a guarded change). */
  afterChange?: boolean
  /** (cr-8-T24) Only when the statement before it changed exactly this many rows. */
  afterRows?: number
}

const FIELD_NAME = /^[a-z][a-z_]{0,39}$/
/** Dates, times and doctor ids only: nothing that names a person or was typed as words. */
const ABOUT =
  /^(office|(day|from|to)=\d{4}-\d{2}-\d{2}|(hours|sat|sun|mon|tue|wed|thu|fri)=\d{2}:\d{2}-\d{2}:\d{2}|(doctor|slot_minutes)=\d{1,16})$/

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
  const about = target.about ?? []
  for (const token of about) {
    if (!ABOUT.test(token)) throw new Error('audit: a day, time or calendar was expected')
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
    fields: [...fields, ...about].join(','),
    afterChange: target.afterChange === true,
    ...(target.afterRows === undefined ? {} : { afterRows: target.afterRows }),
  })
}
