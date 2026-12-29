// Calendars as the diary uses them (cr-8-T17; D39; R68, R91): a doctor row with its hours, the
// routine calendar the configuration names, and a doctor as a StaffRef.
import { windowAt } from '@clinic/backend/pure'
import type { CoreLang, SiteConfig, StaffRef } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { doctorById, doctors, hoursOf, type DoctorRow, type HoursRow } from '../db/doctors.js'
import { openingsOf } from '../db/openings.js'
import { gridFor, mainCal, type Cal, type Hours } from './hours.js'

/** The hours of a doctor from its rows; doctor 1's are the configuration's (D39). */
function hoursFrom(config: SiteConfig, d: DoctorRow, rows: readonly HoursRow[]): Hours {
  if (d.id === 1) return mainCal(config).hours
  const own = rows.filter((r) => r.doctor_id === d.id)
  return {
    spans: own.map((r) => ({ day: r.weekday, opens: r.opens, closes: r.closes })),
    slotMinutes: own[0]?.slot_minutes ?? config.booking.slot_minutes,
  }
}

export interface DoctorCal extends Cal {
  doctor: DoctorRow
}

/** The calendars of doctor rows with their hours rows. */
export function calendarsFrom(
  config: SiteConfig,
  list: readonly DoctorRow[],
  rows: readonly HoursRow[],
): DoctorCal[] {
  return list.map((d) => ({ doctorId: d.id, doctor: d, hours: hoursFrom(config, d, rows) }))
}

/** A calendar by doctor id, or null when there is no such doctor (404). */
export async function calendarOf(
  db: D1Database,
  config: SiteConfig,
  id: number,
): Promise<DoctorCal | null> {
  const [d, rows] = await Promise.all([doctorById(db, id), hoursOf(db, [id])])
  if (d === null) return null
  return { doctorId: d.id, doctor: d, hours: hoursFrom(config, d, rows) }
}

/** Every calendar with its hours, doctor 1 first. Two reads. */
export async function allCalendars(db: D1Database, config: SiteConfig): Promise<DoctorCal[]> {
  const list = await doctors(db)
  const rows = await hoursOf(
    db,
    list.map((d) => d.id),
  )
  return calendarsFrom(config, list, rows)
}

/** R91, openapi `/{lang}/booking/routine/`: the first active doctor with the title that
 *  `portal.routing.routine` names who has hours; null when there is none (the office number).
 *  (1.27.5, Q21) Hours: weekly hours, or an opening on a day a patient may still book. */
export async function routineCalendar(
  db: D1Database,
  config: SiteConfig,
  now: number,
): Promise<DoctorCal | null> {
  const title = config.portal.routing.routine
  const window = windowAt(config, now)
  for (const c of await allCalendars(db, config)) {
    if (c.doctor.active !== 1 || c.doctor.title !== title) continue
    if (c.hours.spans.length > 0) return c
    const openings = await openingsOf(db, c.doctorId, window.today, window.lastDate)
    const open = [...openings.keys()].some((date) =>
      gridFor(c.hours, date, openings).some((start) => start >= window.earliest),
    )
    if (open) return c
  }
  return null
}

/** A doctor as a StaffRef: doctor 1's name is the configured one (R5); other calendars carry
 *  their own, or their login's. */
export function doctorRef(config: SiteConfig, d: DoctorRow, lang: CoreLang): StaffRef {
  const own = lang === 'fa' ? d.name_fa : d.name_en
  const login = (lang === 'fa' ? d.login_fa : d.login_en) ?? ''
  return {
    id: d.id,
    name: own || login || (d.id === 1 ? config.doctor.name[lang] : ''),
    role: 'doctor',
    title: d.title,
  }
}
