// The admin's clinic and success figures (cr-8-T39 part 2; R85, R97; BA-77, BA-88; marketing
// K9 to K16; openapi.yaml /{plang}/staff/admin/figures/). Every figure is an SQL aggregate over
// the chosen period, read in one D1 batch; nothing is stored. A period is at most 366 days.
import {
  fromJalali,
  instantOf,
  jalaliMonthLength,
  jalaliOf,
  one,
  readDate,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type TehranDate,
} from '@clinic/shared/core'
import { addDays, seconds } from '@clinic/backend/pure'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'

/** The longest period (R85, openapi: longer is 422 `to` invalid). */
export const FIGURES_MAX_DAYS = 366
/** Comments shown at most (P15). */
export const COMMENTS_MAX = 50
/** Referral rows shown at most (P15). */
export const SOURCES_MAX = 50
/** Tehran is UTC+3:30 all year (shared/src/time.ts). */
const TEHRAN_OFFSET = 12_600

export interface FiguresPeriod {
  from: TehranDate
  to: TehranDate
  /** One calendar, or null for all. */
  doctor: number | null
}

/** The current Jalali month in Tehran, all doctors (the GET). */
export function currentMonth(today: TehranDate): FiguresPeriod {
  const j = jalaliOf(today)
  const from = fromJalali(j.year, j.month, 1) ?? today
  const to = fromJalali(j.year, j.month, jalaliMonthLength(j.year, j.month)) ?? today
  return { from, to, doctor: null }
}

const days = (from: TehranDate, to: TehranDate): number =>
  Math.round((seconds(instantOf(to)) - seconds(instantOf(from))) / 86_400) + 1

const DATE_FIELDS = ['from_year', 'from_month', 'from_day', 'to_year', 'to_month', 'to_day']

/** (1.17.0, change request figures-form) The period shown, as the form's fields: the dates in
 *  the page's calendar (Jalali on a Persian page, Gregorian on an English one, P16) and the
 *  doctor's id or ''. */
export function periodFields(period: FiguresPeriod, lang: CoreLang): FormValues {
  const values: FormValues = { doctor: period.doctor === null ? '' : String(period.doctor) }
  for (const side of ['from', 'to'] as const) {
    const date = period[side]
    const parts =
      lang === 'fa'
        ? jalaliOf(date)
        : {
            year: Number(date.slice(0, 4)),
            month: Number(date.slice(5, 7)),
            day: Number(date.slice(8, 10)),
          }
    values[`${side}_year`] = String(parts.year)
    values[`${side}_month`] = String(parts.month)
    values[`${side}_day`] = String(parts.day)
  }
  return values
}

/** The POST: both dates (Jalali on a Persian page, Gregorian on an English one, P16), `to` not
 *  before `from` and at most 366 days on (else `to` invalid), and a doctor of the list or ''. */
export function figuresForm(
  body: FormBody,
  lang: CoreLang,
  doctorIds: readonly number[],
):
  | { ok: true; period: FiguresPeriod; values: FormValues }
  | { ok: false; errors: FieldError[]; values: FormValues } {
  const values: FormValues = {}
  for (const name of DATE_FIELDS) values[name as keyof FormValues] = one(body, name).trim()
  values.doctor = one(body, 'doctor').trim()
  const errors: FieldError[] = []
  const [from, to] = (['from', 'to'] as const).map((side) => {
    const read = readDate(
      {
        year: one(body, `${side}_year`),
        month: one(body, `${side}_month`),
        day: one(body, `${side}_day`),
      },
      lang,
    )
    if (!read.ok) errors.push({ field: side, code: read.empty ? 'required' : 'invalid' })
    return read.ok ? read.date : null
  })
  if (from && to && (to < from || days(from, to) > FIGURES_MAX_DAYS)) {
    errors.push({ field: 'to', code: 'invalid' })
  }
  const asked = Number(one(body, 'doctor'))
  const doctor = doctorIds.includes(asked) ? asked : null
  if (errors.length > 0 || !from || !to) return { ok: false, errors, values }
  return { ok: true, period: { from, to, doctor }, values }
}

export interface FiguresRows {
  byStatus: {
    doctor_id: number
    booked: number
    seen: number
    no_show: number
    cancelled: number
  }[]
  newPatients: number
  paymentsByDay: { date: TehranDate; total: number; count: number }[]
  paymentsByMethod: { method: string; total: number }[]
  free: number
  adjusted: number
  seenSurgical: number
  seenRoutine: number
  reachedRecommended: number
  reachedBooked: number
  bookedBySource: { source: string; referrer: string; count: number }[]
  followUpsDue: number
  followUpsBooked: number
  satisfaction: { answer: string; n: number }[]
  comments: { at: number; doctor_id: number; answer: string; comment: string }[]
  minutesArrivedToExam: number | null
}

/** The surgical pathway's stages, consultation and later (R93, R97). */
const SURGICAL = `('consultation', 'recommended', 'surgery_booked', 'operated', 'follow_up_done')`

/** R103, contract Q11 (h): a record the figures count, `t` its patient row. One deleted at the
 *  patient's request has a `patient_erasure` row and stays in the totals; one deleted as a mistake
 *  or duplicate (R64) has none and stays out. */
const counted = (t: string): string =>
  `(${t}.deleted_at IS NULL
     OR EXISTS (SELECT 1 FROM patient_erasure x WHERE x.patient_id = ${t}.id))`

/** Every figure of the period, one batch. The seen visits split surgical and routine are those
 *  of the chosen calendar, or of calendar 1 (R97: Dr Ferdousi) when all are shown. Payments by
 *  day and by method are sums of the amounts paid (state paid or part), in toman. */
export async function figuresOf(db: D1Database, p: FiguresPeriod): Promise<FiguresRows> {
  const from = seconds(instantOf(p.from))
  const to = seconds(instantOf(addDays(p.to, 1)))
  const q = (sql: string, ...values: D1Value[]): D1PreparedStatement =>
    db.prepare(sql).bind(...values)
  // ?1 from, ?2 to (seconds, `to` exclusive); ?3 the doctor or null.
  const inRange = (column: string) => `${column} >= ?1 AND ${column} < ?2`
  const results = await db.batch([
    q(
      `SELECT coalesce(doctor_id, 1) AS doctor_id, sum(status = 'booked') AS booked,
         sum(status = 'booked' AND visit_state IS 'seen') AS seen,
         sum(status = 'booked' AND visit_state IS 'no_show') AS no_show,
         sum(status = 'cancelled') AS cancelled
       FROM booking WHERE ${inRange('starts_at')} AND (?3 IS NULL OR doctor_id = ?3)
       GROUP BY 1 ORDER BY 1`,
      from,
      to,
      p.doctor,
    ),
    q(
      `SELECT count(*) AS n FROM patient p WHERE ${inRange('p.created_at')}
         AND p.merged_into IS NULL AND ${counted('p')}`,
      from,
      to,
    ),
    q(
      `SELECT date(pa.created_at + ${String(TEHRAN_OFFSET)}, 'unixepoch') AS date,
         coalesce(sum(pa.amount), 0) AS total, count(*) AS count
       FROM payment pa JOIN booking b ON b.id = pa.booking_id
       WHERE ${inRange('pa.created_at')} AND pa.state <> 'unpaid'
         AND (?3 IS NULL OR b.doctor_id = ?3)
       GROUP BY 1 ORDER BY 1`,
      from,
      to,
      p.doctor,
    ),
    q(
      `SELECT pa.method, coalesce(sum(pa.amount), 0) AS total
       FROM payment pa JOIN booking b ON b.id = pa.booking_id
       WHERE ${inRange('pa.created_at')} AND pa.state <> 'unpaid' AND pa.method IS NOT NULL
         AND (?3 IS NULL OR b.doctor_id = ?3)
       GROUP BY 1`,
      from,
      to,
      p.doctor,
    ),
    q(
      `SELECT coalesce(sum(f.kind = 'free'), 0) AS free, coalesce(sum(f.kind = 'adjust'), 0) AS adjusted
       FROM fee_adjustment f JOIN booking b ON b.id = f.booking_id
       WHERE ${inRange('b.starts_at')} AND (?3 IS NULL OR b.doctor_id = ?3)`,
      from,
      to,
      p.doctor,
    ),
    // R97: a seen visit is on the surgical pathway when the record's stage, as it stood at the
    // end of the visit's Tehran day, is "consultation" or later.
    q(
      `SELECT coalesce(sum(stage IN ${SURGICAL}), 0) AS surgical,
         coalesce(sum(stage IS NULL OR stage NOT IN ${SURGICAL}), 0) AS routine
       FROM (SELECT (SELECT e.stage FROM pathway_event e WHERE e.patient_id = b.patient_id
           AND e.at < ((b.starts_at + ${String(TEHRAN_OFFSET)}) / 86400 + 1) * 86400
             - ${String(TEHRAN_OFFSET)}
           ORDER BY e.at DESC, e.id DESC LIMIT 1) AS stage
         FROM booking b WHERE ${inRange('b.starts_at')} AND b.status = 'booked'
           AND b.visit_state = 'seen' AND b.doctor_id = ?3)`,
      from,
      to,
      p.doctor ?? 1,
    ),
    q(
      `SELECT count(DISTINCT CASE WHEN e.stage = 'recommended' THEN e.patient_id END) AS recommended,
         count(DISTINCT CASE WHEN e.stage = 'surgery_booked' THEN e.patient_id END) AS booked
       FROM pathway_event e JOIN patient p ON p.id = e.patient_id
       WHERE e.stage IN ('recommended', 'surgery_booked') AND ${inRange('e.at')}
         AND ${counted('p')}`,
      from,
      to,
    ),
    q(
      `SELECT coalesce(p.referral_source, 'none') AS source, p.referral_name AS referrer,
         count(DISTINCT e.patient_id) AS count
       FROM pathway_event e JOIN patient p ON p.id = e.patient_id
       WHERE e.stage = 'surgery_booked' AND ${inRange('e.at')} AND ${counted('p')}
       GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT ${String(SOURCES_MAX)}`,
      from,
      to,
    ),
    q(
      `SELECT count(*) AS due, coalesce(sum(f.booking_id IS NOT NULL), 0) AS booked
       FROM follow_up f JOIN patient p ON p.id = f.patient_id
       WHERE f.due_on >= ?1 AND f.due_on <= ?2 AND f.cleared_at IS NULL
         AND ${counted('p')}
         AND (p.deleted_at IS NULL
           OR f.due_on <= date(p.deleted_at + ${String(TEHRAN_OFFSET)}, 'unixepoch'))`,
      p.from,
      p.to,
    ),
    q(
      `SELECT answer, count(*) AS n FROM satisfaction
       WHERE ${inRange('at')} AND (?3 IS NULL OR doctor_id = ?3) GROUP BY 1`,
      from,
      to,
      p.doctor,
    ),
    q(
      `SELECT at, doctor_id, answer, comment FROM satisfaction
       WHERE ${inRange('at')} AND comment <> '' AND (?3 IS NULL OR doctor_id = ?3)
       ORDER BY at DESC, id DESC LIMIT ${String(COMMENTS_MAX)}`,
      from,
      to,
      p.doctor,
    ),
    q(
      `SELECT avg((in_exam_at - arrived_at) / 60.0) AS minutes FROM booking
       WHERE ${inRange('starts_at')} AND arrived_at IS NOT NULL AND in_exam_at >= arrived_at
         AND (?3 IS NULL OR doctor_id = ?3)`,
      from,
      to,
      p.doctor,
    ),
  ])
  const r = <T>(i: number): T[] => (results[i]?.results ?? []) as T[]
  const split = r<{ surgical: number; routine: number }>(5)[0]
  const reached = r<{ recommended: number; booked: number }>(6)[0]
  const follow = r<{ due: number; booked: number }>(8)[0]
  const fee = r<{ free: number; adjusted: number }>(4)[0]
  const minutes = r<{ minutes: number | null }>(11)[0]?.minutes ?? null
  return {
    byStatus: r(0),
    newPatients: r<{ n: number }>(1)[0]?.n ?? 0,
    paymentsByDay: r(2),
    paymentsByMethod: r(3),
    free: fee?.free ?? 0,
    adjusted: fee?.adjusted ?? 0,
    seenSurgical: split?.surgical ?? 0,
    seenRoutine: split?.routine ?? 0,
    reachedRecommended: reached?.recommended ?? 0,
    reachedBooked: reached?.booked ?? 0,
    bookedBySource: r(7),
    followUpsDue: follow?.due ?? 0,
    followUpsBooked: follow?.booked ?? 0,
    satisfaction: r(9),
    comments: r(10),
    minutesArrivedToExam: minutes === null ? null : Math.round(minutes * 10) / 10,
  }
}
