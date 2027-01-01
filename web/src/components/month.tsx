// (cr-11-T126; R33a, BA-145, DS-168; schedule.fa.html#days) One month of working days: the pills of
// the thirteen months, and the days as a list below 48rem and as seven columns from there on, the
// same HTML for both. Each day says in words what it is and how many visits it has. The week starts
// on Saturday on both pages, as every week of this site does.
import {
  instantOf,
  portalPaths,
  weekdayOf,
  type CalendarWho,
  type CoreLang,
  type MonthVM,
  type TehranDate,
  type Weekday,
  type WorkDayVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { pillNames } from './months.js'
import { daysDict, type DayTag } from '../i18n/days.js'
import { useStaff, type StaffView } from '../pages/staff/view.js'

const WEEK: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
const LOCALE: Record<CoreLang, string> = { fa: 'fa-IR-u-ca-persian', en: 'en-GB' }
const TAG_CLASS: Record<DayTag, string> = {
  open: 'open',
  closed: 'shut',
  part_closed: 'part',
  opened: 'extra',
}

const formats = new Map<CoreLang, Intl.DateTimeFormat>()
/** A date's day, month name and year in the page's calendar. */
function partsOf(date: TehranDate, lang: CoreLang) {
  let f = formats.get(lang)
  if (f === undefined) {
    f = new Intl.DateTimeFormat(LOCALE[lang], {
      timeZone: 'Asia/Tehran',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    formats.set(lang, f)
  }
  const parts = f.formatToParts(new Date(instantOf(date)))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return { day: get('day'), month: get('month'), year: get('year') }
}

/** "آذر ۱۴۰۵", "December 2026". */
export function monthName(date: TehranDate, lang: CoreLang): string {
  const p = partsOf(date, lang)
  return `${p.month} ${p.year}`
}

/** The months as pills: the first, the last and the first of a new year with their year. */
export function MonthPills({
  months,
  href,
}: {
  months: readonly MonthVM[]
  href: (first: TehranDate) => string
}): ReactElement {
  const { lang } = useStaff()
  const names = pillNames(months, lang)
  return (
    <nav aria-label={daysDict(lang).months}>
      {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops a list's role when
          its numbers are off */}
      <ol className="months" role="list">
        {months.map((m, i) => (
          <li key={m.first}>
            <a href={href(m.first)} aria-current={m.current ? 'true' : undefined}>
              <span>{names[i]?.month}</span>
              {names[i]?.year === '' ? null : <small> {names[i]?.year}</small>}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function StateTag({ state }: { state: WorkDayVM['state'] }): ReactElement | null {
  const { lang } = useStaff()
  if (state === 'none') return null
  return <span className={`tag tag--${TAG_CLASS[state]}`}>{daysDict(lang).tags[state]}</span>
}

export function MustChange({ n }: { n: number }): ReactElement | null {
  const s = useStaff()
  if (n === 0) return null
  return <span className="tag tag--move">{daysDict(s.lang).mustChange(s.n(n), n === 1)}</span>
}

const spans = (s: StaffView, list: WorkDayVM['hours']): string =>
  list.map((h) => daysDict(s.lang).range(s.time(h.from), s.time(h.to))).join(s.t.sep)

/** The line under a day's tag: whose closure, its hours, and the visits on it. */
function detail(s: StaffView, d: WorkDayVM, whose: string): string {
  const w = daysDict(s.lang)
  const visits = w.visits(s.n(d.visits), d.visits === 1)
  const some = (list: (string | null)[]) => list.filter((x) => x !== null).join(' · ')
  switch (d.state) {
    case 'closed':
      return some([
        d.closedBy === 'office' ? w.office : whose,
        d.visits > d.mustChange ? visits : null,
      ])
    case 'part_closed':
      return some([visits, w.closedRange(spans(s, d.closedHours))])
    case 'opened':
      return some([spans(s, d.hours), visits])
    case 'open':
      return visits
    case 'none':
      return d.visits === 0 ? '' : visits
  }
}

export function MonthDays({
  days,
  who,
  chosen,
  whose,
  canChange,
  last,
  label,
}: {
  days: readonly WorkDayVM[]
  who: CalendarWho
  chosen: TehranDate
  /** Whose a doctor's closure is, in words. */
  whose: string
  canChange: boolean
  /** The last day staff may reach; null when the server has not said today's date. */
  last: TehranDate | null
  label: string
}): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const w = daysDict(lang)
  const blanks = days[0] === undefined ? 0 : WEEK.indexOf(weekdayOf(days[0].date))
  // On a phone the days gone by are left out, as drawn; a month that is all gone by shows them.
  const gone = days.every((d) => d.past)
  return (
    // eslint-disable-next-line jsx-a11y/no-redundant-roles -- as above
    <ol className={gone ? 'month month--gone' : 'month'} role="list" aria-label={label}>
      {WEEK.map((d) => (
        <li key={d} className="month__wd" aria-hidden="true">
          {t.weekdays[d]}
        </li>
      ))}
      {Array.from({ length: blanks }, (_, i) => (
        <li key={`b${String(i)}`} className="is-off" aria-hidden="true" />
      ))}
      {days.map((d) => {
        const p = partsOf(d.date, lang)
        const isChosen = d.date === chosen
        const links = canChange && !d.past && (last === null || d.date <= last)
        const line = detail(s, d, whose)
        // A closed day is opened from the buttons under the month, which act on the chosen day;
        // any other day leads to its form.
        const toClose = d.state !== 'none'
        const href =
          d.state === 'closed'
            ? `${portalPaths.staff.daysOf(lang, d.date, who)}#day`
            : portalPaths.staff.dayForm(lang, d.date, who, toClose ? 'close' : 'open')
        const inside = (
          <>
            <b>
              <span className="md__wd">{t.weekdays[weekdayOf(d.date)]} </span>
              {p.day}
              <span className="vh"> {p.month}</span>
            </b>{' '}
            <StateTag state={d.state} /> {line === '' ? null : <small>{line}</small>}{' '}
            <MustChange n={d.mustChange} />
            {links && d.state !== 'closed' ? (
              <span className="vh">: {toClose ? w.close : w.open}</span>
            ) : null}
          </>
        )
        const off = d.state === 'none' && d.visits === 0
        const className = [off ? 'is-off' : '', d.past ? 'is-past' : ''].filter(Boolean).join(' ')
        return (
          <li key={d.date} className={className === '' ? undefined : className}>
            {links ? (
              <a className="md" href={href} aria-current={isChosen ? 'date' : undefined}>
                {inside}
              </a>
            ) : (
              <span
                className={d.past ? 'md md--past' : 'md'}
                aria-current={isChosen ? 'date' : undefined}
              >
                {inside}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
