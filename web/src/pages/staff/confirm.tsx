// S16, R32, R37, D10: the cancel and delete questions. Without script each is an ordinary page,
// the safe choice beside the destructive one; forms.js fetches the same page and shows its
// [data-dialog] part in a native modal dialog (focus kept inside, Escape closes, focus returns).
// (cr-8-T14a) In the page's language.
import { paths, tehranDate, type StaffConfirmVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { Csrf, FieldErr, StaffFrame, Tel, type StaffCtx, type StaffForm } from './parts.js'
import { useStaff, type WithChrome } from './view.js'

export function StaffConfirmPage({
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffConfirmVM>
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const target = vm.target
  const booking = target.kind === 'booking' ? target.booking : null
  const name = target.kind === 'booking' ? target.booking.name : target.request.name
  const back = s.path(
    booking === null ? paths.staff.requests() : paths.staff.day(tehranDate(booking.startsAt)),
  )
  const f: StaffForm = {
    prefix: 'q',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { free: { required: t.confirm.freeLegend, invalid: t.confirm.freeLegend } },
  }
  const action = s.path(
    vm.action === 'cancel' && booking !== null
      ? paths.staff.cancelBooking(booking.id)
      : paths.staff.remove(
          target.kind === 'booking' ? 'bookings' : 'requests',
          target.kind === 'booking' ? target.booking.id : target.request.id,
        ),
  )
  const chosen = typeof vm.form.values.free === 'string' ? vm.form.values.free : 'open'
  return (
    <StaffFrame chrome={vm.chrome} tab={booking === null ? 'requests' : 'day'}>
      <div className="dialog-page">
        <section className="dialog" data-dialog="" aria-labelledby="dg-h">
          {vm.action === 'cancel' && booking !== null ? (
            <>
              <h1 id="dg-h">{t.confirm.cancelHeading(booking.name)}</h1>
              <p>{s.when(booking.startsAt)}</p>
              <div className="notice notice--danger">
                <Icon name="alert" />
                <p>
                  <b>{t.confirm.noMessage}</b>
                  {/* (bug cr-8-sit5-functional-2) no phone sentence when no phone is recorded */}
                  {booking.phone.trim() === '' ? null : (
                    <>
                      {' '}
                      {t.confirm.callYourself} <Tel phone={booking.phone} />
                      {booking.abroad ? <> {t.confirm.abroadNumber}</> : null}
                    </>
                  )}
                </p>
              </div>
              <form className="stack" method="post" action={action} data-staff-action="">
                <Csrf value={vm.chrome.csrf} />
                <fieldset
                  className="field"
                  id="q-free"
                  aria-describedby={vm.form.errors.length > 0 ? 'q-free-e' : undefined}
                >
                  <legend className="label">{t.confirm.freeLegend}</legend>
                  <div className="choices">
                    <label className="choice">
                      <input
                        type="radio"
                        name="free"
                        value="open"
                        required
                        defaultChecked={chosen === 'open'}
                        aria-invalid={vm.form.errors.length > 0 ? true : undefined}
                      />
                      {t.confirm.freeOpen}
                    </label>
                    <label className="choice">
                      <input
                        type="radio"
                        name="free"
                        value="closed"
                        required
                        defaultChecked={chosen === 'closed'}
                        aria-invalid={vm.form.errors.length > 0 ? true : undefined}
                      />
                      {t.confirm.freeClosed}
                    </label>
                  </div>
                  <FieldErr f={f} field="free" />
                </fieldset>
                <div className="btn-row">
                  <button className="btn btn--danger" type="submit" data-sending={t.sending}>
                    {t.confirm.cancelYes}
                  </button>
                  <a className="btn btn--line" href={back} data-dialog-close="">
                    {t.confirm.cancelNo}
                  </a>
                </div>
              </form>
            </>
          ) : (
            <>
              <h1 id="dg-h">{t.confirm.deleteHeading(name)}</h1>
              {/* (cr-8-T19; openapi 1.9.0) A booking linked to a record is not deleted (409). */}
              {vm.form.problem === 'linked' ? (
                <div className="notice notice--danger" role="alert">
                  <Icon name="alert" />
                  <p>{t.visit.linked}</p>
                </div>
              ) : null}
              <p>
                {booking === null
                  ? t.confirm.deleteRequest
                  : t.confirm.deleteBooking(s.when(booking.startsAt))}
              </p>
              <form className="btn-row" method="post" action={action} data-staff-action="">
                <Csrf value={vm.chrome.csrf} />
                <button className="btn btn--danger" type="submit" data-sending={t.sending}>
                  {t.confirm.deleteYes}
                </button>
                <a className="btn btn--line" href={back} data-dialog-close="">
                  {t.confirm.deleteNo}
                </a>
              </form>
            </>
          )}
        </section>
      </div>
    </StaffFrame>
  )
}
