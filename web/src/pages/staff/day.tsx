// S14, R31, R36: one Tehran day, every grid time in order, and the find form (sent by POST, so
// what is typed never reaches an address). Printing keeps only the list (staff.css, R36).
// (cr-8-T14a) In the page's language; a doctor sees the rows without their actions.
import {
  jalaliOf,
  paths,
  portalPaths,
  type DayRowVM,
  type StaffDayVM,
  type StaffRef,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import {
  ActionForm,
  BookingActions,
  BookingMain,
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  hhmm,
  invalid,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { VisitRow, isPortalBooking } from './visit-row.js'
import { useStaff, type WithChrome } from './view.js'

type DayVM = WithChrome<StaffDayVM>

/** The end of a free row's time, for the one-time closure its "close" button sends. */
const plus = (instant: string, minutes: number) =>
  new Date(Date.parse(instant) + minutes * 60_000).toISOString()

function Row({
  ctx,
  vm,
  row,
  spans,
}: {
  ctx: StaffCtx
  vm: DayVM
  row: DayRowVM
  spans: ReadonlyMap<number, number>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const csrf = vm.chrome.csrf
  if (row.kind === 'booking') {
    const b = row.booking
    // (cr-8-T19) In the portal chrome a cr-8 row shows the visit status and its next step.
    if (s.portal !== null && isPortalBooking(b))
      return (
        <VisitRow
          ctx={ctx}
          b={b}
          csrf={csrf}
          back={dayPath(s.lang, vm)}
          doctors={vm.doctors ?? []}
          showDoctor={(vm.doctor ?? null) === null && (vm.doctors ?? []).length > 1}
        />
      )
    return (
      <li className={b.status === 'cancelled' ? 'row row--cancelled' : 'row'}>
        <span className="row__time">{s.time(b.startsAt)}</span>
        <BookingMain ctx={ctx} b={b} />
        <BookingActions b={b} csrf={csrf} />
      </li>
    )
  }
  if (row.kind === 'free') {
    const end = hhmm(plus(row.startsAt, ctx.config.booking.slot_minutes))
    // (bug cr-8-T29-regression-2, BA-60, R68) On one doctor's list the phone booking and the
    // closure are that doctor's; only the all-doctors list books doctor 1 and closes the office.
    const doctor = vm.doctor ?? null
    const add =
      doctor === null
        ? s.path(paths.staff.newBooking(vm.date, hhmm(row.startsAt)))
        : portalPaths.staff.newBooking(s.lang, vm.date, hhmm(row.startsAt), doctor.id)
    return (
      <li className="row row--free">
        <span className="row__time">{s.time(row.startsAt)}</span>
        <div className="row__main">
          <p>{t.day.free}</p>
        </div>
        {row.bookable && s.acts ? (
          <div className="row__act">
            <a className="btn btn--line btn--s" href={add}>
              <Icon name="plus" />
              {t.day.add}
            </a>
            <ActionForm
              action={s.path(paths.staff.closures())}
              csrf={csrf}
              label={t.day.closeTime}
              className="btn btn--quiet btn--s"
              hidden={{
                date: vm.date,
                span: 'hours',
                from: hhmm(row.startsAt),
                to: end,
                doctor: doctor === null ? '' : String(doctor.id),
                back: 'day',
              }}
            />
          </div>
        ) : null}
      </li>
    )
  }
  const many = (spans.get(row.closureId) ?? 0) > 1
  return (
    <li className="row row--free">
      <span className="row__time">{s.time(row.startsAt)}</span>
      <div className="row__main">
        <p>
          <span className="tag tag--off">{t.day.closed}</span>
          {row.note === '' ? null : (
            <span className="small">
              {' '}
              {t.row.closedNote} <bdi dir="auto">{row.note}</bdi>
            </span>
          )}
        </p>
      </div>
      {s.acts ? (
        <div className="row__act">
          <ActionForm
            action={s.path(paths.staff.reopenClosure(row.closureId))}
            csrf={csrf}
            label={many ? t.day.reopenSpan : t.day.reopenTime}
            className="btn btn--quiet btn--s"
          />
        </div>
      ) : null}
    </li>
  )
}

/** The page's own day path: one doctor's when the list shows one (P1: under /en/ in English). */
function dayPath(lang: 'fa' | 'en', vm: DayVM, date = vm.date): string {
  const d = vm.doctor ?? null
  return d === null
    ? portalPaths.staff.day(lang, date)
    : portalPaths.staff.doctorDay(lang, date, d.id)
}

/** (cr-8-T19, DS-69) "Another date or doctor": folded under the day bar so the first visit stays
 *  inside the first phone screen. The date is three fields in the page's calendar (P16); POST
 *  /staff/day/go/ answers 303 to that day, or 422 with the fields in error (openapi 1.9.0). */
function GoForm({ vm, doctors }: { vm: DayVM; doctors: readonly StaffRef[] }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const v = s.t.visit
  const f: StaffForm = {
    prefix: 'g',
    values: vm.form?.values ?? {},
    errors: vm.form?.errors ?? [],
    // "This date does not exist. Check the day, month and year again."
    messages: {
      year: s.t.record.errors.birth,
      month: s.t.record.errors.birth,
      day: s.t.record.errors.birth,
    },
  }
  const parts =
    lang === 'fa'
      ? jalaliOf(vm.date)
      : {
          year: Number(vm.date.slice(0, 4)),
          month: Number(vm.date.slice(5, 7)),
          day: Number(vm.date.slice(8, 10)),
        }
  const sent = f.errors.length > 0
  const value = (k: 'year' | 'month' | 'day') => {
    const typed = (f.values as Record<string, unknown>)[k]
    return sent && typeof typed === 'string' ? typed : s.n(parts[k])
  }
  const field = (k: 'year' | 'month' | 'day', size: number) => (
    <div className="field">
      <label className="label small" htmlFor={`g-${k}`}>
        {v[k]}
      </label>
      <input
        className="input"
        id={`g-${k}`}
        name={k}
        inputMode="numeric"
        autoComplete="off"
        maxLength={size}
        defaultValue={value(k)}
        {...invalid(f, k)}
      />
      <FieldErr f={f} field={k} />
    </div>
  )
  return (
    // (bug cr-8-sit5-accessibility-6, R36) not printed with the list
    <details className="more noprint" open={sent ? true : undefined}>
      <summary>{v.another}</summary>
      <form className="filters" method="post" action={portalPaths.staff.dayGo(lang)} noValidate>
        {/* (bug cr-8-sit5-accessibility-4) a refused date: a summary that takes focus and links
            to the field, as on every staff form */}
        <Summary f={f} />
        <Csrf value={vm.chrome.csrf} />
        <fieldset className="field">
          <legend className="label small">{v.goDate}</legend>
          <div className="date3">
            {field('day', 2)}
            {field('month', 2)}
            {field('year', 4)}
          </div>
        </fieldset>
        {doctors.length > 1 ? (
          <div className="field">
            <label className="label small" htmlFor="g-doctor">
              {v.doctorField}
            </label>
            <select
              className="input"
              id="g-doctor"
              name="doctor"
              defaultValue={
                vm.doctor === null || vm.doctor === undefined ? 'all' : String(vm.doctor.id)
              }
            >
              <option value="all">{v.allDoctors}</option>
              {doctors.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button className="btn btn--line" type="submit">
          {v.show}
        </button>
      </form>
    </details>
  )
}

export function StaffDayPage({ ctx, vm }: { ctx: StaffCtx; vm: DayVM }): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const spans = new Map<number, number>()
  for (const r of vm.rows)
    if (r.kind === 'closed') spans.set(r.closureId, (spans.get(r.closureId) ?? 0) + 1)
  const day = s.dayWithYear(vm.date)
  const portal = s.portal !== null
  const v = t.visit
  const problem = vm.problem ?? null
  const doctor = vm.doctor ?? null
  // (cr-9-T4, bug cr-8-accessibility-p3-1; 1.20.0 StaffChromeVM.notice) After a staff booking,
  // a desk check-in or a link the day list is a new screen: the frame draws the notice with
  // role="status" and forms.js puts focus on the h1 (design-spec "Keyboard order"). A row action
  // swapped in place keeps its row instead (forms.js swap()).
  const notice = s.portal?.notice ?? ('notice' in vm.chrome ? vm.chrome.notice : null) ?? null
  const landed =
    problem === null && (notice === 'booked' || notice === 'checked_in' || notice === 'linked')
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      {/* (cr-8-T19; openapi 1.9.0) Why a check-in, state change or move was refused: forms.js
          puts focus on it (design-spec "Accessibility"). */}
      {problem === null ? null : (
        <div className="notice notice--danger" role="alert" tabIndex={-1} data-focus="summary">
          <Icon name="alert" />
          <p>{v.problems[problem]}</p>
        </div>
      )}
      {/* (bugs cr-8-sit5-accessibility-3, -mobile-3) The dated address of the day shown: a row
          action redirected there stays on this page (forms.js), as on "Today"'s address. */}
      <div
        className="daybar"
        data-page-path={portal ? dayPath(s.lang, vm) : s.path(paths.staff.day(vm.date))}
      >
        <h1 tabIndex={landed ? -1 : undefined} data-focus={landed ? 'heading' : undefined}>
          {day}{' '}
          <span className="small soft daybar__counts">
            {t.day.counts(n(vm.counts.booked), n(vm.counts.free))}
            {vm.counts.unconfirmed > 0
              ? `${t.sep}${t.day.unconfirmed(n(vm.counts.unconfirmed))}`
              : ''}
          </span>
        </h1>
        {portal && doctor !== null ? (
          <p className="small">
            {v.doctor} <bdi>{doctor.name}</bdi>
          </p>
        ) : null}
        <div className="btn-row daybar__nav">
          <a
            className="btn btn--line btn--s"
            href={portal ? dayPath(s.lang, vm, vm.previous) : s.path(paths.staff.day(vm.previous))}
          >
            {t.day.previous}
          </a>
          <a
            className="btn btn--line btn--s"
            href={s.path(paths.staff.today())}
            aria-current={vm.date === vm.today ? 'date' : undefined}
          >
            {t.day.today}
          </a>
          {vm.next === null ? null : (
            <a
              className="btn btn--line btn--s"
              href={portal ? dayPath(s.lang, vm, vm.next) : s.path(paths.staff.day(vm.next))}
            >
              {t.day.next}
            </a>
          )}
          <button className="btn btn--line btn--s" type="button" data-print="" hidden>
            <Icon name="print" />
            {t.day.print}
          </button>
        </div>
      </div>
      {/* (cr-8-T14b) In the portal chrome the search under the sections finds bookings too, and
          the cr-8 day (staff.fa.html#day) has no find form of its own. */}
      {s.portal !== null ? null : (
        <form
          className="field find"
          role="search"
          method="post"
          action={s.path(paths.staff.find())}
        >
          <Csrf value={vm.chrome.csrf} />
          <label className="label small" htmlFor="q">
            {t.day.findLabel}
          </label>
          <div className="find__row">
            <input
              className="input"
              id="q"
              name="q"
              type="search"
              inputMode="search"
              autoComplete="off"
              maxLength={40}
              required
            />
            <button className="btn btn--line" type="submit">
              {t.day.find}
            </button>
          </div>
        </form>
      )}
      {portal ? (
        <GoForm vm={vm} doctors={(vm.doctors ?? []).filter((d) => d.role === 'doctor')} />
      ) : null}
      {vm.officeDay ? null : (
        <Notice>
          <p>{t.day.notOfficeDay}</p>
        </Notice>
      )}
      {vm.rows.length === 0 ? null : (
        <ol className="rows" aria-label={t.day.listLabel(day)}>
          {vm.rows.map((row) => (
            <Row
              key={
                row.kind === 'booking' ? `b${String(row.booking.id)}` : `${row.kind}${row.startsAt}`
              }
              ctx={ctx}
              vm={vm}
              row={row}
              spans={spans}
            />
          ))}
        </ol>
      )}
      <p className="small soft footnote">{portal ? v.footnote : t.day.footnote}</p>
    </StaffFrame>
  )
}
