// (cr-11-T133; R33b, BA-158, DS-185; openapi Q22, Q24; mockups/schedule.fa.html#move) A visit is given
// another day, time or doctor. The calendar and the month are the form's own submits, so the page
// works without script; the free times are the list of the phone booking.
import { portalPaths, tehranDate, type StaffMoveVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { DayPick, monthHeadId } from '../../components/daypick.js'
import { Icon } from '../../components/icons.js'
import { MonthButtons, monthLabel } from '../../components/months.js'
import { BackLink, Code } from '../../components/portal-chrome.js'
import { CalendarSelect } from './calendar-select.js'
import {
  Csrf,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  fid,
  hhmm,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { useStaff } from './view.js'
import { nameOf } from './visit-row.js'

export function StaffMovePage({ ctx, vm }: { ctx: StaffCtx; vm: StaffMoveVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const w = v.time
  const b = vm.booking
  const { problem, errors, values } = vm.form
  const f: StaffForm = {
    prefix: 'mv',
    values,
    errors,
    messages: {
      slot: { required: w.none, invalid: w.none },
      doctor: { required: t.record.choose, invalid: t.record.choose },
    },
  }
  const day = portalPaths.staff.day(lang, tehranDate(b.startsAt))
  const action = portalPaths.staff.time(lang, b.id)
  const slotId = fid(f, 'slot')
  const there = `${action}#${monthHeadId(slotId)}`
  const shown = vm.months.find((m) => m.current)
  // Meanwhile cancelled, or the patient came: there is no time left to choose.
  const over = problem === 'not_booked' || problem === 'already'
  const slot = (values as Record<string, unknown>).slot
  const noSlot = errors.some((e) => e.field === 'slot')
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      {/* #done: the 303 keeps it, so the day opens at the answer. No MainSubmit: Enter on the doctor's
          select presses the first button, which is "show" and moves nothing. */}
      <form className="form staff-form" method="post" action={`${action}#done`} noValidate>
        <Csrf value={vm.chrome.csrf} />
        {/* (contract 1.27.12, bug cr-11-sit5-functional-2-02) The time and doctor this page shows, so that
            a visit somebody else moved meanwhile is not moved again unseen. */}
        <input
          type="hidden"
          name="was"
          value={`${tehranDate(b.startsAt)}T${hhmm(b.startsAt)}/${String(b.doctor.id)}`}
        />
        <BackLink href={day}>{v.linkBack}</BackLink>
        <h1
          tabIndex={-1}
          data-focus={problem === null && errors.length === 0 ? 'heading' : undefined}
        >
          {w.title}
        </h1>
        {problem === null ? null : (
          <Notice kind="error" role="alert" focus>
            <p>{problem === 'taken' ? w.taken : v.problems[problem]}</p>
          </Notice>
        )}
        <Summary f={f} />
        {b.mustChange === true ? (
          <p>
            <span className="tag tag--move">
              <Icon name="warn" />
              {v.mustChange}
            </span>
          </p>
        ) : null}
        <dl className="kv">
          <dt>{w.patient}</dt>
          <dd>
            <bdi className="name-wrap">{nameOf(b)}</bdi>
            {b.phone.trim() === '' ? null : (
              <>
                {' · '}
                <Tel phone={b.phone} />
              </>
            )}
          </dd>
          <dt>{w.now}</dt>
          <dd>
            {s.when(b.startsAt)} · <bdi>{b.doctor.name}</bdi>
          </dd>
          <dt>{w.reference}</dt>
          <dd>
            <Code>{s.reference(b.reference)}</Code>
          </dd>
        </dl>
        {over ? null : (
          <>
            {shown === undefined ? null : (
              <input type="hidden" name="shown_month" value={shown.first} />
            )}
            <CalendarSelect
              id={fid(f, 'doctor')}
              doctors={vm.doctors}
              doctor={vm.doctor}
              action={there}
            />
            <MonthButtons
              months={vm.months}
              lang={lang}
              label={t.bookingForm.month}
              action={there}
            />
            <DayPick
              id={slotId}
              lang={lang}
              legend={w.legend}
              month={shown === undefined ? null : monthLabel(shown.first, lang)}
              days={vm.choices}
              chosen={typeof slot === 'string' ? slot : ''}
              none={t.bookingForm.noFree}
              hint={t.bookingForm.onlyFree(s.n(ctx.config.booking.staff_months_ahead))}
              error={noSlot ? w.none : null}
            />
            <Notice line>{w.before}</Notice>
            <div className="btn-row">
              <button className="btn" type="submit" data-sending={t.sending}>
                {w.save}
              </button>
              <a className="btn btn--line" href={day}>
                {w.cancel}
              </a>
            </div>
          </>
        )}
      </form>
    </StaffFrame>
  )
}
