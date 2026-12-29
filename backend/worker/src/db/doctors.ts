// Calendars (cr-8-T17; architecture 3.9 "Calendars and visits", D39; R68): the `doctor` rows and
// the weekly `doctor_hours` of every doctor but doctor 1, whose hours are the configuration's.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import type { Weekday } from '@clinic/shared/core'
import { all, first } from './run.js'

export interface DoctorRow {
  id: number
  login_id: number | null
  title: 'doctor' | 'optometrist'
  name_fa: string
  name_en: string
  active: 0 | 1
  /** The login's names, when the calendar has a login (a doctor row may carry none of its own). */
  login_fa: string | null
  login_en: string | null
}

export interface HoursRow {
  doctor_id: number
  weekday: Weekday
  opens: string
  closes: string
  slot_minutes: number
}

const DOCTOR = `SELECT d.id, d.login_id, d.title, d.name_fa, d.name_en, d.active,
  l.name_fa AS login_fa, l.name_en AS login_en
  FROM doctor d LEFT JOIN login l ON l.id = d.login_id`

/** Every calendar, doctor 1 first (at most a handful: R68 expects up to 3). */
export function doctors(db: D1Database): Promise<DoctorRow[]> {
  return all<DoctorRow>(db, `${DOCTOR} ORDER BY d.id`)
}

export function doctorById(db: D1Database, id: number): Promise<DoctorRow | null> {
  return first<DoctorRow>(db, `${DOCTOR} WHERE d.id = ?1`, id)
}

/** Every calendar and every weekly hour, for a batch with other reads. */
export const calendarStatements = (db: D1Database): [D1PreparedStatement, D1PreparedStatement] => [
  db.prepare(`${DOCTOR} ORDER BY d.id`),
  db.prepare(
    `SELECT doctor_id, weekday, opens, closes, slot_minutes FROM doctor_hours
     ORDER BY doctor_id, weekday, opens`,
  ),
]

/** The weekly hours of the given doctors, one read. */
export function hoursOf(db: D1Database, ids: readonly number[]): Promise<HoursRow[]> {
  if (ids.length === 0) return Promise.resolve([])
  const marks = ids.map((_, i) => `?${String(i + 1)}`).join(', ')
  return all<HoursRow>(
    db,
    `SELECT doctor_id, weekday, opens, closes, slot_minutes FROM doctor_hours
     WHERE doctor_id IN (${marks}) ORDER BY doctor_id, weekday, opens`,
    ...ids,
  )
}

/** The doctor's hours replaced as a whole (HoursForm): for one batch with its audit line. Doctor
 *  1's hours are the configuration's and are never written (the path's `did` is 2 or more). */
export function replaceHoursStatements(
  db: D1Database,
  doctorId: number,
  hours: readonly { day: Weekday; opens: string; closes: string }[],
  slotMinutes: number,
): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM doctor_hours WHERE doctor_id = ?1 AND doctor_id <> 1').bind(doctorId),
    ...hours.map((h) =>
      db
        .prepare(
          `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
           SELECT ?1, ?2, ?3, ?4, ?5 WHERE ?1 <> 1`,
        )
        .bind(doctorId, h.day, h.opens, h.closes, slotMinutes),
    ),
  ]
}
