// The opened days of a calendar (cr-11-T107; openapi.yaml Q21; D59): `opening`, one row for each
// doctor and Tehran day.
import type { TehranDate } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { all } from './run.js'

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
