// S14, R31, R36: one Tehran day, every grid time in order, and the find form (sent by POST, so
// what is typed never reaches an address). Printing keeps only the list (staff.css, R36).
// (cr-8-T14a) In the page's language; a doctor sees the rows without their actions.
import { paths, type DayRowVM, type StaffDayVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import {
  ActionForm,
  BookingActions,
  BookingMain,
  Csrf,
  Notice,
  StaffFrame,
  hhmm,
  type StaffCtx,
} from './parts.js'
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
    return (
      <li className="row row--free">
        <span className="row__time">{s.time(row.startsAt)}</span>
        <div className="row__main">
          <p>{t.day.free}</p>
        </div>
        {row.bookable && s.acts ? (
          <div className="row__act">
            <a
              className="btn btn--line btn--s"
              href={s.path(paths.staff.newBooking(vm.date, hhmm(row.startsAt)))}
            >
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

export function StaffDayPage({ ctx, vm }: { ctx: StaffCtx; vm: DayVM }): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const spans = new Map<number, number>()
  for (const r of vm.rows)
    if (r.kind === 'closed') spans.set(r.closureId, (spans.get(r.closureId) ?? 0) + 1)
  const day = s.dayWithYear(vm.date)
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <div className="daybar">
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
