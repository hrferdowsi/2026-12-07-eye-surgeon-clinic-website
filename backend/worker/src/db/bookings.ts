// Queries on `booking` (architecture section 4; ported from backend/src/db/bookings.ts). Times are
// UTC seconds. A booking is written by one guarded statement (plan section 1, "Transactions"):
// the rules that limit it are checked inside the insert, not before it across an await.
import type { AllLang, NameVM } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { codeOf } from './phone.js'
import { recordOpen } from './live.js'
import { all, first, guardedRun, type Inserted } from './run.js'

export interface NewBooking {
  reference: string
  view_key: string
  form_token: string | null
  starts_at: number
  ends_at: number
  name: string
  /** (cr-11, Q1) The split name; null or absent for a page from before cr-11. */
  person?: NameVM | null
  phone: string
  /** (cr-11, Q4) */
  email?: string | null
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

/** What the ticket, the calendar file and check or cancel read. The patient's details are shown
 *  only under Q6 (the confirmation) and after a matched pair (check, cancel). */
export interface BookingRecord {
  id: number
  reference: string
  view_key: string
  starts_at: number
  ends_at: number
  status: 'booked' | 'cancelled'
  phone: string
  created_at: number
  doctor_id: number
  /** The title of the booking's calendar: says whether the visit is with the optometrist. */
  doctor_title: string | null
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  phone_cc: string | null
  email: string | null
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

const RECORD = `id, reference, view_key, starts_at, ends_at, status, phone, created_at, doctor_id,
  (SELECT title FROM doctor WHERE doctor.id = booking.doctor_id) AS doctor_title,
  name, first_name, last_name, first_name_en, last_name_en, phone_cc, email`

/** The guarded insert of a booking: it writes the row unless, at that instant, a booked booking of
 *  the same doctor or a closure of the whole office or of that doctor overlaps its time (cr-8,
 *  R68), a request holds its reference, (web) the number or the day is at its limit, or
 *  (`requestId`, R34) that request no longer exists. The partial unique index
 *  `booking_one_per_doctor_time` stays the last guard of criterion 6. A statement, so a batch can
 *  hold it. The staff booking (db/staff-records.ts) uses it too. (Bug cr-8-sit8-performance-2)
 *  The overlap reads only bookings that start within the longest visit before this one. */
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
         patient_number_hint, surgery_hint, referral_name, booked_by, patient_id,
         first_name, last_name, first_name_en, last_name_en, phone_cc, email)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?22,
         ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33
       WHERE NOT EXISTS (SELECT 1 FROM booking WHERE status = 'booked' AND doctor_id = ?22
               AND starts_at < ?5 AND ends_at > ?4
               AND starts_at > ?4 - ${String(MAX_VISIT_SECONDS)})
         AND NOT EXISTS (SELECT 1 FROM closure WHERE (doctor_id IS NULL OR doctor_id = ?22)
               AND starts_at < ?5 AND ends_at > ?4)
         AND (?27 IS NULL OR EXISTS (SELECT 1 FROM patient WHERE id = ?27 AND archived_at IS NULL
               AND merged_into IS NULL AND deleted_at IS NULL))
         AND NOT EXISTS (SELECT 1 FROM request WHERE reference = ?1)
         AND (?16 IS NULL OR (SELECT count(*) FROM booking
               WHERE phone = ?7 AND status = 'booked' AND visit_state IS NULL
                 AND ends_at > ?17) < ?16)
         AND (?18 IS NULL OR (SELECT count(*) FROM booking
               WHERE source = 'web' AND created_at >= ?19 AND created_at < ?20) < ?18)
         AND (?21 IS NULL OR EXISTS (SELECT 1 FROM request WHERE id = ?21))
         -- (cr-11, Q20) A web booking only while the public form of its page's language is on.
         AND (?16 IS NULL OR NOT EXISTS (SELECT 1 FROM site_switch WHERE feature = 'booking'
               AND place = 'public' AND lang = ?13 AND is_on = 0))`,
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
      row.person?.first ?? '',
      row.person?.last ?? '',
      row.person?.firstEn ?? '',
      row.person?.lastEn ?? '',
      codeOf(row.phone),
      row.email ?? null,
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
/** (bug cr-8-sit5-performance-1) No visit is longer than one slot, and a slot is at most 120
 *  minutes (config slot_minutes, hoursForm): a lower bound on starts_at lets the
 *  (doctor_id, starts_at) index read only the window, not the doctor's whole history. */
export const MAX_VISIT_SECONDS = 7200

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
       AND starts_at > ?1 - ${String(MAX_VISIT_SECONDS)}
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
    `SELECT count(*) AS n FROM booking WHERE phone = ?1 AND status = 'booked'
       AND visit_state IS NULL AND ends_at > ?2`,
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
  const [cancelled] = await db.batch([
    db
      .prepare(
        `UPDATE booking SET status = 'cancelled', cancelled_by = 'patient', cancelled_at = ?2
         WHERE id = ?1 AND status = 'booked' AND starts_at >= ?3`,
      )
      .bind(id, at, latestStart),
    freeFollowUpStatement(db, id),
  ])
  return cancelled?.meta.changes === 1
}

/** (R94; 1.20.0, bug cr-8-audience-2-p1-2) A cancelled booking no longer books its follow-up.
 *  For the cancel's batch. */
export function freeFollowUpStatement(db: D1Database, bookingId: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE follow_up SET booking_id = NULL WHERE booking_id = ?1
         AND EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND status = 'cancelled')`,
    )
    .bind(bookingId)
}

/** (cr-8-T24) One portal booking of the batch: its own time and record. */
export interface PortalBookingRow {
  reference: string
  view_key: string
  starts_at: number
  ends_at: number
  name: string
  /** (cr-11, Q1) The record's split name. */
  person: NameVM
  phone: string
  is_child: 0 | 1
  age: number | null
  patient_id: number
}

/** What the portal bookings of one confirm share. */
export interface PortalBookingShared {
  form_token: string | null
  reason: string
  surgery_hint: 'yes' | 'no' | 'unsure' | null
  lang: AllLang
  created_at: number
  doctor_id: number
  booked_by: number
  /** R26 per record (R67): upcoming booked visits of each record must stay under this. */
  perRecord: number
  now: number
  /** (bug cr-8-sit5-pen-01, R26a, R72) The daily web-booking ceiling: web bookings created in
   *  [from, to) plus these rows must stay at or under max. */
  ceiling: { from: number; to: number; max: number }
}

/** (cr-8-T24; R67, R72; architecture 3.9) Every person's booking in ONE insert whose guard holds
 *  for all of them or none: each time free of a booked visit and a closure of the doctor, each
 *  record linked to the login, not archived or merged, under R26's per-record limit, and no
 *  request holding a reference. The form token goes on the first row only (it is unique). The
 *  partial unique index stays the last guard. At most 4 rows (PortalBookStep1Form), so at most
 *  10 + 15 x 4 = 70 bound values (D1 allows 100). */
export function portalBookingsInsert(
  db: D1Database,
  shared: PortalBookingShared,
  rows: readonly PortalBookingRow[],
): D1PreparedStatement {
  if (rows.length === 0 || rows.length > 4) throw new Error('portal booking: 1 to 4 rows')
  const values: (string | number | null)[] = [
    shared.reason,
    shared.surgery_hint,
    shared.lang,
    shared.created_at,
    shared.doctor_id,
    shared.booked_by,
    shared.perRecord,
    shared.now,
  ]
  const bind = (v: string | number | null) => {
    values.push(v)
    return `?${String(values.length)}`
  }
  const selects: string[] = []
  // (cr-11, Q20) Only while booking in the portal is on in the language of the page (?3).
  const guards: string[] = [
    `NOT EXISTS (SELECT 1 FROM site_switch WHERE feature = 'booking' AND place = 'portal'
       AND lang = ?3 AND is_on = 0)`,
    `(SELECT count(*) FROM booking WHERE source = 'web' AND created_at >= ${bind(shared.ceiling.from)}
       AND created_at < ${bind(shared.ceiling.to)}) + ${String(rows.length)} <= ${bind(shared.ceiling.max)}`,
  ]
  rows.forEach((r, i) => {
    const ref = bind(r.reference)
    const start = bind(r.starts_at)
    const end = bind(r.ends_at)
    const patient = bind(r.patient_id)
    const token = i === 0 ? bind(shared.form_token) : 'NULL'
    selects.push(
      `SELECT ${ref} AS reference, ${bind(r.view_key)} AS view_key, ${token} AS form_token,
         ${start} AS starts_at, ${end} AS ends_at, ${bind(r.name)} AS name,
         ${bind(r.phone)} AS phone, ${bind(r.is_child)} AS is_child, ${bind(r.age)} AS age,
         ${patient} AS patient_id, ${bind(r.person.first)} AS first_name,
         ${bind(r.person.last)} AS last_name, ${bind(r.person.firstEn)} AS first_name_en,
         ${bind(r.person.lastEn)} AS last_name_en, ${bind(codeOf(r.phone))} AS phone_cc`,
    )
    guards.push(
      `NOT EXISTS (SELECT 1 FROM booking WHERE status = 'booked' AND doctor_id = ?5
         AND starts_at < ${end} AND ends_at > ${start}
         AND starts_at > ${start} - ${String(MAX_VISIT_SECONDS)})
       AND NOT EXISTS (SELECT 1 FROM closure WHERE (doctor_id IS NULL OR doctor_id = ?5)
         AND starts_at < ${end} AND ends_at > ${start})
       AND EXISTS (SELECT 1 FROM login_patient lp JOIN patient p ON p.id = lp.patient_id
         WHERE lp.login_id = ?6 AND lp.patient_id = ${patient}
           AND p.archived_at IS NULL AND p.merged_into IS NULL AND p.deleted_at IS NULL)
       AND (SELECT count(*) FROM booking WHERE patient_id = ${patient} AND status = 'booked'
         AND visit_state IS NULL AND ends_at > ?8) < ?7
       AND NOT EXISTS (SELECT 1 FROM request WHERE reference = ${ref})`,
    )
  })
  return db
    .prepare(
      `INSERT INTO booking (reference, view_key, form_token, starts_at, ends_at, name, phone,
         is_child, age, reason, note, heard_from, lang, source, created_at, doctor_id,
         patient_number_hint, surgery_hint, referral_name, booked_by, patient_id,
         first_name, last_name, first_name_en, last_name_en, phone_cc)
       SELECT n.reference, n.view_key, n.form_token, n.starts_at, n.ends_at, n.name, n.phone,
         n.is_child, n.age, ?1, '', NULL, ?3, 'web', ?4, ?5, NULL, ?2, NULL, ?6, n.patient_id,
         n.first_name, n.last_name, n.first_name_en, n.last_name_en, n.phone_cc
       FROM (${selects.join(' UNION ALL ')}) n
       WHERE ${guards.join(' AND ')}`,
    )
    .bind(...values)
}

/** (cr-8-T24) Upcoming booked visits of each record, for R26's per-record limit (R67). */
export function upcomingForPatients(
  db: D1Database,
  patientIds: readonly number[],
  now: number,
): Promise<{ patient_id: number; n: number }[]> {
  return all(
    db,
    `SELECT patient_id, count(*) AS n FROM booking
     WHERE patient_id IN (SELECT value FROM json_each(?1)) AND status = 'booked'
       AND visit_state IS NULL AND ends_at > ?2
     GROUP BY patient_id`,
    JSON.stringify(patientIds),
    now,
  )
}

/** (cr-8-T24) The bookings a login made in its latest portal confirm (one batch shares
 *  created_at), with each person's number and name: the done page (PortalBookDoneVM). */
export function latestPortalBookings(
  db: D1Database,
  login: number,
): Promise<
  {
    id: number
    reference: string
    starts_at: number
    ends_at: number
    doctor_id: number
    patient_id: number
    first_name: string
    last_name: string
    first_name_en: string
    last_name_en: string
    number: string
    must_change: 0 | 1
  }[]
> {
  return all(
    db,
    `WITH mine AS (
       SELECT b.id, b.reference, b.starts_at, b.ends_at, b.doctor_id, b.patient_id, b.status,
         b.created_at, b.closure_id, b.visit_state
       FROM login_patient lp JOIN booking b ON b.patient_id = lp.patient_id
       WHERE lp.login_id = ?1 AND b.booked_by = ?1 AND b.source = 'web'
     )
     SELECT b.id, b.reference, b.starts_at, b.ends_at, b.doctor_id, b.patient_id, p.first_name,
       p.last_name, p.first_name_en, p.last_name_en, (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id
         AND n.alias_since IS NULL ORDER BY n.issued_at, n.number LIMIT 1) AS number,
       (b.closure_id IS NOT NULL AND b.visit_state IS NULL) AS must_change
     FROM mine b JOIN patient p ON p.id = b.patient_id
     WHERE b.status = 'booked' AND b.created_at = (SELECT max(created_at) FROM mine)
     ORDER BY b.starts_at, b.id`,
    login,
  )
}

/** (cr-11, Q20) A linked record of the login has a booked visit still to come. */
export async function hasBookedVisit(db: D1Database, login: number, now: number): Promise<boolean> {
  const row = await first<{ found: number }>(
    db,
    `SELECT EXISTS (SELECT 1 FROM login_patient lp
       JOIN patient p ON p.id = lp.patient_id AND p.deleted_at IS NULL AND p.merged_into IS NULL
         AND p.archived_at IS NULL
       JOIN booking b ON b.patient_id = p.id AND b.status = 'booked' AND b.visit_state IS NULL
         AND b.ends_at > ?2
       WHERE lp.login_id = ?1) AS found`,
    login,
    now,
  )
  return row?.found === 1
}

export interface DayVisitRow {
  id: number
  doctor_id: number
  starts_at: number
  ends_at: number
  closure_id: number | null
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  phone: string
  phone_cc: string | null
}

/** (cr-11-T108) The booked visits starting in [from, to), of every calendar. */
export function visitsStartingStatement(
  db: D1Database,
  from: number,
  to: number,
): D1PreparedStatement {
  return db
    .prepare(
      `SELECT id, doctor_id, starts_at, ends_at, closure_id, name, first_name, last_name,
         first_name_en, last_name_en, phone, phone_cc FROM booking
       WHERE status = 'booked' AND starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at, id`,
    )
    .bind(from, to)
}

/** (cr-11-T116, Q22) A visit moved to another time, of the same or another doctor, in one guarded
 *  update with the guards of a staff booking: only while it is booked and has not arrived, the
 *  doctor is active and nothing booked or closed is in the way. Its mark goes. The caller has
 *  checked the grid; `booking_one_per_doctor_time` stays the last guard. (1.27.12, bugs
 *  cr-11-sit5-pen-01 and -functional-2-02) Only while the visit still has the time and doctor of
 *  `from`, which the page showed and the history line names. */
export function moveTimeStatement(
  db: D1Database,
  id: number,
  to: { doctorId: number; startsAt: number; endsAt: number },
  from: { doctorId: number; startsAt: number },
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE booking SET starts_at = ?2, ends_at = ?3, doctor_id = ?4, closure_id = NULL
       WHERE id = ?1 AND status = 'booked' AND visit_state IS NULL AND ${recordOpen('patient_id')}
         AND starts_at = ?5 AND doctor_id = ?6
         AND EXISTS (SELECT 1 FROM doctor WHERE id = ?4 AND active = 1)
         AND NOT EXISTS (SELECT 1 FROM booking o WHERE o.status = 'booked' AND o.doctor_id = ?4
               AND o.id <> ?1 AND o.starts_at < ?3 AND o.ends_at > ?2
               AND o.starts_at > ?2 - ${String(MAX_VISIT_SECONDS)})
         AND NOT EXISTS (SELECT 1 FROM closure WHERE (doctor_id IS NULL OR doctor_id = ?4)
               AND starts_at < ?3 AND ends_at > ?2)`,
    )
    .bind(id, to.startsAt, to.endsAt, to.doctorId, from.startsAt, from.doctorId)
}
