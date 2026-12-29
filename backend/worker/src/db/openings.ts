// The opened days of a calendar (cr-11-T107; openapi.yaml Q21; D59): `opening`, one row for each
// doctor and Tehran day.
import type { TehranDate } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all, first } from './run.js'

export type Openings = ReadonlyMap<TehranDate, { opens: string; closes: string }>

/** The doctor's openings from `from` to `to`, both included: one read of opening_doctor_date. */
export async function openingsOf(
  db: D1Database,
  doctorId: number,
  from: TehranDate,
  to: TehranDate,
): Promise<Openings> {
  const rows = await all<{ date: TehranDate; opens: string; closes: string }>(
    db,
    'SELECT date, opens, closes FROM opening WHERE doctor_id = ?1 AND date >= ?2 AND date <= ?3',
    doctorId,
    from,
    to,
  )
  return new Map(rows.map((r) => [r.date, { opens: r.opens, closes: r.closes }]))
}

export interface OpeningRow {
  id: number
  doctor_id: number
  date: TehranDate
  opens: string
  closes: string
  note: string
}

export function openingById(db: D1Database, id: number): Promise<OpeningRow | null> {
  return first<OpeningRow>(
    db,
    'SELECT id, doctor_id, date, opens, closes, note FROM opening WHERE id = ?1',
    id,
  )
}

/** Every calendar's openings from `from` on, in day order. */
export function openingsFromStatement(db: D1Database, from: TehranDate): D1PreparedStatement {
  return db
    .prepare(
      `SELECT id, doctor_id, date, opens, closes, note FROM opening
       WHERE doctor_id IN (SELECT id FROM doctor) AND date >= ?1 ORDER BY date, doctor_id`,
    )
    .bind(from)
}

export interface NewOpenings {
  doctors: readonly number[]
  date: TehranDate
  opens: string
  closes: string
  note: string
  by: number
  actingAdmin: number | null
  at: number
  /** The day as [from, to) and the new hours, in UTC seconds. */
  day: { from: number; to: number }
  hours: { from: number; to: number }
}

/** One row for each doctor, all or none, in one statement: nothing when the office or one of them
 *  is closed that day, or when an earlier opening of theirs has a booked visit that the new hours
 *  would leave outside. A second opening of a doctor's day replaces the first. */
export function upsertOpeningsStatement(db: D1Database, o: NewOpenings): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO opening (doctor_id, date, opens, closes, note, created_by, acting_admin,
         created_at)
       SELECT j.value, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM json_each(?1) j
       WHERE NOT EXISTS (SELECT 1 FROM closure WHERE starts_at >= ?9 AND starts_at < ?10
           AND (doctor_id IS NULL OR doctor_id IN (SELECT value FROM json_each(?1))))
         AND NOT EXISTS (SELECT 1 FROM opening o JOIN booking b
             ON b.doctor_id = o.doctor_id AND b.status = 'booked'
               AND b.starts_at >= ?9 AND b.starts_at < ?10
           WHERE o.date = ?2 AND o.doctor_id IN (SELECT value FROM json_each(?1))
             AND (b.starts_at < ?11 OR b.ends_at > ?12))
       ON CONFLICT (doctor_id, date) DO UPDATE SET opens = excluded.opens,
         closes = excluded.closes, note = excluded.note, created_by = excluded.created_by,
         acting_admin = excluded.acting_admin, created_at = excluded.created_at`,
    )
    .bind(
      JSON.stringify(o.doctors),
      o.date,
      o.opens,
      o.closes,
      o.note,
      o.by,
      o.actingAdmin,
      o.at,
      o.day.from,
      o.day.to,
      o.hours.from,
      o.hours.to,
    )
}

/** Removes an opening unless its doctor has a booked visit that day. */
export function deleteOpeningStatement(
  db: D1Database,
  id: number,
  day: { from: number; to: number },
): D1PreparedStatement {
  return db
    .prepare(
      `DELETE FROM opening WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM booking b
         WHERE b.doctor_id = opening.doctor_id AND b.status = 'booked'
           AND b.starts_at >= ?2 AND b.starts_at < ?3)`,
    )
    .bind(id, day.from, day.to)
}
