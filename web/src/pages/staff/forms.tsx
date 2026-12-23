// S25 (R34), S26 (R32a) and S18 (R33): the phone booking, the correction and the closing forms.
// Field names are openapi.yaml's StaffBookingForm, StaffEditForm and ClosureForm.
import {
  paths,
  tehranDate,
  type StaffBookingFormVM,
  type StaffClosuresVM,
  type StaffEditVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../../format.js'
import { referenceLabel } from '../../format-time.js'
import { staffFa as t } from '../../i18n/staff.js'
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
  dayOf,
  dayWithYear,
  fid,
  invalid,
  n,
  reasonName,
  time,
  val,
  when,
  type StaffCtx,
  type StaffForm,
} from './parts.js'

export function StaffBookingFormPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: StaffBookingFormVM
}): ReactElement {
  const f: StaffForm = {
    prefix: 'n',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: t.bookingForm.errors,
  }
  const slot = val(f, 'slot', vm.fixedSlot?.value ?? '')
  const reason = val(f, 'reason')
  const free = vm.choices.flatMap((d) => d.slots.filter((s) => s.state === 'free'))
  const back = vm.requestId === null ? paths.staff.today() : paths.staff.requests()
  return (
    <StaffFrame chrome={vm.chrome} tab={vm.requestId === null ? 'day' : 'requests'}>
      <form className="form staff-form" method="post" action={paths.staff.bookings()}>
        <h1>{vm.requestId === null ? t.bookingForm.heading : t.bookingForm.headingRequest}</h1>
        <Csrf value={vm.chrome.csrf} />
        {vm.requestId === null ? null : (
          <input type="hidden" name="request_id" value={String(vm.requestId)} />
        )}
        {vm.form.problem === 'taken' ? (
          <Notice danger role="alert">
            <p>{t.bookingForm.taken}</p>
          </Notice>
        ) : null}
        <Summary f={f} dict={t} />
        {vm.fixedSlot === null ? (
          free.length === 0 ? (
            <Notice>
              <p>{t.bookingForm.noFree}</p>
            </Notice>
          ) : (
            <div className="field">
              <label className="label" htmlFor={fid(f, 'slot')}>
                {t.bookingForm.when}
              </label>
              <p className="hint" id={`${fid(f, 'slot')}-h`}>
                {t.bookingForm.onlyFree}
              </p>
              <select
                className="input"
                id={fid(f, 'slot')}
                name="slot"
                required
                defaultValue={slot}
                aria-invalid={invalid(f, 'slot')['aria-invalid']}
                aria-describedby={[`${fid(f, 'slot')}-h`, invalid(f, 'slot')['aria-describedby']]
                  .filter((x) => x !== undefined)
                  .join(' ')}
              >
                {vm.choices.map((d) =>
                  d.slots.some((s) => s.state === 'free') ? (
                    <optgroup key={d.date} label={dayOf(d.date)}>
                      {d.slots
                        .filter((s) => s.state === 'free')
                        .map((s) => (
                          <option key={s.value} value={s.value}>
                            {`${dayOf(d.date)}، ${time(s.startsAt)}`}
                          </option>
                        ))}
                    </optgroup>
                  ) : null,
                )}
              </select>
              <FieldErr f={f} field="slot" />
            </div>
          )
        ) : (
          <>
            <input type="hidden" name="slot" value={vm.fixedSlot.value} />
            <p className="notice">
              <span>
                {t.bookingForm.when}: <b>{when(vm.fixedSlot.startsAt)}</b>
              </span>
            </p>
          </>
        )}
        <Input f={f} field="name" label={t.bookingForm.name} maxLength={80} />
        <Input
          f={f}
          field="tel"
          label={t.bookingForm.tel}
          kind="tel"
          className="input input--tel"
        />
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
            defaultValue={reason === '' ? (ctx.areas[0]?.id ?? 'other') : reason}
            {...invalid(f, 'reason')}
          >
            {ctx.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
            <option value="other">{t.row.other}</option>
          </select>
          <FieldErr f={f} field="reason" />
        </div>
        <NoteInput f={f} />
        <div className="btn-row">
          <button
            className="btn"
            type="submit"
            disabled={vm.fixedSlot === null && free.length === 0}
          >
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

export function StaffEditPage({ ctx, vm }: { ctx: StaffCtx; vm: StaffEditVM }): ReactElement {
  const target = vm.target
  const f: StaffForm = {
    prefix: 'e',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: t.edit.errors,
  }
  const isBooking = target.kind === 'booking'
  const record = target.kind === 'booking' ? target.booking : target.request
  const kind = isBooking ? 'bookings' : 'requests'
  const back =
    target.kind === 'booking'
      ? paths.staff.day(tehranDate(target.booking.startsAt))
      : paths.staff.requests()
  const emailOnly = target.kind === 'request' && target.request.email !== null
  return (
    <StaffFrame chrome={vm.chrome} tab={isBooking ? 'day' : 'requests'}>
      <form className="form staff-form" method="post" action={paths.staff.edit(kind, record.id)}>
        <h1>{isBooking ? t.edit.booking : t.edit.request}</h1>
        <Csrf value={vm.chrome.csrf} />
        <p className="notice">
          <span>
            {target.kind === 'booking' ? (
              <>
                {when(target.booking.startsAt)}، {reasonName(ctx, target.booking.reason)}،{' '}
                {t.row.reference('')}
                <bdi>{referenceLabel(target.booking.reference, 'fa')}</bdi>. {t.edit.fixed}
              </>
            ) : (
              <>
                {t.edit.requestLine(
                  when(target.request.createdAt),
                  referenceLabel(target.request.reference, 'fa'),
                )}{' '}
                {t.edit.fixed}
              </>
            )}
          </span>
        </p>
        <Summary f={f} dict={t} />
        <Input
          f={f}
          field="name"
          label={t.bookingForm.name}
          fallback={record.name}
          maxLength={80}
        />
        <Input
          f={f}
          field="tel"
          label={t.bookingForm.tel}
          kind="tel"
          className="input input--tel"
          fallback={record.phone ?? ''}
          {...(emailOnly ? { optional: t.edit.telOptional } : {})}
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
                fallback={
                  target.booking.age === null ? '' : digits(String(target.booking.age), 'fa')
                }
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
            href={paths.staff.remove(kind, record.id)}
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
  vm: StaffClosuresVM
}): ReactElement {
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
            {digits(o, 'fa')}
          </option>
        ))}
      </select>
      <FieldErr f={f} field={field} />
    </div>
  )
  return (
    <StaffFrame chrome={vm.chrome} tab="closures">
      <div className="staff-split">
        <form className="form staff-form" method="post" action={paths.staff.closures()}>
          <h1>{t.closures.heading}</h1>
          <Csrf value={vm.chrome.csrf} />
          <Summary f={f} dict={t} />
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
                  {dayWithYear(d)}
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
                      {dayOf(tehranDate(c.startsAt))}،{' '}
                      {c.wholeDay
                        ? t.closures.wholeDay
                        : t.closures.range(time(c.startsAt), time(c.endsAt))}
                    </p>
                    {c.note === '' ? null : (
                      <p className="row__meta">
                        {t.row.closedNote} <bdi dir="auto">{c.note}</bdi>
                      </p>
                    )}
                    {c.bookings.length === 0 ? null : (
                      <Notice danger>
                        <p>
                          <b>{t.closures.held(n(c.bookings.length))}</b> {t.closures.heldRest}
                        </p>
                        <ul>
                          {c.bookings.map((b) => (
                            <li key={b.id}>
                              {time(b.startsAt)}، <bdi className="name-wrap">{b.name}</bdi>،{' '}
                              <Tel phone={b.phone} />{' '}
                              <a href={paths.staff.cancelBooking(b.id)} data-dialog-link="">
                                {t.day.cancel}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </Notice>
                    )}
                  </div>
                  <div className="row__act">
                    <ActionForm
                      action={paths.staff.reopenClosure(c.id)}
                      csrf={vm.chrome.csrf}
                      label={t.closures.reopen}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </StaffFrame>
  )
}
