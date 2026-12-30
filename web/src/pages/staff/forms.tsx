// S25 (R34), S26 (R32a) and S18 (R33): the phone booking, the correction and the closing forms.
// Field names are openapi.yaml's StaffBookingForm, StaffEditForm and ClosureForm.
// (cr-8-T14a) In the page's language; on the closures page a doctor sees the closed spans only
// (change request cr7-staff-route-actions: the server refuses a doctor's closure anyway).
import {
  paths,
  tehranDate,
  type FormValues,
  type RequestRowVM,
  type StaffBookingFormVM,
  type StaffClosuresVM,
  type StaffEditVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import {
  ActionForm,
  Csrf,
  FieldErr,
  Input,
  NoteInput,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  YesNo,
  fid,
  invalid,
  message,
  reasonName,
  val,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { useStaff, type WithChrome } from './view.js'
import { Code } from '../../components/portal-chrome.js'
import { MainSubmit, PickField } from '../../components/combo.js'
import { DayPick, monthHeadId } from '../../components/daypick.js'
import { PhoneField } from '../../components/phone-field.js'
import { MonthButtons, monthLabel } from '../../components/months.js'
import { CalendarSelect } from './calendar-select.js'
import { portalDict } from '../../i18n/portal.js'
import { StaffNames, staffPhone } from './record-fields.js'

export function StaffBookingFormPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffBookingFormVM>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const words = portalDict(s.lang).combo
  const f: StaffForm = {
    prefix: 'n',
    values: vm.form.values,
    errors: vm.form.errors,
    // Text typed and nobody chosen, or a record that cannot be booked for: refused in one sentence.
    messages: {
      ...t.bookingForm.errors,
      patient: { choose: words.choose, invalid: words.choose },
    },
  }
  const slot = val(f, 'slot', vm.fixedSlot?.value ?? '')
  const reason = val(f, 'reason')
  const op = val(f, 'op')
  const free = vm.choices.flatMap((d) => d.slots.filter((s) => s.state === 'free'))
  const back = s.path(vm.requestId === null ? paths.staff.today() : paths.staff.requests())
  // (cr-11-T50, Q16) The record booked for. The cr-7 frame has no look-up: it keeps the line.
  const pick = s.portal === null ? undefined : vm.pick
  const chosen = pick?.chosen ?? null
  const pickError = f.errors.find((e) => e.field === 'patient')
  // (cr-11-T130, Q24) The month on screen; without one (cr-7's server) only its times are offered.
  const months = vm.fixedSlot === null ? (vm.months ?? []) : []
  const shown = months.find((m) => m.current)
  const none = vm.fixedSlot === null && free.length === 0 && months.length === 0
  const slotError = f.errors.find((e) => e.field === 'slot')
  const calendars = months.length === 0 ? [] : (vm.doctors ?? [])
  const there = `${s.path(paths.staff.bookings())}#${monthHeadId(fid(f, 'slot'))}`
  return (
    <StaffFrame chrome={vm.chrome} tab={vm.requestId === null ? 'day' : 'requests'}>
      <form
        className={chosen === null ? 'form staff-form' : 'form staff-form staff-form--known'}
        method="post"
        action={s.path(paths.staff.bookings())}
        noValidate
      >
        {(pick === undefined && months.length === 0) || none ? null : <MainSubmit />}
        <h1>{vm.requestId === null ? t.bookingForm.heading : t.bookingForm.headingRequest}</h1>
        <Csrf value={vm.chrome.csrf} />
        {vm.requestId === null ? null : (
          <input type="hidden" name="request_id" value={String(vm.requestId)} />
        )}
        {vm.form.problem === 'taken' ? (
          <Notice kind="error" role="alert" focus>
            <p>{t.bookingForm.taken}</p>
          </Notice>
        ) : null}
        {/* (cr-8-T19; openapi 1.9.0) A routine visit is not booked with doctor 1. */}
        {vm.form.problem === 'routine' ? (
          <Notice kind="error" role="alert" focus>
            <p>{t.visit.routine}</p>
          </Notice>
        ) : null}
        {vm.form.problem === 'search_limited' ? (
          <Notice kind="error" role="alert" focus>
            <p>{t.patients.limited}</p>
          </Notice>
        ) : null}
        <Summary f={f} />
        {/* (cr-8-T19) The calendar and the record booked for, from the page that opened the form. */}
        {vm.doctor === undefined ? null : calendars.length > 1 ? (
          // (cr-11-T133, DS-163) Beside the months, whose calendar they are can be changed.
          <CalendarSelect
            id={fid(f, 'doctor')}
            doctors={calendars}
            doctor={vm.doctor.id}
            action={there}
          />
        ) : (
          <p className="staff-form__for">
            <input type="hidden" name="doctor" value={String(vm.doctor.id)} />
            {t.visit.doctor} <bdi>{vm.doctor.name}</bdi>
          </p>
        )}
        {/* (cr-8-T36, R94) A check-up booked from the follow-ups list keeps its follow-up. */}
        {val(f, 'follow_up') === '' ? null : (
          <input type="hidden" name="follow_up" value={val(f, 'follow_up')} />
        )}
        {pick !== undefined || vm.patient === undefined || vm.patient === null ? null : (
          <p>
            <input type="hidden" name="patient" value={String(vm.patient.id)} />
            {t.visit.patient}{' '}
            <bdi>
              {vm.patient.first} {vm.patient.last}
            </bdi>
          </p>
        )}
        {vm.fixedSlot === null ? (
          <>
            {shown === undefined ? null : (
              <input type="hidden" name="shown_month" value={shown.first} />
            )}
            {months.length === 0 ? null : (
              <MonthButtons
                months={months}
                lang={s.lang}
                label={t.bookingForm.month}
                action={there}
              />
            )}
            <DayPick
              id={fid(f, 'slot')}
              lang={s.lang}
              legend={t.bookingForm.when}
              month={shown === undefined ? null : monthLabel(shown.first, s.lang)}
              days={vm.choices}
              chosen={slot}
              none={t.bookingForm.noFree}
              hint={t.bookingForm.onlyFree(s.n(ctx.config.booking.staff_months_ahead))}
              error={slotError === undefined ? null : message(f, slotError, t)}
            />
          </>
        ) : (
          <>
            <input type="hidden" name="slot" value={vm.fixedSlot.value} />
            <Notice line>
              {t.bookingForm.when}: <b>{s.when(vm.fixedSlot.startsAt)}</b>
            </Notice>
            {/* (bugs cr-11-T130-techlead-1, cr-11-sit3-functional-1; BA-150, DS-163) The months of the
                same calendar: a month button like the others, so all that was typed is kept. Not
                beside a request or a follow-up, nor in the cr-7 frame, whose server knows no months. */}
            {s.portal === null || vm.requestId !== null || val(f, 'follow_up') !== '' ? null : (
              <p>
                <button
                  className="btn btn--line btn--s"
                  type="submit"
                  name="month"
                  value={tehranDate(vm.fixedSlot.startsAt)}
                  formAction={there}
                  formNoValidate
                >
                  {t.bookingForm.another}
                </button>
              </p>
            )}
          </>
        )}
        {pick === undefined ? null : (
          <PickField
            id={fid(f, 'patient')}
            name="patient"
            lang={s.lang}
            kind="patients"
            place="visit"
            label={`${words.pick.label} ${t.bookingForm.optional}`}
            hint={words.pick.hint}
            pick={pick}
            backTo={{
              action: s.path(paths.staff.bookings()),
              field: fid(f, 'patient'),
              without: fid(f, 'first'),
            }}
            error={pickError === undefined ? null : message(f, pickError, t)}
          />
        )}
        {/* (Q16) The visit takes a chosen record's name and phone, whatever stands here, so
            portal.css puts these away when the script has chosen somebody. */}
        <div className="visitor">
          <StaffNames f={f} labels={t.bookingForm.names} english="kept" />
          <PhoneField {...staffPhone(s, f, 'tel')} legend={t.bookingForm.tel} />
        </div>
        <YesNo f={f} field="child" legend={t.bookingForm.child} chosen={val(f, 'child')} />
        <div data-age="">
          <Input
            f={f}
            field="age"
            label={t.bookingForm.age}
            kind="numeric"
            className="input input--short"
            required={false}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor={fid(f, 'reason')}>
            {t.bookingForm.reason}
          </label>
          <select
            className="input"
            id={fid(f, 'reason')}
            name="reason"
            required
            defaultValue={reason}
            {...invalid(f, 'reason')}
          >
            {/* (bug cr-8-functional-p3-01) No reason is chosen for the assistant. */}
            <option value="">{t.record.choose}</option>
            {/* (cr-8-T45, DS-84, bugs cr-8-sit11-mobile-3, -functional-3) the areas, the routine
                reason, the check-up reason and "other", as on the public and patient forms, so
                "Book" on a check-up keeps `post-op` chosen. */}
            {[...ctx.areas.map((a) => a.id), 'routine', 'post-op', 'other'].map((id) => (
              <option key={id} value={id}>
                {reasonName(ctx, t, id)}
              </option>
            ))}
          </select>
          <FieldErr f={f} field="reason" />
        </div>
        <fieldset className="field">
          <legend className="label">
            {t.bookingForm.op} <span className="optional">{t.bookingForm.optional}</span>
          </legend>
          <div className="choices choices--row">
            {(['yes', 'no', 'unsure'] as const).map((k) => (
              <label className="choice" key={k}>
                <input type="radio" name="op" value={k} defaultChecked={op === k} />
                {t.bookingForm.opChoices[k]}
              </label>
            ))}
          </div>
        </fieldset>
        <NoteInput f={f} />
        <div className="btn-row">
          <button className="btn" type="submit" disabled={none}>
            {t.bookingForm.submit}
          </button>
          <a className="btn btn--line" href={back}>
            {t.bookingForm.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}

/** The name and phone of the row itself, under what the server sends for the form (Q1, Q2). */
const storedVisitor = ({
  person,
  name,
  phone,
}: Pick<RequestRowVM, 'person' | 'name' | 'phone'>): FormValues => ({
  first: person?.first ?? name,
  last: person?.last ?? '',
  first_en: person?.firstEn ?? '',
  last_en: person?.lastEn ?? '',
  tel: phone ?? '',
})

export function StaffEditPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffEditVM>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const target = vm.target
  const isBooking = target.kind === 'booking'
  const record = target.kind === 'booking' ? target.booking : target.request
  const f: StaffForm = {
    prefix: 'e',
    values: { ...storedVisitor(record), ...vm.form.values },
    errors: vm.form.errors,
    messages: t.edit.errors,
  }
  const kind = isBooking ? 'bookings' : 'requests'
  const back = s.path(
    target.kind === 'booking'
      ? paths.staff.day(tehranDate(target.booking.startsAt))
      : paths.staff.requests(),
  )
  const emailOnly = target.kind === 'request' && target.request.email !== null
  return (
    <StaffFrame chrome={vm.chrome} tab={isBooking ? 'day' : 'requests'}>
      <form
        className="form staff-form"
        method="post"
        action={s.path(paths.staff.edit(kind, record.id))}
        noValidate
      >
        <h1>{isBooking ? t.edit.booking : t.edit.request}</h1>
        <Csrf value={vm.chrome.csrf} />
        <Notice line>
          {target.kind === 'booking' ? (
            <>
              {s.when(target.booking.startsAt)}
              {t.sep}
              {reasonName(ctx, t, target.booking.reason)}
              {t.sep}
              {t.row.reference('')}
              <Code>{s.reference(target.booking.reference)}</Code>. {t.edit.fixed}
            </>
          ) : (
            <>
              {t.edit.requestLine(
                s.when(target.request.createdAt),
                s.reference(target.request.reference),
              )}{' '}
              {t.edit.fixed}
            </>
          )}
        </Notice>
        <Summary f={f} />
        {/* (bug cr-11-sit2-functional-2-04, BA-93) A name the migration split, until it is saved. */}
        {record.nameCheck === true ? (
          <p>
            <span className="tag tag--off">{t.row.nameCheck}</span>
          </p>
        ) : null}
        <StaffNames f={f} labels={t.bookingForm.names} english="kept" />
        <PhoneField
          {...staffPhone(s, f, 'tel')}
          legend={t.bookingForm.tel}
          mark={emailOnly ? t.edit.telOptional : undefined}
          optional={emailOnly}
        />
        {target.kind === 'booking' ? (
          <>
            <YesNo
              f={f}
              field="child"
              legend={t.bookingForm.child}
              chosen={val(f, 'child', target.booking.child ? 'yes' : 'no')}
            />
            <div data-age="">
              <Input
                f={f}
                field="age"
                label={t.bookingForm.age}
                kind="numeric"
                className="input input--short"
                required={false}
                fallback={target.booking.age === null ? '' : s.n(target.booking.age)}
              />
            </div>
          </>
        ) : null}
        <NoteInput f={f} fallback={record.note} />
        <div className="btn-row">
          <button className="btn" type="submit">
            {t.edit.submit}
          </button>
          <a className="btn btn--line" href={back}>
            {t.edit.cancel}
          </a>
        </div>
      </form>
      <section className="stack staff-delete" aria-labelledby="del-h">
        <h2 id="del-h" className="h-staff">
          {t.edit.deleteHeading}
        </h2>
        <p>{isBooking ? t.edit.deleteLead : t.edit.deleteLeadRequest}</p>
        <div className="btn-row">
          <a
            className="btn btn--line"
            href={s.path(paths.staff.remove(kind, record.id))}
            data-dialog-link=""
          >
            {isBooking ? t.edit.deleteBooking : t.edit.deleteRequest}
          </a>
        </div>
      </section>
    </StaffFrame>
  )
}

/** The grid times of a day from the configuration, Latin "HH:mm". */
function gridTimes(ctx: StaffCtx): string[] {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
  const out: string[] = []
  for (
    let x = m(ctx.config.hours.opens);
    x <= m(ctx.config.hours.closes);
    x += ctx.config.booking.slot_minutes
  )
    out.push(`${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`)
  return out
}

export function StaffClosuresPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffClosuresVM>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const f: StaffForm = {
    prefix: 'k',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: t.closures.errors,
  }
  const times = gridTimes(ctx)
  const span = val(f, 'span', 'day')
  const select = (field: 'from' | 'to', label: string, options: string[], fallback: string) => (
    <div className="field">
      <label className="label" htmlFor={fid(f, field)}>
        {label}
      </label>
      <select
        className="input"
        id={fid(f, field)}
        name={field}
        defaultValue={val(f, field, fallback)}
        {...invalid(f, field)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {s.digits(o)}
          </option>
        ))}
      </select>
      <FieldErr f={f} field={field} />
    </div>
  )
  return (
    <StaffFrame chrome={vm.chrome} tab="closures">
      <div className="staff-split">
        {s.acts ? (
          <form className="form staff-form" method="post" action={s.path(paths.staff.closures())}>
            <h1>{t.closures.heading}</h1>
            <Csrf value={vm.chrome.csrf} />
            <Summary f={f} />
            <div className="field">
              <label className="label" htmlFor={fid(f, 'date')}>
                {t.closures.day}
              </label>
              <select
                className="input"
                id={fid(f, 'date')}
                name="date"
                required
                defaultValue={val(f, 'date')}
                {...invalid(f, 'date')}
              >
                {vm.officeDays.map((d) => (
                  <option key={d} value={d}>
                    {s.dayWithYear(d)}
                  </option>
                ))}
              </select>
              <FieldErr f={f} field="date" />
            </div>
            <fieldset
              className="field"
              id={fid(f, 'span')}
              aria-describedby={invalid(f, 'span')['aria-describedby']}
            >
              <legend className="label">{t.closures.span}</legend>
              <div className="choices choices--row">
                {(['day', 'hours'] as const).map((v) => (
                  <label className="choice" key={v}>
                    {/* aria-invalid on each radio, as on the public forms; axe accepts it */}
                    {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
                    <input
                      type="radio"
                      name="span"
                      value={v}
                      required
                      defaultChecked={span === v}
                      aria-invalid={invalid(f, 'span')['aria-invalid']}
                    />
                    {v === 'day' ? t.closures.whole : t.closures.hours}
                  </label>
                ))}
              </div>
              <FieldErr f={f} field="span" />
            </fieldset>
            <div className="field-pair" data-hours="">
              {select('from', t.closures.from, times.slice(0, -1), times[0] ?? '')}
              {select('to', t.closures.to, times.slice(1), times[times.length - 1] ?? '')}
            </div>
            <div className="field">
              <label className="label" htmlFor={fid(f, 'note')}>
                {t.closures.note} <span className="optional">{t.closures.noteOptional}</span>
              </label>
              <input
                className="input"
                id={fid(f, 'note')}
                name="note"
                maxLength={120}
                autoComplete="off"
                defaultValue={val(f, 'note')}
                {...invalid(f, 'note')}
              />
              <FieldErr f={f} field="note" />
            </div>
            <div className="btn-row">
              <button className="btn" type="submit">
                {t.closures.submit}
              </button>
            </div>
          </form>
        ) : (
          <h1>{t.closures.heading}</h1>
        )}
        <section className="stack" aria-labelledby="closed-h">
          <h2 id="closed-h" className="h-staff">
            {t.closures.list}
          </h2>
          {vm.items.length === 0 ? (
            <Notice>
              <p>{t.closures.empty}</p>
            </Notice>
          ) : (
            <ol className="rows">
              {vm.items.map((c) => (
                <li key={c.id} className="row row--plain">
                  <div className="row__main">
                    <p className="row__name">
                      {s.dayOf(tehranDate(c.startsAt))}
                      {t.sep}
                      {c.wholeDay
                        ? t.closures.wholeDay
                        : t.closures.range(s.time(c.startsAt), s.time(c.endsAt))}
                    </p>
                    {c.note === '' ? null : (
                      <p className="row__meta">
                        {t.row.closedNote} <bdi dir="auto">{c.note}</bdi>
                      </p>
                    )}
                    {c.bookings.length === 0 ? null : (
                      <Notice kind="warning">
                        <p>
                          <b>{t.closures.held(s.n(c.bookings.length))}</b> {t.closures.heldRest}
                        </p>
                        <ul>
                          {c.bookings.map((b) => (
                            <li key={b.id}>
                              {s.time(b.startsAt)}
                              {t.sep}
                              <bdi className="name-wrap">{b.name}</bdi>
                              {t.sep}
                              <Tel phone={b.phone} />
                              {s.acts ? (
                                <>
                                  {' '}
                                  <a
                                    href={s.path(paths.staff.cancelBooking(b.id))}
                                    data-dialog-link=""
                                  >
                                    {t.day.cancel}
                                  </a>
                                </>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </Notice>
                    )}
                  </div>
                  {s.acts ? (
                    <div className="row__act">
                      <ActionForm
                        action={s.path(paths.staff.reopenClosure(c.id))}
                        csrf={vm.chrome.csrf}
                        label={t.closures.reopen}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </StaffFrame>
  )
}
