// (cr-11-T126, cr-11-T127; S18, R33a, R33b, R68a; BA-145 to BA-147, BA-157; DS-168 to DS-170;
// schedule.fa.html#days, #my-days, #my-days-opto and #states; openapi Q21, Q22) Working days: the
// month of the office or of one doctor, the two buttons for the chosen day, the closed days with a
// button for each, and the days opened outside the weekly hours. A doctor has the same page for
// their own calendar; what is not theirs to change stands without a control, with whom to ask.
// Also here: what the forms to close and to open a day share with this page.
import {
  instantOf,
  monthsAhead,
  portalPaths,
  type ClosureRowVM,
  type DaySpanVM,
  type OpeningRowVM,
  type StaffDaysVM,
  type StaffRef,
  type TehranDate,
  type Weekday,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { MonthDays, MonthPills, MustChange, StateTag, monthName } from '../../components/month.js'
import { BackLink } from '../../components/portal-chrome.js'
import { daysDict } from '../../i18n/days.js'
import { hoursDict } from '../../i18n/hours.js'
import {
  ActionForm,
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  fid,
  focusField,
  invalid,
  val,
} from './parts.js'
import type { StaffForm } from './parts.js'
import { StaffViewProvider, useStaff, type StaffView } from './view.js'

const WEEK: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

/** A doctor's name, an optometrist's with the title. */
export const doctorName = (s: StaffView, d: StaffRef): string =>
  d.title === 'optometrist' ? daysDict(s.lang).optometrist(d.name) : d.name

const hoursText = (s: StaffView, h: DaySpanVM): string =>
  daysDict(s.lang).range(s.time(h.from), s.time(h.to))

/** «دوشنبه ۲۳ آذر، ۱۷:۰۰ تا ۱۸:۰۰», "Monday 14 December to Wednesday 16 December, the whole day". */
const periodOf = (s: StaffView, c: ClosureRowVM): string =>
  c.from === c.to ? s.dayOf(c.from) : daysDict(s.lang).run(s.dayOf(c.from), s.dayOf(c.to))

/** The frame of the three pages. A doctor has no "Office schedule" section: the day belongs to
 *  their visits (as drawn). `notice`: this page's own sentence in place of the general word. */
export function DaysFrame({
  chrome,
  ownNotice = false,
  children,
}: {
  chrome: StaffDaysVM['chrome']
  ownNotice?: boolean
  children: ReactNode
}): ReactElement {
  const s = useStaff()
  const frame = (
    <StaffFrame
      chrome={chrome}
      tab={chrome.me.role === 'doctor' ? 'day' : 'closures'}
      // A doctor's own hours lead back here (R68a).
      notice={chrome.notice === 'hours_saved' ? hoursDict(s.lang).savedOwn : null}
    >
      {children}
    </StaffFrame>
  )
  if (!ownNotice || s.portal === null) return frame
  return (
    <StaffViewProvider value={{ ...s, portal: { ...s.portal, notice: null } }}>
      {frame}
    </StaffViewProvider>
  )
}

/** The answer to a closing, an opening or a reopening, from what the page holds (decision 2 of
 *  c6-frontend-3-open-points; DS-169). Null: the general word of the notice is all that is true. */
export function daysNotice(
  s: StaffView,
  vm: StaffDaysVM,
): { kind: 'success' | 'warning'; text: string } | null {
  const n = daysDict(s.lang).notices
  const date = s.dayOf(vm.chosen)
  switch (vm.chrome.notice) {
    case 'day_closed': {
      // The closing just made starts on the chosen day; with several, only a whole day is named.
      const made = vm.closures.filter(
        (c) =>
          c.days[0]?.date === vm.chosen &&
          (vm.who === 'office' ? c.doctor === null : c.doctor?.id === vm.who),
      )
      const [only] = made
      const what =
        made.length === 1 && only !== undefined
          ? `${periodOf(s, only)}${only.hours === null ? '' : `${s.t.sep}${hoursText(s, only.hours)}`}`
          : made.some((c) => c.hours === null)
            ? date
            : null
      if (what === null) return null
      const doctor = made[0]?.doctor ?? null
      return {
        kind: 'success',
        text: doctor === null ? n.closedOffice(what) : n.closedDoctor(what, doctorName(s, doctor)),
      }
    }
    case 'day_opened':
      return { kind: 'success', text: n.opened(date) }
    case 'opening_removed':
      return { kind: 'success', text: n.removed(date) }
    case 'day_reopened': {
      const count = vm.days.find((d) => d.date === vm.chosen)?.mustChange ?? 0
      if (count > 0) return { kind: 'warning', text: n.still(s.n(count), date, count === 1) }
      const still = vm.stillClosed
      if (still === null) return { kind: 'success', text: n.opened(date) }
      const who = still.doctor === null ? n.officeWho : doctorName(s, still.doctor)
      const hours =
        still.hours === null ? '' : n.hours(s.time(still.hours.from), s.time(still.hours.to))
      return { kind: 'warning', text: n.stillFor(date, `${who}${hours}`) }
    }
    default:
      return null
  }
}

/** Reopens one day. The browser sends it: the page it lands on takes the one-shot notice. */
function Reopen({
  id,
  label,
  csrf,
  describedBy,
}: {
  id: number
  label: string
  csrf: string
  describedBy?: string
}): ReactElement {
  const s = useStaff()
  return (
    <ActionForm
      plain
      action={portalPaths.staff.reopenDay(s.lang, id)}
      csrf={csrf}
      label={label}
      className={describedBy === undefined ? 'btn btn--line btn--s' : 'btn btn--line'}
      {...(describedBy === undefined ? {} : { describedBy })}
    />
  )
}

/** The closed days: a run is one row with its days under it, each with its own button. A day of a
 *  run outside the working hours is reopened from the month (contract, ClosureDayVM.works). */
export function ClosedDays({
  rows,
  csrf,
  mine = null,
}: {
  rows: readonly ClosureRowVM[]
  csrf: string
  /** The reader's own calendar. */
  mine?: number | null
}): ReactElement | null {
  const s = useStaff()
  const w = daysDict(s.lang)
  if (rows.length === 0) return null
  return (
    <section className="stack closedlist" aria-labelledby="closed-h">
      <h2 id="closed-h" className="h-staff">
        {w.closedList}
      </h2>
      <ol className="rows">
        {rows.map((c) => {
          const [first] = c.days
          if (first === undefined) return null
          const works = c.days.filter((d) => d.works)
          const listed = works.length > 0 ? works : c.days
          const run = c.days.length > 1
          return (
            <li key={first.id} className={run ? 'row row--plain row--run' : 'row row--plain'}>
              <div className="row__main">
                <p className="row__name">
                  {periodOf(s, c)}
                  {s.t.sep}
                  {c.hours === null ? w.wholeDay : hoursText(s, c.hours)}
                  {run ? null : <MustChange n={first.mustChange} />}
                </p>
                <p className="row__meta">
                  <span>
                    {c.doctor === null
                      ? w.office
                      : c.doctor.id === mine
                        ? w.onlyYou
                        : w.only(doctorName(s, c.doctor))}
                  </span>
                  {c.note === '' ? null : (
                    <span>
                      {w.note} <bdi dir="auto">{c.note}</bdi>
                    </span>
                  )}
                </p>
              </div>
              {run ? (
                // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari, as in month.tsx
                <ul className="runs" role="list">
                  {listed.map((d) => (
                    <li key={d.id}>
                      <span>
                        {s.dayOf(d.date)} <MustChange n={d.mustChange} />
                      </span>
                      {c.canReopen ? (
                        <Reopen id={d.id} csrf={csrf} label={w.openDay(s.dayOf(d.date))} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : c.canReopen ? (
                <div className="row__act">
                  <Reopen id={first.id} csrf={csrf} label={w.openDay(s.dayOf(first.date))} />
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** The days opened outside the weekly hours, each with the button that takes it back. */
function OpenedDays({
  rows,
  csrf,
}: {
  rows: readonly OpeningRowVM[]
  csrf: string
}): ReactElement | null {
  const s = useStaff()
  const w = daysDict(s.lang)
  if (rows.length === 0) return null
  return (
    <section className="stack closedlist" aria-labelledby="opened-h">
      <h2 id="opened-h" className="h-staff">
        {w.tags.opened}
      </h2>
      <ol className="rows">
        {rows.map((o) => (
          <li key={o.id} className="row row--plain">
            <div className="row__main">
              <p className="row__name">
                {s.dayOf(o.date)}
                {s.t.sep}
                {hoursText(s, o.hours)}
              </p>
              <p className="row__meta">
                <span>{doctorName(s, o.doctor)}</span>
                {o.note === '' ? null : (
                  <span>
                    {w.note} <bdi dir="auto">{o.note}</bdi>
                  </span>
                )}
              </p>
            </div>
            {o.canDelete ? (
              <div className="row__act">
                <ActionForm
                  plain
                  action={portalPaths.staff.deleteOpening(s.lang, o.id)}
                  csrf={csrf}
                  label={w.removeOpening(s.dayOf(o.date))}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** (DS-170, BA-157) The weekly hours: a line for each day with its own hours. The control is the
 *  server's to give (`canEdit`): never for Dr Ferdousi. */
function Weekly({ weekly }: { weekly: NonNullable<StaffDaysVM['weekly']> }): ReactElement {
  const s = useStaff()
  const { t } = s
  const w = daysDict(s.lang)
  const hours = [...weekly.hours].sort((a, b) => WEEK.indexOf(a.day) - WEEK.indexOf(b.day))
  const range = (h: (typeof hours)[number]) => w.range(s.digits(h.opens), s.digits(h.closes))
  const [first] = hours
  const same = first !== undefined && hours.every((h) => range(h) === range(first))
  return (
    <div className="myhours">
      <dl className="kv">
        <dt>{w.weekly}</dt>
        <dd>
          {first === undefined ? (
            t.visit.noHours
          ) : same && !weekly.canEdit ? (
            `${hours.map((h) => t.weekdays[h.day]).join(t.sep)} · ${range(first)}`
          ) : (
            // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari, as in month.tsx
            <ul className="hlist" role="list">
              {hours.map((h) => (
                <li key={`${h.day}${h.opens}`}>
                  {t.weekdays[h.day]}
                  {t.sep}
                  {range(h)}
                </li>
              ))}
              <li>{w.slot(s.n(weekly.slotMinutes))}</li>
            </ul>
          )}
        </dd>
      </dl>
      {weekly.canEdit ? (
        <a
          className="btn btn--line btn--s"
          href={portalPaths.staff.hours(s.lang, weekly.doctor.id)}
        >
          {w.changeWeekly}
        </a>
      ) : null}
    </div>
  )
}

/** The chosen day by name and the buttons that act on it. */
function ChosenDay({ vm, chosen }: { vm: StaffDaysVM; chosen: TehranDate }): ReactElement | null {
  const s = useStaff()
  const { lang } = s
  const w = daysDict(lang)
  const day = vm.days.find((d) => d.date === chosen)
  if (day === undefined || day.past || !vm.canChange) return null
  const closed = day.state === 'closed' || day.state === 'part_closed'
  const mine = (c: ClosureRowVM) =>
    vm.who === 'office' ? c.doctor === null : c.doctor?.id === vm.who
  const reopen = vm.closures
    .filter((c) => c.canReopen && mine(c))
    .flatMap((c) => c.days.filter((d) => d.date === chosen).map((d) => ({ id: d.id, c })))
  return (
    <section className="chosenday" id="day" aria-labelledby="day-h">
      <h2 id="day-h" className="chosenday__h">
        {s.dayOf(chosen)} <StateTag state={day.state} />
        {/* the office's closure stands in the list below, with its own button */}
        {closed && reopen.length === 0 && day.closedBy === 'office' ? (
          <small>{w.office}</small>
        ) : null}
      </h2>
      <div className="btn-row">
        {day.state === 'closed' ? null : (
          <a
            className="btn"
            href={portalPaths.staff.dayForm(lang, chosen, vm.who, 'close')}
            aria-describedby="day-h"
          >
            {w.close}
          </a>
        )}
        {closed ? (
          reopen.map(({ id, c }) => (
            <Reopen
              key={id}
              id={id}
              csrf={vm.chrome.csrf}
              describedBy="day-h"
              label={
                reopen.length === 1
                  ? w.open
                  : `${w.open}${s.t.sep}${c.hours === null ? w.wholeDay : hoursText(s, c.hours)}`
              }
            />
          ))
        ) : (
          <a
            className="btn btn--line"
            href={portalPaths.staff.dayForm(lang, chosen, vm.who, 'open')}
            aria-describedby="day-h"
          >
            {w.open}
          </a>
        )}
      </div>
    </section>
  )
}

/** The refusal to change or take back an opened day with a visit on it; the way on is its link. */
export function HasVisits({ href }: { href: string }): ReactElement {
  const s = useStaff()
  const { before, link, after } = daysDict(s.lang).hasVisits
  return (
    <Notice kind="error" role="alert" focus>
      <p>
        {before}
        <a href={href}>{link}</a>
        {after}
      </p>
    </Notice>
  )
}

export function StaffDaysPage({ vm }: { vm: StaffDaysVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = daysDict(lang)
  const doctor = vm.chrome.me.role === 'doctor'
  const own = doctor && vm.canChange
  const shown = vm.doctors.find((d) => d.id === vm.who) ?? vm.weekly?.doctor ?? null
  // The address of a month is its first day, which may have gone by: the buttons then act on today.
  const gone = vm.days.find((d) => d.date === vm.chosen)?.past === true
  const chosen = gone ? (vm.days.find((d) => !d.past)?.date ?? vm.chosen) : vm.chosen
  const name = monthName(vm.days[0]?.date ?? vm.chosen, lang)
  const notice = daysNotice(s, vm)
  const month = (first: TehranDate) => portalPaths.staff.daysOf(lang, first, vm.who)
  const f: StaffForm = {
    prefix: 'wd',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { date: { invalid: w.dateWrong } },
  }
  const officeShut = doctor
    ? vm.days.filter((d) => !d.past && d.state === 'closed' && d.closedBy === 'office')
    : []
  const turn = (to: TehranDate | null, label: string) =>
    to === null ? (
      // A link with no address: the end of the months that can be reached.
      <span className="btn btn--line btn--s" role="link" aria-disabled="true">
        {label}
      </span>
    ) : (
      <a className="btn btn--line btn--s" href={month(to)}>
        {label}
      </a>
    )
  return (
    <DaysFrame chrome={vm.chrome} ownNotice={notice !== null}>
      <div className="stack-s dayshead">
        {doctor ? <BackLink href={portalPaths.staff.home(lang)}>{w.home}</BackLink> : null}
        <h1 tabIndex={-1}>
          {own ? w.own : w.title}
          {doctor && !own && shown !== null ? (
            <bdi>{`${s.t.sep}${doctorName(s, shown)}`}</bdi>
          ) : null}
        </h1>
      </div>
      {vm.form.problem === 'has_visits' ? (
        <HasVisits href={portalPaths.staff.dayForm(lang, vm.chosen, vm.who, 'close')} />
      ) : notice === null ? null : (
        <Notice kind={notice.kind} role="status" line focus>
          {notice.text}
        </Notice>
      )}
      {vm.weekly === null ? null : <Weekly weekly={vm.weekly} />}
      {doctor ? null : (
        <form className="filters" method="post" action={portalPaths.staff.daysGo(lang)} noValidate>
          <Csrf value={vm.chrome.csrf} />
          <div className="field">
            <label className="label small" htmlFor="wd-who">
              {w.forWhom}
            </label>
            <select className="input" id="wd-who" name="who" defaultValue={String(vm.who)}>
              <option value="office">{w.office}</option>
              {vm.doctors.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {w.only(doctorName(s, d))}
                </option>
              ))}
            </select>
          </div>
          <div className="field field--day">
            <label className="label small" htmlFor={fid(f, 'date')}>
              {w.goDate}
            </label>
            {/* No numeric keyboard: an iPhone's has no slash. */}
            <input
              className="input dayinput"
              id={fid(f, 'date')}
              name="date"
              autoComplete="off"
              maxLength={10}
              placeholder={typedDate(s, chosen)}
              defaultValue={val(f, 'date')}
              {...focusField(f.errors.length > 0)}
              {...invalid(f, 'date')}
            />
            <FieldErr f={f} field="date" />
          </div>
          <button className="btn btn--line" type="submit">
            {w.show}
          </button>
        </form>
      )}
      <div className="month-head">
        <h2>{name}</h2>
        <div className="month-turn">
          {turn(vm.previous, w.previous)}
          {turn(vm.next, w.next)}
        </div>
      </div>
      <MonthPills months={vm.months} href={month} />
      <MonthDays
        days={vm.days}
        who={vm.who}
        chosen={chosen}
        whose={own ? w.onlyYou : shown === null ? w.office : w.only(doctorName(s, shown))}
        canChange={vm.canChange}
        last={
          vm.today === undefined ? null : monthsAhead(vm.today, s.config.booking.staff_months_ahead)
        }
        label={own ? `${name}${s.t.sep}${w.own}` : name}
      />
      <p className="tagkey">
        <span>{w.key}</span>
        {(['open', 'closed', 'part_closed', 'opened'] as const).map((k) => (
          <StateTag key={k} state={k} />
        ))}
        <span>{w.keyNone}</span>
      </p>
      {officeShut.length === 0 ? null : (
        <Notice line>
          <b>{officeShut.map((d) => s.dayOf(d.date)).join(s.t.sep)}:</b> {w.askDesk}
        </Notice>
      )}
      <ChosenDay vm={vm} chosen={chosen} />
      <ClosedDays rows={vm.closures} csrf={vm.chrome.csrf} mine={own ? Number(vm.who) : null} />
      <OpenedDays rows={vm.openings} csrf={vm.chrome.csrf} />
    </DaysFrame>
  )
}

/** A date as it is typed: `۱۴۰۵/۰۹/۲۱`, `2026/12/12`. */
export function typedDate(s: StaffView, date: TehranDate): string {
  if (s.lang === 'en') return date.replaceAll('-', '/')
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instantOf(date)))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return [get('year'), get('month'), get('day')].join('/')
}
