// Queries on `booking` (architecture section 4; ported from backend/src/db/bookings.ts). Times are
// UTC seconds. A booking is written by one guarded statement (plan section 1, "Transactions"):
// the rules that limit it are checked inside the insert, not before it across an await.
import type { AllLang } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all, changes, first, guardedRun, type Inserted } from './run.js'

export interface NewBooking {
  reference: string
  view_key: string
  form_token: string | null
  starts_at: number
  ends_at: number
  name: string
  phone: string
  is_child: 0 | 1
  age: number | null
  reason: string
  note: string
  heard_from: string | null
  lang: AllLang
  source: 'web' | 'staff'
  created_at: number
  /** (cr-8) The calendar (D39); doctor 1 when absent. */
  doctor_id?: number
  /** (cr-8, R71) A typed patient number: a hint only, never looked up. */
  patient_number_hint?: string | null
  /** (cr-8, R91) "Has a doctor told you that you may need an operation?" */
  surgery_hint?: 'yes' | 'no' | 'unsure' | null
  /** (cr-8, R92) The referrer's name, kept only with heard_from `doctor`. */
  referral_name?: string | null
  /** (cr-8) The login that booked; null for a guest (public) booking. */
  booked_by?: number | null
  /** (cr-8) The record a staff booking is made for (StaffBookingForm `patient`). */
  patient_id?: number | null
}

export interface TokenBooking {
  id: number
  view_key: string
  starts_at: number
}

/** What the ticket, the calendar file and check or cancel read (never the patient's details). */
export interface BookingRecord {
  id: number
  reference: string
  view_key: string
  starts_at: number
  ends_at: number
  status: 'booked' | 'cancelled'
  phone: string
  created_at: number
}

export interface Span {
  starts_at: number
  ends_at: number
}

/** The web's own limits, checked inside the insert: R26 (upcoming bookings of the number at
 *  `now`) and R26a (web bookings created in [from, to)). Staff bookings pass none. */
export interface WebGuards {
  now: number
  perNumber: number
  ceiling: { from: number; to: number; max: number }
}

const RECORD = 'id, reference, view_key, starts_at, ends_at, status, phone, created_at'

/** The guarded insert of a booking: it writes the row unless, at that instant, a booked booking of
 *  the same doctor or a closure of the whole office or of that doctor overlaps its time (cr-8,
 *  R68), a request holds its reference, (web) the number or the day is at its limit, or
 *  (`requestId`, R34) that request no longer exists. The partial unique index
 *  `booking_one_per_doctor_time` stays the last guard of criterion 6. A statement, so a batch can
 *  hold it. */
export function bookingInsert(
  db: D1Database,
  row: NewBooking,
  web: WebGuards | null,
  requestId: number | null = null,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO booking (reference, view_key, form_token, starts_at, ends_at, name, phone,
         is_child, age, reason, note, heard_from, lang, source, created_at, doctor_id,
         patient_number_hint, surgery_hint, referral_name, booked_by, patient_id)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?22,
         ?23, ?24, ?25, ?26, ?27
       WHERE NOT EXISTS (SELECT 1 FROM booking WHERE status = 'booked' AND doctor_id = ?22
               AND starts_at < ?5 AND ends_at > ?4)
         AND NOT EXISTS (SELECT 1 FROM closure WHERE (doctor_id IS NULL OR doctor_id = ?22)
               AND starts_at < ?5 AND ends_at > ?4)
         AND (?27 IS NULL OR EXISTS (SELECT 1 FROM patient WHERE id = ?27 AND archived_at IS NULL
               AND merged_into IS NULL))
         AND NOT EXISTS (SELECT 1 FROM request WHERE reference = ?1)
         AND (?16 IS NULL OR (SELECT count(*) FROM booking
               WHERE phone = ?7 AND status = 'booked' AND ends_at > ?17) < ?16)
         AND (?18 IS NULL OR (SELECT count(*) FROM booking
               WHERE source = 'web' AND created_at >= ?19 AND created_at < ?20) < ?18)
         AND (?21 IS NULL OR EXISTS (SELECT 1 FROM request WHERE id = ?21))`,
    )
    .bind(
      row.reference,
      row.view_key,
      row.form_token,
      row.starts_at,
      row.ends_at,
      row.name,
      row.phone,
      row.is_child,
      row.age,
      row.reason,
      row.note,
      row.heard_from,
      row.lang,
      row.source,
      row.created_at,
      web?.perNumber ?? null,
      web?.now ?? null,
      web?.ceiling.max ?? null,
      web?.ceiling.from ?? null,
      web?.ceiling.to ?? null,
      requestId,
      row.doctor_id ?? 1,
      row.patient_number_hint ?? null,
      row.surgery_hint ?? null,
      row.referral_name ?? null,
      row.booked_by ?? null,
      row.patient_id ?? null,
    )
}

/** Runs bookingInsert alone: written, refused by its guard, or refused by a unique constraint. */
export function insertBookingGuarded(
  db: D1Database,
  row: NewBooking,
  web: WebGuards | null,
): Promise<Inserted> {
  return guardedRun('booking', bookingInsert(db, row, web))
}

export function bookingByViewKey(db: D1Database, viewKey: string): Promise<BookingRecord | null> {
  return first<BookingRecord>(db, `SELECT ${RECORD} FROM booking WHERE view_key = ?1`, viewKey)
}

export function bookingByReference(
  db: D1Database,
  reference: string,
): Promise<BookingRecord | null> {
  return first<BookingRecord>(db, `SELECT ${RECORD} FROM booking WHERE reference = ?1`, reference)
}

export function bookingByToken(db: D1Database, token: string): Promise<TokenBooking | null> {
  return first<TokenBooking>(
    db,
    'SELECT id, view_key, starts_at FROM booking WHERE form_token = ?1',
    token,
  )
}

/** References are unique across bookings and requests, so staff find (R36) names one record. */
export async function referenceUsed(db: D1Database, reference: string): Promise<boolean> {
  const row = await first<{ used: number }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM booking WHERE reference = ?1)
         OR EXISTS (SELECT 1 FROM request WHERE reference = ?1) AS used`,
    reference,
  )
  return row?.used === 1
}

/** Booked bookings of one doctor (doctor 1 unless named, cr-8 R68) overlapping [from, to). */
export function bookedOverlapping(
  db: D1Database,
  from: number,
  to: number,
  doctorId = 1,
): Promise<Span[]> {
  return all<Span>(
    db,
    `SELECT starts_at, ends_at FROM booking
     WHERE status = 'booked' AND doctor_id = ?3 AND starts_at < ?2 AND ends_at > ?1
     ORDER BY starts_at`,
    from,
    to,
    doctorId,
  )
}

/** Booked bookings of `phone` not yet over at `now` (R26). */
export async function upcomingForPhone(
  db: D1Database,
  phone: string,
  now: number,
): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM booking WHERE phone = ?1 AND status = 'booked' AND ends_at > ?2",
    phone,
    now,
  )
  return row?.n ?? 0
}

/** Web bookings made in [from, to), cancelled ones included (R26a). */
export async function webBookingsCreated(
  db: D1Database,
  from: number,
  to: number,
): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM booking WHERE source = 'web' AND created_at >= ?1 AND created_at < ?2",
    from,
    to,
  )
  return row?.n ?? 0
}

/** R27: the patient's cancel, with the 2-hour rule inside the update: the booking must still be
 *  booked and start at or after `latestStart`. False when it was not changed. */
export async function cancelBookingFrom(
  db: D1Database,
  id: number,
  at: number,
  latestStart: number,
): Promise<boolean> {
  const n = await changes(
    db,
    `UPDATE booking SET status = 'cancelled', cancelled_by = 'patient', cancelled_at = ?2
     WHERE id = ?1 AND status = 'booked' AND starts_at >= ?3`,
    id,
    at,
    latestStart,
  )
  return n === 1
}
