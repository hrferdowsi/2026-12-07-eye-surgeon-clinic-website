// Queries on `booking` (architecture section 4). Times are UTC seconds.
import type { AllLang } from '@clinic/shared'
import type { Db } from './open.js'
import { perConnection } from './statements.js'
import type { Span } from './rows-types.js'

export type { Span } from './rows-types.js'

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

const queries = perConnection((db: Db) => ({
  insert: db.prepare<NewBooking>(
    `INSERT INTO booking (reference, view_key, form_token, starts_at, ends_at, name, phone,
       is_child, age, reason, note, heard_from, lang, source, created_at)
     VALUES (@reference, @view_key, @form_token, @starts_at, @ends_at, @name, @phone,
       @is_child, @age, @reason, @note, @heard_from, @lang, @source, @created_at)`,
  ),
  byViewKey: db.prepare<[string], BookingRecord>(
    `SELECT id, reference, view_key, starts_at, ends_at, status, phone, created_at
     FROM booking WHERE view_key = ?`,
  ),
  byReference: db.prepare<[string], BookingRecord>(
    `SELECT id, reference, view_key, starts_at, ends_at, status, phone, created_at
     FROM booking WHERE reference = ?`,
  ),
  byToken: db.prepare<[string], TokenBooking>(
    'SELECT id, view_key, starts_at FROM booking WHERE form_token = ?',
  ),
  referenceUsed: db.prepare<[string, string], { used: number }>(
    `SELECT EXISTS (SELECT 1 FROM booking WHERE reference = ?)
         OR EXISTS (SELECT 1 FROM request WHERE reference = ?) AS used`,
  ),
  bookedOverlapping: db.prepare<{ from: number; to: number }, Span>(
    `SELECT starts_at, ends_at FROM booking
     WHERE status = 'booked' AND starts_at < @to AND ends_at > @from
     ORDER BY starts_at`,
  ),
  upcomingForPhone: db.prepare<{ phone: string; now: number }, { n: number }>(
    `SELECT count(*) AS n FROM booking
     WHERE phone = @phone AND status = 'booked' AND ends_at > @now`,
  ),
  webCreatedBetween: db.prepare<{ from: number; to: number }, { n: number }>(
    `SELECT count(*) AS n FROM booking
     WHERE source = 'web' AND created_at >= @from AND created_at < @to`,
  ),
  cancel: db.prepare<{ id: number; by: 'patient' | 'staff'; at: number }>(
    `UPDATE booking SET status = 'cancelled', cancelled_by = @by, cancelled_at = @at
     WHERE id = @id AND status = 'booked'`,
  ),
}))

export function insertBooking(db: Db, row: NewBooking): number {
  return Number(queries(db).insert.run(row).lastInsertRowid)
}

export function bookingByViewKey(db: Db, viewKey: string): BookingRecord | undefined {
  return queries(db).byViewKey.get(viewKey)
}

export function bookingByReference(db: Db, reference: string): BookingRecord | undefined {
  return queries(db).byReference.get(reference)
}

export function bookingByToken(db: Db, token: string): TokenBooking | undefined {
  return queries(db).byToken.get(token)
}

/** References are unique across bookings and requests, so staff find (R36) names one record. */
export function referenceUsed(db: Db, reference: string): boolean {
  return queries(db).referenceUsed.get(reference, reference)?.used === 1
}

/** Booked bookings overlapping [from, to). */
export function bookedOverlapping(db: Db, from: number, to: number): Span[] {
  return queries(db).bookedOverlapping.all({ from, to })
}

/** Booked bookings of `phone` not yet over at `now` (R26). */
export function upcomingForPhone(db: Db, phone: string, now: number): number {
  return queries(db).upcomingForPhone.get({ phone, now })?.n ?? 0
}

/** Web bookings made in [from, to), cancelled ones included (R26a). */
export function webBookingsCreated(db: Db, from: number, to: number): number {
  return queries(db).webCreatedBetween.get({ from, to })?.n ?? 0
}

/** Returns false when the booking does not exist or is already cancelled. */
export function cancelBooking(db: Db, id: number, by: 'patient' | 'staff', at: number): boolean {
  return queries(db).cancel.run({ id, by, at }).changes === 1
}
