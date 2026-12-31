// The patient portal's own reads and writes (cr-8-T23; openapi.yaml /{plang}/portal/...; P9, P15;
// R72, R82, R86, R95, R96; DS-87). Every statement that names a booking or a record joins
// `login_patient` on the session's login (the acted-as one while acting), so a record not linked
// to it is never read or changed (P9: 404). No statement here reads a payment, a note or a staff
// message.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { patientLive } from './patients.js'
import { all, first } from './run.js'
import { loginKept } from './staff.js'

/** Linked, live records of `login` (the join every portal read uses). */
const LINKED = `SELECT lp.patient_id FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
  WHERE lp.login_id = ?LOGIN AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL`

const linked = (n: number) => LINKED.replace('?LOGIN', `?${String(n)}`)

export interface PortalVisitRow {
  id: number
  patient_id: number
  starts_at: number
  ends_at: number
  reason: string
  status: 'booked' | 'cancelled'
  visit_state: 'arrived' | 'in_exam' | 'seen' | 'no_show' | null
  doctor_id: number
  title: 'doctor' | 'optometrist'
  name_fa: string
  name_en: string
  /** (cr-11-T112, Q22) 1: the office is closed at its time, so it must change. */
  must_change: 0 | 1
}

const VISIT = `SELECT b.id, b.patient_id, b.starts_at, b.ends_at, b.reason, b.status, b.visit_state,
  b.doctor_id, d.title, d.name_fa, d.name_en,
  (b.closure_id IS NOT NULL AND b.status = 'booked' AND b.visit_state IS NULL) AS must_change
  FROM booking b JOIN doctor d ON d.id = b.doctor_id`

/** DS-87: the record's upcoming bookings (booked, not arrived, not yet started), soonest first,
 *  and its past visits that were checked in (arrived, in examination or seen), latest first. At
 *  most `max` of each (P15). */
export async function visitsOf(
  db: D1Database,
  patientId: number,
  now: number,
  max: number,
): Promise<{ upcoming: PortalVisitRow[]; past: PortalVisitRow[] }> {
  const [upcoming, past] = await Promise.all([
    all<PortalVisitRow>(
      db,
      `${VISIT} WHERE b.patient_id = ?1 AND b.status = 'booked' AND b.visit_state IS NULL
         AND b.starts_at > ?2 ORDER BY b.starts_at LIMIT ?3`,
      patientId,
      now,
      max,
    ),
    all<PortalVisitRow>(
      db,
      `${VISIT} WHERE b.patient_id = ?1 AND b.status = 'booked'
         AND b.visit_state IN ('arrived', 'in_exam', 'seen')
       ORDER BY b.starts_at DESC LIMIT ?2`,
      patientId,
      max,
    ),
  ])
  return { upcoming, past }
}

/** A booked, not arrived booking of any record linked to `login`, or null (P9: 404). */
export function linkedBooking(
  db: D1Database,
  login: number,
  bookingId: number,
): Promise<PortalVisitRow | null> {
  return first<PortalVisitRow>(
    db,
    `${VISIT} WHERE b.id = ?1 AND b.status = 'booked' AND b.visit_state IS NULL
       AND b.patient_id IN (${linked(2)})`,
    bookingId,
    login,
  )
}

/** R72: the patient's cancel, guarded: still booked and not arrived, on a record linked to
 *  `login`, and starting at or after `latestStart` (2 hours from now). For one batch with its
 *  audit line. */
export function portalCancelStatement(
  db: D1Database,
  login: number,
  bookingId: number,
  at: number,
  latestStart: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET status = 'cancelled', cancelled_by = 'patient', cancelled_at = ?2
       WHERE id = ?1 AND status = 'booked' AND visit_state IS NULL AND starts_at >= ?3
         AND patient_id IN (${linked(4)})`,
    )
    .bind(bookingId, at, latestStart, login)
}

/** (bug cr-8-sit5-functional-2) The phone of `login`'s own record: its mobile, else its
 *  landline, else ''. */
export async function selfPhone(db: D1Database, login: number): Promise<string> {
  const row = await first<{ phone: string | null }>(
    db,
    `SELECT coalesce(p.mobile, p.landline) AS phone
     FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
     WHERE lp.login_id = ?1 AND lp.relationship = 'self'`,
    login,
  )
  return row?.phone ?? ''
}

/** Whether `login` has linked records and every one is archived (state A10, R64). */
export async function allArchived(db: D1Database, login: number): Promise<boolean> {
  const row = await first<{ total: number; live: number }>(
    db,
    `SELECT count(*) AS total,
       coalesce(sum(p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL), 0) AS live
     FROM login_patient lp JOIN patient p ON p.id = lp.patient_id WHERE lp.login_id = ?1`,
    login,
  )
  return row !== null && row.total > 0 && row.live === 0
}

export interface HomeExtrasRow {
  due_on: string | null
  /** (cr-8-T32, R95) The line the doctor wrote with that follow-up. */
  due_note: string | null
  stage: string
  surgery_date: string | null
  place_key: string | null
  seen_id: number | null
  seen_at: number | null
  seen_doctor: number | null
}

/** (R77, BA-70) The latest reply on record `patient` by any patient login; it answers every
 *  question before it. (Bug cr-8-sit9-performance-2) `patient` must be a bound value or a column
 *  of a one-row source, so it is found once and not once per question. */
const lastReply = (patient: string) =>
  `coalesce((SELECT max(r.id) FROM patient_message r JOIN login l ON l.id = r.author
     WHERE r.patient_id = ${patient} AND r.withdrawn_at IS NULL AND l.role = 'patient'), 0)`

/** (1.20.0, DS-89) The questions waiting on the login's open record (the session's choice while
 *  it is linked, else the self record, else the first linked, as portalBase). One read. */
export async function questionsWaitingFor(
  db: D1Database,
  login: number,
  sessionId: number,
): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    `WITH open AS MATERIALIZED (SELECT o.id, ${lastReply('o.id')} AS replied FROM (
       SELECT lp.patient_id AS id FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
       WHERE lp.login_id = ?1 AND p.archived_at IS NULL AND p.merged_into IS NULL
         AND p.deleted_at IS NULL
       ORDER BY lp.patient_id IS (SELECT current_patient FROM session WHERE id = ?2) DESC,
         lp.relationship = 'self' DESC, lp.id LIMIT 1) o)
     SELECT count(*) AS n FROM open JOIN patient_message q ON q.patient_id = open.id
     WHERE q.is_question = 1 AND q.withdrawn_at IS NULL AND q.id > open.replied`,
    login,
    sessionId,
  )
  return row?.n ?? 0
}

export interface WaitingQuestionRow {
  /** How many are waiting, this one included. */
  n: number
  text: string
  author: number
  created_at: number
}

/** (1.20.0, DS-89) The oldest question waiting on the record, with their number; null when none. */
export function oldestQuestion(
  db: D1Database,
  patientId: number,
): Promise<WaitingQuestionRow | null> {
  return first<WaitingQuestionRow>(
    db,
    `SELECT count(*) OVER () AS n, q.text, q.author, q.created_at FROM patient_message q
     WHERE q.patient_id = ?1 AND q.is_question = 1 AND q.withdrawn_at IS NULL
       AND q.id > ${lastReply('?1')}
     ORDER BY q.id LIMIT 1`,
    patientId,
  )
}

/** The home's other parts for the open record, one read: R95's open follow-up and stage,
 *  R96's seen visit within `since` that has no answer. (1.19.0, bug cr-8-audience-2-p1-1, R95, DS-85) The next
 *  step is the open, unbooked follow-up of kind `requested` (the doctor's, with its line) when
 *  there is one, else the earliest open, unbooked follow-up; only one due `today` (Tehran,
 *  YYYY-MM-DD) or later, so a past date is never offered. `+f.due_on` keeps the plan on the
 *  record's follow-ups (follow_up_patient), not on every open follow-up by date. */
export function homeExtras(
  db: D1Database,
  patientId: number,
  since: number,
  today: string,
): Promise<HomeExtrasRow | null> {
  return first<HomeExtrasRow>(
    db,
    `SELECT
       (SELECT f.due_on FROM follow_up f WHERE f.patient_id = p.id AND f.booking_id IS NULL
          AND f.cleared_at IS NULL AND +f.due_on >= ?3
          ORDER BY f.kind = 'requested' DESC, f.due_on, f.id LIMIT 1) AS due_on,
       (SELECT f.note FROM follow_up f WHERE f.patient_id = p.id AND f.booking_id IS NULL
          AND f.cleared_at IS NULL AND +f.due_on >= ?3
          ORDER BY f.kind = 'requested' DESC, f.due_on, f.id LIMIT 1) AS due_note,
       p.pathway_stage AS stage,
       (SELECT e.surgery_date FROM pathway_event e WHERE e.patient_id = p.id
          AND e.stage = 'surgery_booked' ORDER BY e.at DESC, e.id DESC LIMIT 1) AS surgery_date,
       (SELECT e.place_key FROM pathway_event e WHERE e.patient_id = p.id
          AND e.stage = 'surgery_booked' ORDER BY e.at DESC, e.id DESC LIMIT 1) AS place_key,
       s.id AS seen_id, s.starts_at AS seen_at, s.doctor_id AS seen_doctor
     FROM patient p
       LEFT JOIN booking s ON s.id = (SELECT b.id FROM booking b WHERE b.patient_id = p.id
         AND b.status = 'booked' AND b.visit_state = 'seen' AND b.seen_at >= ?2
         AND NOT EXISTS (SELECT 1 FROM satisfaction a WHERE a.booking_id = b.id)
         ORDER BY b.seen_at DESC LIMIT 1)
     WHERE p.id = ?1`,
    patientId,
    since,
    today,
  )
}

export interface ChangeRequestRow {
  id: number
  status: 'open' | 'done' | 'declined'
  proposed: string
  reply: string
  created_at: number
  decided_at: number | null
}

/** R82: the record's open detail change, and its last declined one (the latest of each). */
export async function changeRequestsOf(
  db: D1Database,
  patientId: number,
): Promise<{ open: ChangeRequestRow | null; declined: ChangeRequestRow | null }> {
  const rows = await all<ChangeRequestRow>(
    db,
    `SELECT id, status, proposed, reply, created_at, decided_at FROM admin_request
     WHERE patient_id = ?1 AND kind = 'detail_change' ORDER BY created_at DESC, id DESC LIMIT 20`,
    patientId,
  )
  const open = rows.find((r) => r.status === 'open') ?? null
  const latest = rows[0] ?? null
  // The last declined one shows until a new one is sent.
  return { open, declined: latest?.status === 'declined' ? latest : null }
}

/** R82: one open detail change per record, holding only the changed fields, on a record linked
 *  to `login`. The guard refuses a second open one. For one batch with its audit line. */
export function changeRequestStatement(
  db: D1Database,
  row: { login: number; actingAdmin: number | null; patient: number; proposed: string; at: number },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO admin_request (kind, raised_by, acting_admin, patient_id, proposed, created_at)
       SELECT 'detail_change', ?1, ?2, ?3, ?4, ?5
       WHERE ?3 IN (${linked(1)}) AND ${patientLive('?3')} AND ${loginKept('?1')}
         AND NOT EXISTS (SELECT 1 FROM admin_request WHERE patient_id = ?3
           AND kind = 'detail_change' AND status = 'open')`,
    )
    .bind(row.login, row.actingAdmin, row.patient, row.proposed, row.at)
}

export interface SeenVisitRow {
  id: number
  patient_id: number
  answered: number
}

/** R96: a seen visit of a record linked to `login`, seen at or after `since`, and whether it has
 *  an answer; null when it is none of these (404). */
export function seenVisitOf(
  db: D1Database,
  login: number,
  bookingId: number,
  since: number,
): Promise<SeenVisitRow | null> {
  return first<SeenVisitRow>(
    db,
    `SELECT b.id, b.patient_id,
       EXISTS (SELECT 1 FROM satisfaction a WHERE a.booking_id = b.id) AS answered
     FROM booking b
     WHERE b.id = ?1 AND b.status = 'booked' AND b.visit_state = 'seen' AND b.seen_at >= ?3
       AND b.patient_id IN (${linked(2)})`,
    bookingId,
    login,
    since,
  )
}

/** R96: the one answer of a seen visit, guarded as seenVisitOf and by "not yet answered", so a
 *  second send stores nothing. The doctor is the booking's. For one batch with its audit line. */
export function satisfactionStatement(
  db: D1Database,
  row: {
    login: number
    booking: number
    answer: string
    comment: string
    at: number
    since: number
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO satisfaction (booking_id, doctor_id, answer, comment, at)
       SELECT b.id, b.doctor_id, ?3, ?4, ?5 FROM booking b
       WHERE b.id = ?1 AND b.status = 'booked' AND b.visit_state = 'seen' AND b.seen_at >= ?6
         AND b.patient_id IN (${linked(2)})
         AND NOT EXISTS (SELECT 1 FROM satisfaction a WHERE a.booking_id = b.id)`,
    )
    .bind(row.booking, row.login, row.answer, row.comment, row.at, row.since)
}
