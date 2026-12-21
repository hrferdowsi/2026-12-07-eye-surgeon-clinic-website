// What the staff pages read and change on `booking` and `request` (R31 to R34, R36, R32a, R37;
// ported from backend/src/db/staff-records.ts). Every list is bounded: a day, a page of 50, or a
// find capped at FIND_LIMIT. The routes that use them are cr-7-T4.
import type { HeardFrom, Lang } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { all, changes, first } from './run.js'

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
/** Find by phone (R36): the most recent records of one number. */
export const FIND_LIMIT = 50

const BOOKING = `SELECT id, reference, starts_at, ends_at, status, confirmed_at, cancelled_by, name,
  phone, is_child, age, reason, note, heard_from, lang, source FROM booking`
const REQUEST = `SELECT id, reference, kind, status, cause, name, phone, email, country,
  country_other, reach_by, reason, preferred_days, note, lang, created_at, closed_at, booking_id
  FROM request`

export function bookingById(db: D1Database, id: number): Promise<BookingRow | null> {
  return first<BookingRow>(db, `${BOOKING} WHERE id = ?1`, id)
}

export function bookingRowByReference(
  db: D1Database,
  reference: string,
): Promise<BookingRow | null> {
  return first<BookingRow>(db, `${BOOKING} WHERE reference = ?1`, reference)
}

export function bookingsByPhone(db: D1Database, phone: string): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE phone = ?1 ORDER BY starts_at DESC LIMIT ?2`,
    phone,
    FIND_LIMIT,
  )
}

/** Bookings of every status starting in [from, to), in time order. */
export function bookingsStarting(db: D1Database, from: number, to: number): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE starts_at >= ?1 AND starts_at < ?2 ORDER BY starts_at, id`,
    from,
    to,
  )
}

/** Booked bookings overlapping [from, to), with their details (the closures page). */
export function bookedRowsOverlapping(
  db: D1Database,
  from: number,
  to: number,
): Promise<BookingRow[]> {
  return all<BookingRow>(
    db,
    `${BOOKING} WHERE status = 'booked' AND starts_at < ?2 AND ends_at > ?1 ORDER BY starts_at`,
    from,
    to,
  )
}

export async function anyBookingFrom(db: D1Database, at: number): Promise<boolean> {
  const row = await first<{ found: number }>(
    db,
    'SELECT EXISTS (SELECT 1 FROM booking WHERE starts_at >= ?1) AS found',
    at,
  )
  return row?.found === 1
}

/** R32: confirmed once, for every account. Returns false when it already was. */
export async function confirmBooking(db: D1Database, id: number, at: number): Promise<boolean> {
  const n = await changes(
    db,
    'UPDATE booking SET confirmed_at = ?2 WHERE id = ?1 AND confirmed_at IS NULL',
    id,
    at,
  )
  return n === 1
}

export async function editBooking(
  db: D1Database,
  id: number,
  details: { name: string; phone: string; is_child: 0 | 1; age: number | null; note: string },
): Promise<void> {
  await changes(
    db,
    'UPDATE booking SET name = ?2, phone = ?3, is_child = ?4, age = ?5, note = ?6 WHERE id = ?1',
    id,
    details.name,
    details.phone,
    details.is_child,
    details.age,
    details.note,
  )
}

/** R37: the row and the patient's details at once. A request made into it keeps no link. */
export async function deleteBooking(db: D1Database, id: number): Promise<boolean> {
  return (await changes(db, 'DELETE FROM booking WHERE id = ?1', id)) === 1
}

export function requestById(db: D1Database, id: number): Promise<RequestRow | null> {
  return first<RequestRow>(db, `${REQUEST} WHERE id = ?1`, id)
}

export function requestRowByReference(
  db: D1Database,
  reference: string,
): Promise<RequestRow | null> {
  return first<RequestRow>(db, `${REQUEST} WHERE reference = ?1`, reference)
}

export function requestsByPhone(db: D1Database, phone: string): Promise<RequestRow[]> {
  return all<RequestRow>(
    db,
    `${REQUEST} WHERE phone = ?1 ORDER BY created_at DESC LIMIT ?2`,
    phone,
    FIND_LIMIT,
  )
}

/** Page `page` (from 1) of the request list: new by arrival, oldest first; then called, newest
 *  first; then closed, most recently closed first (openapi.yaml /staff/requests/page/{n}/). */
export function requestsPage(db: D1Database, page: number): Promise<RequestRow[]> {
  return all<RequestRow>(
    db,
    `${REQUEST}
     ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'called' THEN 1 ELSE 2 END,
       CASE status WHEN 'new' THEN created_at ELSE -coalesce(closed_at, created_at) END, id
     LIMIT ?1 OFFSET ?2`,
    REQUESTS_PER_PAGE,
    (page - 1) * REQUESTS_PER_PAGE,
  )
}

export async function requestCount(db: D1Database): Promise<number> {
  return (await first<{ n: number }>(db, 'SELECT count(*) AS n FROM request'))?.n ?? 0
}

export async function newRequestCount(db: D1Database): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM request WHERE status = 'new'",
  )
  return row?.n ?? 0
}

/** `called` only from `new`: a closed request stays closed. */
export async function markRequestCalled(db: D1Database, id: number): Promise<void> {
  await changes(db, "UPDATE request SET status = 'called' WHERE id = ?1 AND status = 'new'", id)
}

/** `closed_at` is set once and kept on a repeat. */
export async function markRequestClosed(db: D1Database, id: number, at: number): Promise<void> {
  await changes(
    db,
    "UPDATE request SET status = 'closed', closed_at = coalesce(closed_at, ?2) WHERE id = ?1",
    id,
    at,
  )
}

export async function editRequest(
  db: D1Database,
  id: number,
  details: { name: string; phone: string | null; note: string },
): Promise<void> {
  await changes(
    db,
    'UPDATE request SET name = ?2, phone = ?3, note = ?4 WHERE id = ?1',
    id,
    details.name,
    details.phone,
    details.note,
  )
}

export async function deleteRequest(db: D1Database, id: number): Promise<boolean> {
  return (await changes(db, 'DELETE FROM request WHERE id = ?1', id)) === 1
}
