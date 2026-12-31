// S14, R31, R36: one Tehran day, every grid time in order, and the find form (sent by POST, so
// what is typed never reaches an address). Printing keeps only the list (staff.css, R36).
// (cr-8-T14a) In the page's language; a doctor sees the rows without their actions.
// (cr-11-T39, T72) In the portal the list is VisitsPage, each booking drawn by visit-row.tsx.
import {
  jalaliOf,
  paths,
  portalPaths,
  tehranDate,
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
  Filled,
  Notice,
  RecordIn,
  StaffFrame,
  Summary,
  hhmm,
  invalid,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { VisitRow, isPortalBooking, nameOf } from './visit-row.js'
import { useStaff, type StaffView, type WithChrome } from './view.js'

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
  const portal = s.portal !== null
  if (row.kind === 'booking') {
    const b = row.booking
    // (cr-8-T19) In the portal chrome a cr-8 row shows the visit status and its next step.
    if (portal && isPortalBooking(b))
      return (
        <VisitRow
          ctx={ctx}
          b={b}
          csrf={csrf}
          back={dayPath(s.lang, vm)}
          doctors={vm.doctors ?? []}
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
      <li
        className={portal ? 'v v--free' : 'row row--free'}
        data-row={portal ? `t${row.slot}` : undefined}
      >
        <span className={portal ? 'v__time' : 'row__time'}>{s.time(row.startsAt)}</span>
        <div className={portal ? undefined : 'row__main'}>
          <p>{t.day.free}</p>
        </div>
        {row.bookable && s.acts ? (
          <div className={portal ? 'v__act' : 'row__act'}>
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
    <li
      className={portal ? 'v v--free' : 'row row--free'}
      data-row={portal ? `t${row.startsAt}` : undefined}
    >
      <span className={portal ? 'v__time' : 'row__time'}>{s.time(row.startsAt)}</span>
      <div className={portal ? undefined : 'row__main'}>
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
        <div className={portal ? 'v__act' : 'row__act'}>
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

/** (cr-11-T39, R100, DS-115) The toolbar beside the heading, always in view: the day before, today
 *  and the day after as one control; the date and the doctor; print. The date is three fields in
 *  the page's calendar (P16; the contract's fields); POST /staff/day/go/ answers 303 to that day,
 *  or 422 with the fields in error (openapi 1.9.0). */
function Toolbar({ vm, doctors }: { vm: DayVM; doctors: readonly StaffRef[] }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const f = goForm(s, vm)
  const parts =
    lang === 'fa'
      ? jalaliOf(vm.date)
      : {
          year: Number(vm.date.slice(0, 4)),
          month: Number(vm.date.slice(5, 7)),
          day: Number(vm.date.slice(8, 10)),
        }
  const field = (k: 'year' | 'month' | 'day', size: number) => {
    const typed = f.errors.length > 0 ? (f.values as Record<string, unknown>)[k] : undefined
    return (
      <input
        className="input"
        id={`g-${k}`}
        name={k}
        aria-label={v[k]}
        inputMode="numeric"
        autoComplete="off"
        maxLength={size}
        size={size}
        defaultValue={typeof typed === 'string' ? typed : s.n(parts[k])}
        {...invalid(f, k)}
      />
    )
  }
  const chev = (href: string, label: string) => (
    <a href={href} aria-label={label}>
      <Icon name="chev" />
    </a>
  )
  return (
    <div className="vctl noprint">
      <span className="seg">
        <a className="seg__back" href={dayPath(lang, vm, vm.previous)} aria-label={t.day.previous}>
          <Icon name="back" />
        </a>
        <a
          href={portalPaths.staff.today(lang)}
          aria-current={vm.date === vm.today ? 'date' : undefined}
        >
          {t.day.today}
        </a>
        {vm.next === null ? null : chev(dayPath(lang, vm, vm.next), t.day.next)}
      </span>
      <button className="btn btn--line btn--s" type="button" data-print="" hidden>
        <Icon name="print" />
        <span className="vh">{t.day.print}</span>
      </button>
      <form className="vgo" method="post" action={portalPaths.staff.dayGo(lang)} noValidate>
        <Csrf value={vm.chrome.csrf} />
        <fieldset className="vdate">
          <legend className="vh">{v.goDate}</legend>
          {field('day', 2)}
          {field('month', 2)}
          {field('year', 4)}
        </fieldset>
        {doctors.length > 1 ? (
          <select
            className="input"
            name="doctor"
            aria-label={v.doctorField}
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
        ) : null}
        <button className="btn btn--line btn--s" type="submit">
          {v.show}
        </button>
      </form>
      {(['day', 'month', 'year'] as const).map((k) => (
        <FieldErr key={k} f={f} field={k} />
      ))}
    </div>
  )
}

/** The "go to a date" form's state: its errors are said above the heading, with links to the
 *  fields, so nothing opens between the heading and the list. */
const goForm = (s: StaffView, vm: DayVM): StaffForm => ({
  prefix: 'g',
  values: vm.form?.values ?? {},
  errors: vm.form?.errors ?? [],
  // "This date does not exist. Check the day, month and year again."
  messages: {
    year: s.t.record.errors.birth,
    month: s.t.record.errors.birth,
    day: s.t.record.errors.birth,
  },
})

type FreeRow = Extract<DayRowVM, { kind: 'free' }>

/** The portal's rows: free times that follow one another are one folded line with their count. */
function folded(rows: readonly DayRowVM[]): (DayRowVM | FreeRow[])[] {
  const out: (DayRowVM | FreeRow[])[] = []
  for (const row of rows) {
    const last = out[out.length - 1]
    if (row.kind !== 'free') out.push(row)
    else if (Array.isArray(last)) last.push(row)
    else out.push([row])
  }
  return out
}

/** Every tag of the list with its word (R100: its meaning can be read on the page). (cr-11-T129,
 *  DS-161) The three that mean "not linked"; a doctor sees that alone (R70a). */
function TagKey(): ReactElement {
  const { t, n, acts } = useStaff()
  const v = t.visit
  return (
    <p className="tagkey noprint">
      <span>{v.key.status}</span>
      <span className="tag">{v.status.booked}</span>
      <span className="tag tag--held">{v.status.arrived}</span>
      <span className="tag tag--on">{v.status.in_exam}</span>
      <span className="tag">
        <Icon name="check" />
        {v.status.seen}
      </span>
      <span className="tag tag--bad">{v.status.no_show}</span>
      <span className="tag tag--bad">{t.day.cancelled}</span>
      <span>{v.key.marks}</span>
      <span className="tag tag--new">{t.day.newTag}</span>
      {acts ? (
        <>
          <span className="tag tag--likely">{v.match.likely}</span>
          <span className="tag tag--off">{v.match.possible(n(2), false)}</span>
          <span className="tag tag--off">{v.match.none}</span>
          <span>{v.key.notLinked}</span>
        </>
      ) : (
        <span className="tag tag--off">{v.notLinked}</span>
      )}
      <span className="tag tag--off">{t.row.nameCheck}</span>
      <span className="tag">
        <Icon name="info" />
        {v.possibleSurgery}
      </span>
      <span className="tag tag--off">{t.row.abroad}</span>
    </p>
  )
}

/** (cr-11-T39, T72; R100, BA-108, BA-117, DS-115; staff.*.html#day) The visits list. */
function VisitsPage({ ctx, vm }: { ctx: StaffCtx; vm: DayVM }): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const v = t.visit
  const day = s.dayWithYear(vm.date)
  const spans = spansOf(vm)
  const problem = vm.problem ?? null
  const doctor = vm.doctor ?? null
  const doctors = vm.doctors ?? []
  const here = vm.rows.filter(
    (r) =>
      r.kind === 'booking' &&
      isPortalBooking(r.booking) &&
      (r.booking.visitStatus === 'arrived' || r.booking.visitStatus === 'in_exam'),
  ).length
  const f = goForm(s, vm)
  // (cr-9-T4, bug cr-8-accessibility-p3-1) After a staff booking, a desk check-in or a link the
  // day list is a new screen: forms.js puts focus on the h1 (design-spec "Keyboard order"). A row
  // action swapped in place keeps its row instead (forms.js swap()).
  const notice = s.portal?.notice ?? null
  // (bug cr-11-sit5-accessibility-1) So it is after a correction (`done`, W13) and a cancelled visit.
  const landed =
    problem === null &&
    (('done' in vm.chrome && vm.chrome.done !== null) ||
      notice === 'booked' ||
      notice === 'checked_in' ||
      notice === 'linked' ||
      notice === 'cancelled')
  // (cr-11-T146, BA-143) A changed link names the record; both answers may name the earlier one.
  const about = vm.about ?? null
  const of =
    vm.rows
      .map((r) => (r.kind === 'booking' && isPortalBooking(r.booking) ? r.booking : null))
      .find((b) => b?.id === about) ?? null
  const relinked = notice === 'visit_relinked' ? (of?.patient ?? null) : null
  // (cr-11-T133, BA-158) A moved visit: whose, to when and with whom, and that someone must phone.
  const moved = notice === 'visit_moved' ? of : null
  const check = vm.checkEmail ?? null
  return (
    <StaffFrame chrome={vm.chrome} tab="day" ownNotice={relinked !== null || moved !== null}>
      {relinked === null ? null : (
        <Notice line kind="success" role="status" id="done" target>
          <RecordIn text={v.wrong.changed} person={relinked} />
        </Notice>
      )}
      {moved === null ? null : (
        <Notice line kind="success" role="status" id="done" target>
          <Filled
            text={v.time.done}
            parts={{
              name: nameOf(moved),
              date: s.dayOf(tehranDate(moved.startsAt)),
              time: s.time(moved.startsAt),
              doctor: moved.doctor.name,
            }}
          />
        </Notice>
      )}
      {check === null ? null : (
        <Notice kind="warning" role="status">
          <p>
            <RecordIn text={v.wrong.sameEmail} person={check} />
          </p>
          <p>
            {/* (bug cr-11-sit5-functional-01) #d-email: record-fields.tsx */}
            <a href={`${portalPaths.staff.section(s.lang, check.id, 'details')}#d-email`}>
              {v.wrong.checkEmail}
            </a>
          </p>
        </Notice>
      )}
      {problem === null ? null : (
        <Notice kind="error" role="alert" focus>
          <p>{v.problems[problem]}</p>
        </Notice>
      )}
      <Summary f={f} />
      <div className="vbar" data-page-path={dayPath(s.lang, vm)}>
        <h1 tabIndex={landed ? -1 : undefined} data-focus={landed ? 'heading' : undefined}>
          {v.heading(day)}{' '}
          <small>
            {vm.date === vm.today
              ? v.todayCount(n(vm.counts.booked), n(here))
              : t.day.counts(n(vm.counts.booked), n(vm.counts.free))}
            {doctor === null ? null : (
              <>
                {' · '}
                <bdi>{doctor.name}</bdi>
              </>
            )}
          </small>
        </h1>
        <Toolbar vm={vm} doctors={doctors.filter((d) => d.role === 'doctor')} />
      </div>
      {vm.officeDay ? null : (
        <Notice>
          <p>{t.day.notOfficeDay}</p>
        </Notice>
      )}
      {vm.rows.length === 0 ? null : (
        <>
          <div className="vhead" aria-hidden="true">
            {(['time', 'patient', 'status', 'with', 'phone'] as const).map((k) => (
              <span key={k}>{v.heads[k]}</span>
            ))}
          </div>
          <ol className="vlist" aria-label={t.day.listLabel(day)}>
            {folded(vm.rows).map((row) => {
              if (Array.isArray(row)) {
                const [first] = row
                const last = row[row.length - 1]
                if (first === undefined || last === undefined) return null
                const span =
                  row.length === 1
                    ? s.time(first.startsAt)
                    : v.span(s.time(first.startsAt), s.time(last.startsAt))
                return (
                  <li key={`f${first.startsAt}`} className="noprint">
                    <details>
                      <summary className="vfold">
                        <Icon name="plus" />
                        <span>
                          {v.freeTimes(n(row.length), span, row.length === 1)}
                          <span className="vfold__do"> · {v.freeOpen}</span>
                        </span>
                      </summary>
                      <ol className="vlist">
                        {row.map((r) => (
                          <Row key={r.startsAt} ctx={ctx} vm={vm} row={r} spans={spans} />
                        ))}
                      </ol>
                    </details>
                  </li>
                )
              }
              return (
                <Row
                  key={
                    row.kind === 'booking'
                      ? `b${String(row.booking.id)}`
                      : `${row.kind}${row.startsAt}`
                  }
                  ctx={ctx}
                  vm={vm}
                  row={row}
                  spans={spans}
                />
              )
            })}
          </ol>
        </>
      )}
      <TagKey />
    </StaffFrame>
  )
}

/** How many of the day's times one closure takes. */
function spansOf(vm: DayVM): ReadonlyMap<number, number> {
  const spans = new Map<number, number>()
  for (const r of vm.rows)
    if (r.kind === 'closed') spans.set(r.closureId, (spans.get(r.closureId) ?? 0) + 1)
  return spans
}

/** S14: the visits list in the portal; the cr-7 list in the cr-7 chrome. */
export function StaffDayPage({ ctx, vm }: { ctx: StaffCtx; vm: DayVM }): ReactElement {
  return useStaff().portal === null ? (
    <OldDayPage ctx={ctx} vm={vm} />
  ) : (
    <VisitsPage ctx={ctx} vm={vm} />
  )
}

/** The cr-7 list: the staff document with the cr-7 chrome. */
function OldDayPage({ ctx, vm }: { ctx: StaffCtx; vm: DayVM }): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const spans = spansOf(vm)
  const day = s.dayWithYear(vm.date)
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <div className="daybar" data-page-path={s.path(paths.staff.day(vm.date))}>
        <h1>
          {day}{' '}
          <span className="small soft daybar__counts">
            {t.day.counts(n(vm.counts.booked), n(vm.counts.free))}
            {vm.counts.unconfirmed > 0
              ? `${t.sep}${t.day.unconfirmed(n(vm.counts.unconfirmed))}`
              : ''}
          </span>
        </h1>
        <div className="btn-row daybar__nav">
          <a className="btn btn--line btn--s" href={s.path(paths.staff.day(vm.previous))}>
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
            <a className="btn btn--line btn--s" href={s.path(paths.staff.day(vm.next))}>
              {t.day.next}
            </a>
          )}
          <button className="btn btn--line btn--s" type="button" data-print="" hidden>
            <Icon name="print" />
            {t.day.print}
          </button>
        </div>
      </div>
      <form className="field find" role="search" method="post" action={s.path(paths.staff.find())}>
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
      <p className="small soft footnote">{t.day.footnote}</p>
    </StaffFrame>
  )
}
