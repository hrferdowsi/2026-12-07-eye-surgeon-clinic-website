// The counts of the home of cards (cr-11-T33; openapi.yaml Q9; R98, BA-106), in one D1 batch. A
// count that a section also shows (messages, requests, follow-ups) comes from the chrome's own
// read (chromeCounts), so the two cannot differ; only what the chrome lacks is read here.
import type { D1Database } from '../bindings.js'
import { switchStateStatement, type SwitchStateRow } from './switches.js'

export interface HomeVisitRow {
  id: number
  starts_at: number
  doctor_id: number
  name: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
}

export interface HomeCounts {
  /** Booked visits of the day, as the day list counts them. */
  visitsToday: number
  /** The day's next visits that have not arrived, at most three. */
  next: HomeVisitRow[]
  /** The login's own open requests to the admin. */
  ownRequests: number
  /** (1.27.6) The day's visits that have arrived or are in examination. */
  inOffice: number
  /** (cr-11-T111) The list of online services, for its reminder. */
  switches: SwitchStateRow[]
}

/** `own`: a doctor's home counts their calendar only (none without one); null: every calendar. */
export async function homeCounts(
  db: D1Database,
  login: number,
  own: number | null,
  day: { from: number; to: number },
  now: number,
): Promise<HomeCounts> {
  const HERE = `status = 'booked' AND starts_at >= ?1 AND starts_at < ?2
    AND (?3 IS NULL OR doctor_id IN (SELECT id FROM doctor WHERE login_id = ?3))`
  const [visits, next, requests, inOffice, switches] = await db.batch([
    db.prepare(`SELECT count(*) AS n FROM booking WHERE ${HERE}`).bind(day.from, day.to, own),
    db
      .prepare(
        `SELECT id, starts_at, doctor_id, name, first_name, last_name, first_name_en, last_name_en
         FROM booking WHERE ${HERE} AND visit_state IS NULL AND ends_at > ?4
         ORDER BY starts_at, id LIMIT 3`,
      )
      .bind(day.from, day.to, own, now),
    db
      .prepare("SELECT count(*) AS n FROM admin_request WHERE status = 'open' AND raised_by = ?1")
      .bind(login),
    db
      .prepare(
        `SELECT count(*) AS n FROM booking
         WHERE ${HERE} AND visit_state IN ('arrived', 'in_exam')`,
      )
      .bind(day.from, day.to, own),
    switchStateStatement(db),
  ])
  return {
    visitsToday: (visits?.results[0] as { n: number } | undefined)?.n ?? 0,
    next: (next?.results ?? []) as HomeVisitRow[],
    ownRequests: (requests?.results[0] as { n: number } | undefined)?.n ?? 0,
    inOffice: (inOffice?.results[0] as { n: number } | undefined)?.n ?? 0,
    switches: (switches?.results ?? []) as SwitchStateRow[],
  }
}
