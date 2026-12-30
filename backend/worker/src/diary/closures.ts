// Working days (cr-11-T108; openapi.yaml Q21, R33, R33a; BA-145, BA-147): the month of the office
// or of one doctor, closing a day, a run or some hours, reopening one day, and opened days.
// Closing never cancels and never moves a booking. A run is one closure for each of its days.
import { addDays, instantAt, seconds, windowAt } from '@clinic/backend/pure'
import {
  fromSlotValue,
  instantOf,
  jalaliOf,
  fromJalali,
  jalaliMonthLength,
  monthsAhead,
  tehranDate,
  weekdayOf,
  type CalendarWho,
  type ClosureRowVM,
  type CoreLang,
  type DaySpanVM,
  type MonthVM,
  type MustChangeVM,
  type Role,
  type SiteConfig,
  type StaffRef,
  type TehranDate,
  type WorkDayVM,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  calendarStatements,
  closuresStartingStatement,
  marksFrom,
  marksStatement,
  openingsFromStatement,
  visitsStartingStatement,
  type DayClosureRow,
  type DayVisitRow,
  type DoctorRow,
  type HoursRow,
  type MarkRow,
  type OpeningRow,
  type Span,
} from '../db/index.js'
import { calendarsFrom, doctorRef, type DoctorCal } from './doctors.js'

/** How far back the month view goes (openapi `/staff/closures/{date}/{who}/`). */
export const MONTHS_BACK = 24

export const dayStartOf = (date: TehranDate): number => seconds(instantOf(date))

/** A Tehran day as [from, to) in UTC seconds. */
export const daySpan = (date: TehranDate): { from: number; to: number } => {
  const from = dayStartOf(date)
  return { from, to: from + 86_400 }
}

export function timeOn(date: TehranDate, hhmm: string): number {
  const instant = fromSlotValue(`${date}T${hhmm}`)
  if (instant === null) throw new Error('a time checked by the form')
  return seconds(instant)
}

/** The month of the page's calendar that holds `date`: Jalali on a Persian page. */
export function monthOf(lang: CoreLang, date: TehranDate): { first: TehranDate; last: TehranDate } {
  if (lang === 'fa') {
    const { year, month } = jalaliOf(date)
    const first = fromJalali(year, month, 1)
    const last = fromJalali(year, month, jalaliMonthLength(year, month))
    if (first === null || last === null) throw new Error('month: out of the calendar')
    return { first, last }
  }
  const first = `${date.slice(0, 7)}-01`
  return { first, last: addDays(monthsAhead(first, 1), -1) }
}

/** The thirteen months staff may reach, this one first. */
export function monthChoices(lang: CoreLang, today: TehranDate, shown: TehranDate): MonthVM[] {
  const months: MonthVM[] = []
  let first = monthOf(lang, today).first
  for (let i = 0; i <= 12; i += 1) {
    const month = monthOf(lang, first)
    months.push({ first, current: shown >= month.first && shown <= month.last })
    first = addDays(month.last, 1)
  }
  return months
}

export interface MonthData {
  calendars: DoctorCal[]
  closures: DayClosureRow[]
  openings: OpeningRow[]
  visits: DayVisitRow[]
  /** (Q22) How many visits each closure has marked, and which visits those are. */
  marked: ReadonlyMap<number, number>
  markedVisits: ReadonlySet<number>
}

/** Everything the working-days pages read, in one batch of indexed reads: the visits of
 *  [first, last], the openings and closures from the earlier of `first` and today on. */
export async function monthData(
  db: D1Database,
  config: SiteConfig,
  now: number,
  first: TehranDate,
  last: TehranDate,
): Promise<MonthData> {
  const today = windowAt(config, now).today
  const from = first < today ? first : today
  const end = addDays(monthsAhead(today, config.booking.staff_months_ahead), 1)
  const to = last >= end ? addDays(last, 1) : end
  const [doctorList, hours, closures, openings, visits, marked] = await db.batch([
    ...calendarStatements(db),
    closuresStartingStatement(db, dayStartOf(from), dayStartOf(to)),
    openingsFromStatement(db, from),
    visitsStartingStatement(db, dayStartOf(first), daySpan(last).to),
    marksStatement(db),
  ])
  const rowsOf = <T>(r: { results: unknown[] } | undefined): T[] => (r?.results ?? []) as T[]
  const marks = rowsOf<MarkRow>(marked)
  const perClosure = new Map<number, number>()
  for (const m of marks) perClosure.set(m.closure_id, (perClosure.get(m.closure_id) ?? 0) + 1)
  return {
    calendars: calendarsFrom(config, rowsOf<DoctorRow>(doctorList), rowsOf<HoursRow>(hours)),
    closures: rowsOf(closures),
    openings: rowsOf(openings),
    visits: rowsOf(visits),
    marked: perClosure,
    markedVisits: new Set(marks.map((m) => m.id)),
  }
}

/** (cr-11-T112, Q22; MustChangeVM) For the homes of the admin and the assistants: the visits
 *  from today on whose time must change, and the day of the first. Null for any other role and
 *  at none. */
export async function mustChangeFor(
  db: D1Database,
  role: Role,
  now: number,
): Promise<MustChangeVM | null> {
  if (role !== 'admin' && role !== 'assistant') return null
  const { n, first } = await marksFrom(db, dayStartOf(tehranDate(instantAt(now))))
  return first === null ? null : { count: n, first: tehranDate(instantAt(first)) }
}

/** Spans sorted and joined where they meet. */
function joined(spans: readonly Span[]): Span[] {
  const out: Span[] = []
  for (const s of [...spans].sort((a, b) => a.starts_at - b.starts_at)) {
    const prev = out.at(-1)
    if (prev !== undefined && s.starts_at <= prev.ends_at) {
      prev.ends_at = Math.max(prev.ends_at, s.ends_at)
    } else out.push({ starts_at: s.starts_at, ends_at: s.ends_at })
  }
  return out
}

/** A doctor's hours that day: its opening when it has one, else the weekly hours, never both. */
function hoursOn(
  cal: DoctorCal,
  date: TehranDate,
  openings: readonly OpeningRow[],
): { spans: Span[]; opened: boolean } {
  const opening = openings.find((o) => o.doctor_id === cal.doctorId && o.date === date)
  const day = weekdayOf(date)
  const hours = opening === undefined ? cal.hours.spans.filter((s) => s.day === day) : [opening]
  return {
    spans: hours.map((h) => ({
      starts_at: timeOn(date, h.opens),
      ends_at: timeOn(date, h.closes),
    })),
    opened: opening !== undefined,
  }
}

/** The calendars a view is made of: one doctor, or every active one for the office. */
const shownBy = (data: MonthData, who: CalendarWho): DoctorCal[] =>
  data.calendars.filter((c) => (who === 'office' ? c.doctor.active === 1 : c.doctorId === who))

const spanVM = (s: Span): DaySpanVM => ({
  from: instantAt(s.starts_at),
  to: instantAt(s.ends_at),
})

const overlapping = (a: Span, b: Span): boolean =>
  a.starts_at < b.ends_at && a.ends_at > b.starts_at

const onDay = <T extends Span>(rows: readonly T[], date: TehranDate): T[] => {
  const { from, to } = daySpan(date)
  return rows.filter((r) => r.starts_at >= from && r.starts_at < to)
}

const isWholeDay = (c: Span, date: TehranDate): boolean => {
  const { from, to } = daySpan(date)
  return c.starts_at <= from && c.ends_at >= to
}

export function workDay(
  data: MonthData,
  who: CalendarWho,
  date: TehranDate,
  today: TehranDate,
): WorkDayVM {
  const calendars = shownBy(data, who).map((c) => hoursOn(c, date, data.openings))
  const hours = joined(calendars.flatMap((c) => c.spans))
  const closed = onDay(data.closures, date).filter(
    (c) => c.doctor_id === null || c.doctor_id === who,
  )
  const closedSpans = joined(closed)
  const covered =
    hours.length > 0 &&
    hours.every((h) =>
      closedSpans.some((c) => c.starts_at <= h.starts_at && c.ends_at >= h.ends_at),
    )
  const opened =
    calendars.some((c) => c.opened) && calendars.every((c) => c.opened || c.spans.length === 0)
  let state: WorkDayVM['state'] = opened ? 'opened' : hours.length > 0 ? 'open' : 'none'
  if (covered || closed.some((c) => isWholeDay(c, date))) state = 'closed'
  else if (closed.length > 0) state = 'part_closed'
  const visits = onDay(data.visits, date).filter((v) => who === 'office' || v.doctor_id === who)
  return {
    date,
    state,
    closedBy:
      closed.length === 0 ? null : closed.some((c) => c.doctor_id === null) ? 'office' : 'doctor',
    hours: hours.map(spanVM),
    closedHours: closedSpans.map(spanVM),
    visits: visits.length,
    mustChange: visits.filter((v) => data.markedVisits.has(v.id)).length,
    past: date < today,
  }
}

/** The closure that still takes hours from a day after one of its closures was reopened on `who`'s
 *  calendar (StaffDaysVM.stillClosed): the office's first, then a whole day, then the earliest. */
export function stillClosedOn(
  data: MonthData,
  who: CalendarWho,
  date: TehranDate,
): DayClosureRow | null {
  const calendars = shownBy(data, who)
  const takes = (c: DayClosureRow): boolean => {
    const affected =
      c.doctor_id === null ? calendars : calendars.filter((x) => x.doctorId === c.doctor_id)
    return affected.some((x) =>
      hoursOn(x, date, data.openings).spans.some((h) => overlapping(h, c)),
    )
  }
  const rank = (c: DayClosureRow) =>
    [c.doctor_id === null ? 0 : 1, isWholeDay(c, date) ? 0 : 1, c.starts_at] as const
  const left = onDay(data.closures, date)
    .filter((c) => who === 'office' || c.doctor_id === null || c.doctor_id === who)
    .filter(takes)
    .sort((a, b) => {
      const [x, y] = [rank(a), rank(b)]
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
    })
  return left[0] ?? null
}

export const refOfDoctor = (
  config: SiteConfig,
  data: Pick<MonthData, 'calendars'>,
  id: number,
  lang: CoreLang,
): StaffRef | null => {
  const found = data.calendars.find((c) => c.doctorId === id)
  return found === undefined ? null : doctorRef(config, found.doctor, lang)
}

export const hoursVM = (date: TehranDate, c: Span): DaySpanVM | null =>
  isWholeDay(c, date) ? null : spanVM(c)

/** The closed days as rows of the page: the closures of one run (same author, moment, calendar,
 *  note and hours) are one row. `mayReopen` says whose controls the reader has. */
export function closureRows(
  config: SiteConfig,
  data: MonthData,
  closures: readonly DayClosureRow[],
  lang: CoreLang,
  mayReopen: (doctorId: number | null) => boolean,
): ClosureRowVM[] {
  const groups = new Map<string, { first: DayClosureRow; rows: ClosureRowVM['days'] }>()
  for (const c of closures) {
    const date = tehranDate(instantAt(c.starts_at))
    const start = dayStartOf(date)
    const key = JSON.stringify([
      c.created_at,
      c.created_by,
      c.doctor_id,
      c.note,
      c.starts_at - start,
      c.ends_at - start,
    ])
    const calendars = shownBy(data, c.doctor_id ?? 'office')
    const works = calendars.some((x) => hoursOn(x, date, data.openings).spans.length > 0)
    const group = groups.get(key) ?? { first: c, rows: [] }
    group.rows.push({ id: c.id, date, works, mustChange: data.marked.get(c.id) ?? 0 })
    groups.set(key, group)
  }
  return [...groups.values()].map(({ first, rows }) => {
    const from = rows[0]?.date ?? ''
    return {
      days: rows,
      doctor: first.doctor_id === null ? null : refOfDoctor(config, data, first.doctor_id, lang),
      from,
      to: rows.at(-1)?.date ?? from,
      hours: hoursVM(from, first),
      note: first.note,
      canReopen: mayReopen(first.doctor_id),
    }
  })
}
