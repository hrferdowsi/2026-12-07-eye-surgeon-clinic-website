// The surgical pathway, follow-ups and the next step on the server (cr-8-T32; R93 to R95; BA-84
// to BA-86; openapi.yaml /{plang}/staff/patients/{pid}/path/, .../path/next-step/,
// /{plang}/staff/follow-ups/). Each change is one batch: the dated pathway_event, the record's
// stage, the follow-ups and the audit line. Follow-up dates are computed in SQL from the Tehran
// date given, so the rows of one change are written by one statement whatever their number.
import type { PathwayStage, TehranDate } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all } from '../db/index.js'

export interface PathwayEventRow {
  id: number
  stage: PathwayStage
  surgery_date: TehranDate | null
  place_key: string | null
  procedure: string
  at: number
  author: number
  acting_admin: number | null
}

export interface FollowUpRow {
  id: number
  patient_id: number
  kind: 'post_op' | 'requested'
  due_on: TehranDate
  note: string
  booking_id: number | null
  starts_at: number | null
  doctor_id: number | null
  /** `post_op`: the date of the operation it was proposed after, else null. */
  operated_on: TehranDate | null
}

export interface PathwayWriter {
  at: number
  author: number
  actingAdmin: number | null
}

/** (1.20.0, DS-90) The check-ups that have a name: days from the operation. */
const INTERVALS = [
  [1, 'day_1'],
  [7, 'week_1'],
  [30, 'month_1'],
  [90, 'month_3'],
] as const

/** Which check-up a follow-up due on `dueOn` is, counted from the operation; null for none. */
export function intervalOf(operatedOn: TehranDate | null, dueOn: TehranDate) {
  if (operatedOn === null) return null
  const days = (Date.parse(dueOn) - Date.parse(operatedOn)) / 86_400_000
  return INTERVALS.find(([n]) => n === days)?.[1] ?? null
}

/** R93: the record's stage changes, newest first (at most 50, P15). */
export function pathwayEvents(db: D1Database, patientId: number): Promise<PathwayEventRow[]> {
  return all<PathwayEventRow>(
    db,
    `SELECT id, stage, surgery_date, place_key, procedure, at, author, acting_admin
     FROM pathway_event WHERE patient_id = ?1 ORDER BY at DESC, id DESC LIMIT 50`,
    patientId,
  )
}

const FOLLOW_UP = `SELECT f.id, f.patient_id, f.kind, f.due_on, f.note, f.booking_id,
  b.starts_at, b.doctor_id,
  CASE WHEN f.kind = 'post_op' THEN (SELECT e.surgery_date FROM pathway_event e
    WHERE e.patient_id = f.patient_id AND e.stage = 'operated' AND e.at <= f.created_at
    ORDER BY e.at DESC, e.id DESC LIMIT 1) END AS operated_on
  FROM follow_up f LEFT JOIN booking b ON b.id = f.booking_id AND b.status = 'booked'`

/** R94, R95: the record's follow-ups not cleared, soonest first (at most 50). */
export function followUpsOf(db: D1Database, patientId: number): Promise<FollowUpRow[]> {
  return all<FollowUpRow>(
    db,
    `${FOLLOW_UP} WHERE f.patient_id = ?1 AND f.cleared_at IS NULL
     ORDER BY f.due_on, f.id LIMIT 50`,
    patientId,
  )
}

/** R94, BA-85: follow-ups due by `until` with no booking (overdue ones too), and those booked
 *  that are due from `today` on, on live records, soonest first, at most 50 (P15). (Bug
 *  cr-8-sit9-performance-1) Read in due order from follow_up_open_due (migration 0011), stopping
 *  at 50; the `+` keeps the planner from an OR over follow_up_due, which reads every row due. */
export function followUpsDue(
  db: D1Database,
  today: TehranDate,
  until: TehranDate,
): Promise<FollowUpRow[]> {
  return all<FollowUpRow>(
    db,
    `${FOLLOW_UP} JOIN patient p ON p.id = f.patient_id
     WHERE f.cleared_at IS NULL AND f.due_on <= ?2
       AND (+f.booking_id IS NULL OR f.due_on >= ?1)
       AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL
     ORDER BY f.due_on, f.id LIMIT 50`,
    today,
    until,
  )
}

/** R93: a stage change; the record's stage follows. At `operated` (R94) the open, unbooked
 *  follow-ups after an earlier operation are cleared and one is proposed per configured interval
 *  from the operation date. For one batch with the audit line last. */
export function pathwayStatements(
  db: D1Database,
  patientId: number,
  change: {
    stage: PathwayStage
    date: TehranDate | null
    place: string | null
    procedure: string
  },
  w: PathwayWriter,
  followUpDays: readonly number[],
): D1PreparedStatement[] {
  const statements = [
    db
      .prepare(
        `INSERT INTO pathway_event (patient_id, stage, surgery_date, place_key, procedure, at,
           author, acting_admin)
         SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM patient
         WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND archived_at IS NULL`,
      )
      .bind(
        patientId,
        change.stage,
        change.date,
        change.place,
        change.procedure,
        w.at,
        w.author,
        w.actingAdmin,
      ),
    db
      .prepare(
        `UPDATE patient SET pathway_stage = ?2
         WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND archived_at IS NULL`,
      )
      .bind(patientId, change.stage),
  ]
  if (change.stage === 'operated' && change.date !== null) {
    statements.push(
      db
        .prepare(
          `UPDATE follow_up SET cleared_at = ?2 WHERE patient_id = ?1 AND kind = 'post_op'
             AND booking_id IS NULL AND cleared_at IS NULL`,
        )
        .bind(patientId, w.at),
      db
        .prepare(
          `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by, acting_admin)
           SELECT ?1, 'post_op', date(?2, '+' || j.value || ' days'), ?3, ?4, ?5
           FROM json_each(?6) j WHERE EXISTS (SELECT 1 FROM patient WHERE id = ?1
             AND merged_into IS NULL AND deleted_at IS NULL AND archived_at IS NULL)`,
        )
        .bind(patientId, change.date, w.at, w.author, w.actingAdmin, JSON.stringify(followUpDays)),
    )
  }
  return statements
}

/** R95: the doctor's next check-up: the open requested one (not booked) is cleared, and with a
 *  date a new one is written. For one batch with the audit line last. */
export function nextStepStatements(
  db: D1Database,
  patientId: number,
  set: { dueOn: TehranDate; note: string } | null,
  w: PathwayWriter,
): D1PreparedStatement[] {
  const statements = [
    db
      .prepare(
        `UPDATE follow_up SET cleared_at = ?2 WHERE patient_id = ?1 AND kind = 'requested'
           AND booking_id IS NULL AND cleared_at IS NULL`,
      )
      .bind(patientId, w.at),
  ]
  if (set !== null) {
    statements.push(
      db
        .prepare(
          `INSERT INTO follow_up (patient_id, kind, due_on, note, created_at, created_by,
             acting_admin)
           SELECT id, 'requested', ?2, ?3, ?4, ?5, ?6 FROM patient
           WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL AND archived_at IS NULL`,
        )
        .bind(patientId, set.dueOn, set.note, w.at, w.author, w.actingAdmin),
    )
  }
  return statements
}

/** (1.17.0, change request follow-up-book-link) A follow-up with no booking and not cleared, or
 *  null. */
export async function unbookedFollowUp(
  db: D1Database,
  id: number,
): Promise<{
  id: number
  patient_id: number
  kind: 'post_op' | 'requested'
  due_on: TehranDate
} | null> {
  const [row] = await all<{
    id: number
    patient_id: number
    kind: 'post_op' | 'requested'
    due_on: TehranDate
  }>(
    db,
    `SELECT id, patient_id, kind, due_on FROM follow_up WHERE id = ?1 AND booking_id IS NULL
       AND cleared_at IS NULL`,
    id,
  )
  return row ?? null
}

/** R94: an open follow-up of `patientId` with no booking, or null. */
export async function openFollowUp(
  db: D1Database,
  id: number,
  patientId: number,
): Promise<boolean> {
  const rows = await all<{ id: number }>(
    db,
    `SELECT id FROM follow_up WHERE id = ?1 AND patient_id = ?2 AND booking_id IS NULL
       AND cleared_at IS NULL`,
    id,
    patientId,
  )
  return rows.length === 1
}

/** R94: "booking one marks it booked": the follow-up takes the booking, still guarded. */
export function bookFollowUpStatement(
  db: D1Database,
  id: number,
  patientId: number,
  bookingId: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE follow_up SET booking_id = ?3 WHERE id = ?1 AND patient_id = ?2
         AND booking_id IS NULL AND cleared_at IS NULL`,
    )
    .bind(id, patientId, bookingId)
}

/** (1.20.0, bug cr-8-audience-2-p1-2; R94, R95) A portal check-up booking takes the record's
 *  earliest open, unbooked follow-up. The booking is named by its view key, so nothing changes
 *  when the insert was refused. For the booking's batch, after its audit lines. */
export function bookNextFollowUpStatement(
  db: D1Database,
  patientId: number,
  viewKey: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE follow_up SET booking_id = (SELECT id FROM booking WHERE view_key = ?2)
       WHERE id = (SELECT id FROM follow_up WHERE patient_id = ?1 AND booking_id IS NULL
           AND cleared_at IS NULL ORDER BY due_on, id LIMIT 1)
         AND EXISTS (SELECT 1 FROM booking WHERE view_key = ?2 AND patient_id = ?1)`,
    )
    .bind(patientId, viewKey)
}
