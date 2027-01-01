// Visit states on `booking` (cr-8-T18; architecture 3.9 "Calendars and visits", D36; R69, R70).
// `booking.status` keeps booked and cancelled; `visit_state` holds arrived, in_exam, seen and
// no_show with their times. Each change is one guarded UPDATE, so "arrived" without a linked
// record, or "seen" before "arrived", cannot be written whatever the page sent.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { MAX_VISIT_SECONDS } from './bookings.js'
import { recordOpen } from './live.js'

/** R70: a linked, booked booking that has not arrived becomes arrived with the time. */
export function checkInStatement(db: D1Database, id: number, at: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET visit_state = 'arrived', arrived_at = ?2
       WHERE id = ?1 AND status = 'booked' AND patient_id IS NOT NULL AND visit_state IS NULL
         AND ${recordOpen('patient_id')}`,
    )
    .bind(id, at)
}

/** (Q23, bug cr-11-sit5-functional-02) A booked visit that has not arrived: a missed one too. */
export const NOT_ARRIVED = "coalesce(visit_state, '') IN ('', 'no_show')"

/** R70: an unlinked, booked booking is linked to a live record and arrives, in one statement. */
/** (1.14.0, R70, bug cr-8-sit5-functional-1) A link before (or after) the booking's day: the
 *  record only; the visit keeps its state (`booked`, or `no_show`) with no arrival time. */
export function linkOnlyStatement(
  db: D1Database,
  id: number,
  patientId: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET patient_id = ?2
       WHERE id = ?1 AND status = 'booked' AND patient_id IS NULL AND ${NOT_ARRIVED}
         AND EXISTS (SELECT 1 FROM patient WHERE id = ?2 AND archived_at IS NULL
           AND merged_into IS NULL AND deleted_at IS NULL)`,
    )
    .bind(id, patientId)
}

export function linkAndArriveStatement(
  db: D1Database,
  id: number,
  patientId: number,
  at: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET patient_id = ?2, visit_state = 'arrived', arrived_at = ?3
       WHERE id = ?1 AND status = 'booked' AND patient_id IS NULL AND visit_state IS NULL
         AND EXISTS (SELECT 1 FROM patient WHERE id = ?2 AND archived_at IS NULL
           AND merged_into IS NULL AND deleted_at IS NULL)`,
    )
    .bind(id, patientId, at)
}

/** (cr-8-T29-regression-4, R92, BA-83) After linkAndArriveStatement in the same batch: the
 *  booking's referral (heard_from and the referring name) goes onto the record it was just linked
 *  to, only when the record has no referral yet. A booking with no referral changes nothing. */
export function referralFromBookingStatement(
  db: D1Database,
  id: number,
  patientId: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient
       SET referral_source = (SELECT heard_from FROM booking WHERE id = ?1),
         referral_name = coalesce((SELECT referral_name FROM booking WHERE id = ?1), '')
       WHERE id = ?2 AND referral_source IS NULL AND referral_name = ''
         AND EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND patient_id = ?2
           AND heard_from IS NOT NULL)`,
    )
    .bind(id, patientId)
}

/** Q8, BA-110: after a link statement in the same batch, the agreement the patient gave on the
 *  public booking form goes onto the record just linked, when it has none. The record is named by
 *  its id, or by its number when it was made earlier in the batch. */
export function consentFromBookingStatement(
  db: D1Database,
  id: number,
  patient: number | { number: string },
): D1PreparedStatement {
  const record =
    typeof patient === 'number' ? '?2' : '(SELECT patient_id FROM issued_number WHERE number = ?2)'
  return db
    .prepare(
      `UPDATE patient
       SET consent_at = (SELECT created_at FROM booking WHERE id = ?1), consent_by = NULL,
         consent_source = 'booking'
       WHERE id = ${record} AND consent_at IS NULL
         AND EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND source = 'web'
           AND patient_id = patient.id)`,
    )
    .bind(id, typeof patient === 'number' ? patient : patient.number)
}

/** (cr-11-T152, Q23, BA-143) After a changed or removed link in the same batch: the earlier record
 *  loses the agreement that was copied from this booking; one given in any other way stays.
 *  Nothing while the visit is still that record's, so a link refused by its guard changes
 *  nothing. */
export function withdrawCopiedConsentStatement(
  db: D1Database,
  id: number,
  from: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient SET consent_at = NULL, consent_by = NULL, consent_source = NULL
       WHERE id = ?2 AND consent_source = 'booking'
         AND consent_at = (SELECT created_at FROM booking WHERE id = ?1)
         AND NOT EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND patient_id = ?2)`,
    )
    .bind(id, from)
}

/** As linkAndArriveStatement, for the record made earlier in the same batch (its number).
 *  (1.19.0, bug cr-8-functional-p1-01) `at` null: on another day than the booking's, the record
 *  only, as linkOnlyStatement; the visit stays `booked` with no arrival time. */
export function linkNewAndArriveStatement(
  db: D1Database,
  id: number,
  number: string,
  at: number | null,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET visit_state = CASE WHEN ?3 IS NULL THEN visit_state ELSE 'arrived' END,
         arrived_at = ?3,
         patient_id = (SELECT patient_id FROM issued_number WHERE number = ?2)
       WHERE id = ?1 AND status = 'booked' AND patient_id IS NULL
         AND (visit_state IS NULL OR (visit_state = 'no_show' AND ?3 IS NULL))`,
    )
    .bind(id, number, at)
}

export type VisitStateValue = 'in_exam' | 'seen' | 'no_show' | 'booked'

/** The state change, guarded by the states it may follow (R69, BA-62): in_exam after arrived,
 *  seen after arrived or in_exam, both only on a linked visit; no_show before arrival; booked
 *  only clears a no_show. Setting the state a visit already has changes nothing and is not an
 *  error (the caller reads the row). */
export function visitStateStatement(
  db: D1Database,
  id: number,
  state: VisitStateValue,
  at: number,
): D1PreparedStatement {
  const sql: Record<VisitStateValue, string> = {
    in_exam: `UPDATE booking SET visit_state = 'in_exam', in_exam_at = ?2
      WHERE id = ?1 AND status = 'booked' AND patient_id IS NOT NULL AND visit_state = 'arrived'
        AND ${recordOpen('patient_id')}`,
    seen: `UPDATE booking SET visit_state = 'seen', seen_at = ?2
      WHERE id = ?1 AND status = 'booked' AND patient_id IS NOT NULL
        AND visit_state IN ('arrived', 'in_exam') AND ${recordOpen('patient_id')}`,
    no_show: `UPDATE booking SET visit_state = 'no_show'
      WHERE id = ?1 AND status = 'booked' AND visit_state IS NULL AND ?2 IS NOT NULL
        AND ${recordOpen('patient_id')}`,
    booked: `UPDATE booking SET visit_state = NULL
      WHERE id = ?1 AND status = 'booked' AND visit_state = 'no_show' AND ?2 IS NOT NULL
        AND ${recordOpen('patient_id')}`,
  }
  return db.prepare(sql[state]).bind(id, at)
}

/** (cr-8-T17b; R68, BA-60; openapi 1.9.0 /{plang}/staff/bookings/{id}/move/) A booked booking that
 *  has not arrived moves to another active doctor at the same time, unless that doctor holds a
 *  booked booking or a closure (its own or the whole office's) over the time. Whether the time is
 *  on that doctor's grid is computed from its hours by the caller and passed as `onGrid`, so the
 *  statement refuses a time off the grid too. The partial unique index
 *  `booking_one_per_doctor_time` stays the last guard. */
export function moveStatement(
  db: D1Database,
  id: number,
  doctorId: number,
  onGrid: boolean,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET doctor_id = ?2
       WHERE id = ?1 AND status = 'booked' AND visit_state IS NULL AND doctor_id <> ?2 AND ?3 = 1
         AND ${recordOpen('patient_id')}
         AND EXISTS (SELECT 1 FROM doctor WHERE id = ?2 AND active = 1)
         AND NOT EXISTS (SELECT 1 FROM booking o WHERE o.status = 'booked' AND o.doctor_id = ?2
               AND o.id <> ?1 AND o.starts_at < booking.ends_at AND o.ends_at > booking.starts_at
               AND o.starts_at > booking.starts_at - ${String(MAX_VISIT_SECONDS)})
         AND NOT EXISTS (SELECT 1 FROM closure c WHERE (c.doctor_id IS NULL OR c.doctor_id = ?2)
               AND c.starts_at < booking.ends_at AND c.ends_at > booking.starts_at)`,
    )
    .bind(id, doctorId, onGrid ? 1 : 0)
}

/** (cr-11-T113, Q23) The link moves from record `from` to `to`, only while the booking is still
 *  linked to `from` and the visit is not `seen`. The visit's state and times stay. */
export function relinkStatement(
  db: D1Database,
  id: number,
  from: number,
  to: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET patient_id = ?3
       WHERE id = ?1 AND status = 'booked' AND patient_id = ?2 AND ?3 <> ?2
         AND ${recordOpen('patient_id')}
         AND coalesce(visit_state, '') <> 'seen'
         AND EXISTS (SELECT 1 FROM patient WHERE id = ?3 AND archived_at IS NULL
           AND merged_into IS NULL AND deleted_at IS NULL)`,
    )
    .bind(id, from, to)
}

/** (cr-11-T113, Q23, BA-143) Removes the link to `from` until the visit is `seen`. An arrived
 *  visit, and one in examination, is booked again with no times. */
export function unlinkVisitStatement(
  db: D1Database,
  id: number,
  from: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET patient_id = NULL,
         visit_state = CASE WHEN visit_state = 'no_show' THEN 'no_show' END,
         arrived_at = NULL, in_exam_at = NULL
       WHERE id = ?1 AND status = 'booked' AND patient_id = ?2
         AND coalesce(visit_state, '') <> 'seen' AND ${recordOpen('patient_id')}`,
    )
    .bind(id, from)
}

/** (cr-11-T113, Q23) After a changed or removed link in the same batch: a follow-up of the earlier
 *  record that this visit had answered is due again. Nothing while the visit is still that
 *  record's. */
export function reopenFollowUpStatement(
  db: D1Database,
  id: number,
  from: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE follow_up SET booking_id = NULL WHERE booking_id = ?1 AND patient_id = ?2
         AND NOT EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND patient_id = ?2)`,
    )
    .bind(id, from)
}
