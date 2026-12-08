// What the staff pages read and change on `booking` and `request` (R31 to R34, R36, R32a, R37).
// Every list is bounded: a day, a page of 50, or a find capped at FIND_LIMIT.
import type { HeardFrom, Lang } from '@clinic/shared'
import type { Db } from './open.js'
import { perConnection } from './statements.js'

/** A booking as the staff see it: every column but the view key and the form token. */
export interface BookingRow {
  id: number
  reference: string
  starts_at: number
  ends_at: number
  status: 'booked' | 'cancelled'
  confirmed_at: number | null
  cancelled_by: 'patient' | 'staff' | null
  name: string
  phone: string
  is_child: 0 | 1
  age: number | null
  reason: string
  note: string
  heard_from: HeardFrom | null
  lang: Lang
  source: 'web' | 'staff'
}

export interface RequestRow {
  id: number
  reference: string
  kind: 'call' | 'abroad'
  status: 'new' | 'called' | 'closed'
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  phone: string | null
  email: string | null
  country: string | null
  country_other: string | null
  reach_by: 'call' | 'whatsapp' | 'email'
  reason: string
  preferred_days: string
  note: string
  lang: Lang
  created_at: number
  closed_at: number | null
  booking_id: number | null
}

export const REQUESTS_PER_PAGE = 50
/** Find by phone (R36): the most recent records of one number; more is never useful on a phone. */
export const FIND_LIMIT = 50

const queries = perConnection((db: Db) => ({
  bookingById: db.prepare<
    [number],
    BookingRow
  >(`SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name, phone,
       is_child, age, reason, note, heard_from, lang, source FROM booking WHERE id = ?`),
  bookingByReference: db.prepare<[string], BookingRow>(
    `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name, phone,
       is_child, age, reason, note, heard_from, lang, source FROM booking WHERE reference = ?`,
  ),
  bookingsByPhone: db.prepare<[string, number], BookingRow>(
    `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name, phone,
       is_child, age, reason, note, heard_from, lang, source FROM booking WHERE phone = ? ORDER BY starts_at DESC LIMIT ?`,
  ),
  bookingsStarting: db.prepare<{ from: number; to: number }, BookingRow>(
    `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name, phone,
       is_child, age, reason, note, heard_from, lang, source FROM booking WHERE starts_at >= @from AND starts_at < @to
     ORDER BY starts_at, id`,
  ),
  bookedOverlapping: db.prepare<{ from: number; to: number }, BookingRow>(
    `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name, phone,
       is_child, age, reason, note, heard_from, lang, source FROM booking
     WHERE status = 'booked' AND starts_at < @to AND ends_at > @from ORDER BY starts_at`,
  ),
  anyBookingFrom: db.prepare<[number], { found: number }>(
    'SELECT EXISTS (SELECT 1 FROM booking WHERE starts_at >= ?) AS found',
  ),
  confirm: db.prepare<{ id: number; at: number }>(
    'UPDATE booking SET confirmed_at = @at WHERE id = @id AND confirmed_at IS NULL',
  ),
  editBooking: db.prepare<{
    id: number
    name: string
    phone: string
    is_child: 0 | 1
    age: number | null
    note: string
  }>(
    `UPDATE booking SET name = @name, phone = @phone, is_child = @is_child, age = @age,
       note = @note WHERE id = @id`,
  ),
  deleteBooking: db.prepare<[number]>('DELETE FROM booking WHERE id = ?'),

  requestById: db.prepare<
    [number],
    RequestRow
  >(`SELECT id, reference, kind, status, cause, name, phone, email, country, country_other,
       reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id FROM request WHERE id = ?`),
  requestByReference: db.prepare<[string], RequestRow>(
    `SELECT id, reference, kind, status, cause, name, phone, email, country, country_other,
       reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id FROM request WHERE reference = ?`,
  ),
  requestsByPhone: db.prepare<[string, number], RequestRow>(
    `SELECT id, reference, kind, status, cause, name, phone, email, country, country_other,
       reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id FROM request WHERE phone = ? ORDER BY created_at DESC LIMIT ?`,
  ),
  // openapi.yaml /staff/requests/page/{n}/: new by arrival, oldest first; then called, newest
  // first; then closed, most recently closed first.
  requestsPage: db.prepare<{ limit: number; offset: number }, RequestRow>(
    `SELECT id, reference, kind, status, cause, name, phone, email, country, country_other,
       reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id FROM request
     ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'called' THEN 1 ELSE 2 END,
       CASE status WHEN 'new' THEN created_at ELSE -coalesce(closed_at, created_at) END, id
     LIMIT @limit OFFSET @offset`,
  ),
  requestCount: db.prepare<[], { n: number }>('SELECT count(*) AS n FROM request'),
  newRequestCount: db.prepare<[], { n: number }>(
    "SELECT count(*) AS n FROM request WHERE status = 'new'",
  ),
  markCalled: db.prepare<[number]>(
    "UPDATE request SET status = 'called' WHERE id = ? AND status = 'new'",
  ),
  markClosed: db.prepare<{ id: number; at: number }>(
    "UPDATE request SET status = 'closed', closed_at = coalesce(closed_at, @at) WHERE id = @id",
  ),
  closeWithBooking: db.prepare<{ id: number; at: number; booking: number }>(
    `UPDATE request SET status = 'closed', closed_at = coalesce(closed_at, @at),
       booking_id = @booking WHERE id = @id`,
  ),
  editRequest: db.prepare<{ id: number; name: string; phone: string | null; note: string }>(
    'UPDATE request SET name = @name, phone = @phone, note = @note WHERE id = @id',
  ),
  deleteRequest: db.prepare<[number]>('DELETE FROM request WHERE id = ?'),
}))

export function bookingById(db: Db, id: number): BookingRow | undefined {
  return queries(db).bookingById.get(id)
}

export function bookingRowByReference(db: Db, reference: string): BookingRow | undefined {
  return queries(db).bookingByReference.get(reference)
}

export function bookingsByPhone(db: Db, phone: string): BookingRow[] {
  return queries(db).bookingsByPhone.all(phone, FIND_LIMIT)
}

/** Bookings of every status starting in [from, to), in time order. */
export function bookingsStarting(db: Db, from: number, to: number): BookingRow[] {
  return queries(db).bookingsStarting.all({ from, to })
}

/** Booked bookings overlapping [from, to), with their details (the closures page). */
export function bookedRowsOverlapping(db: Db, from: number, to: number): BookingRow[] {
  return queries(db).bookedOverlapping.all({ from, to })
}

export function anyBookingFrom(db: Db, at: number): boolean {
  return queries(db).anyBookingFrom.get(at)?.found === 1
}

/** R32: confirmed once, for every account. Returns false when it already was. */
export function confirmBooking(db: Db, id: number, at: number): boolean {
  return queries(db).confirm.run({ id, at }).changes === 1
}

export function editBooking(
  db: Db,
  id: number,
  details: { name: string; phone: string; is_child: 0 | 1; age: number | null; note: string },
): void {
  queries(db).editBooking.run({ id, ...details })
}

/** R37: the row and the patient's details at once. A request made into it keeps no link. */
export function deleteBooking(db: Db, id: number): boolean {
  return queries(db).deleteBooking.run(id).changes === 1
}

export function requestById(db: Db, id: number): RequestRow | undefined {
  return queries(db).requestById.get(id)
}

export function requestRowByReference(db: Db, reference: string): RequestRow | undefined {
  return queries(db).requestByReference.get(reference)
}

export function requestsByPhone(db: Db, phone: string): RequestRow[] {
  return queries(db).requestsByPhone.all(phone, FIND_LIMIT)
}

/** Page `page` (from 1) of the request list. */
export function requestsPage(db: Db, page: number): RequestRow[] {
  return queries(db).requestsPage.all({
    limit: REQUESTS_PER_PAGE,
    offset: (page - 1) * REQUESTS_PER_PAGE,
  })
}

export function requestCount(db: Db): number {
  return queries(db).requestCount.get()?.n ?? 0
}

export function newRequestCount(db: Db): number {
  return queries(db).newRequestCount.get()?.n ?? 0
}

/** `called` only from `new`: a closed request stays closed. */
export function markRequestCalled(db: Db, id: number): void {
  queries(db).markCalled.run(id)
}

/** `closed_at` is set once and kept on a repeat. */
export function markRequestClosed(db: Db, id: number, at: number): void {
  queries(db).markClosed.run({ id, at })
}

/** R34: the request is closed and points to the booking made from it. */
export function closeRequestWithBooking(db: Db, id: number, booking: number, at: number): boolean {
  return queries(db).closeWithBooking.run({ id, at, booking }).changes === 1
}

export function editRequest(
  db: Db,
  id: number,
  details: { name: string; phone: string | null; note: string },
): void {
  queries(db).editRequest.run({ id, ...details })
}

export function deleteRequest(db: Db, id: number): boolean {
  return queries(db).deleteRequest.run(id).changes === 1
}
