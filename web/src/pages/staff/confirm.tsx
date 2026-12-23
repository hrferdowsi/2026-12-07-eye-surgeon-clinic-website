// S16, R32, R37, D10: the cancel and delete questions. Without script each is an ordinary page,
// the safe choice beside the destructive one; forms.js fetches the same page and shows its
// [data-dialog] part in a native modal dialog (focus kept inside, Escape closes, focus returns).
import { paths, tehranDate, type StaffConfirmVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { staffFa as t } from '../../i18n/staff.js'
import { Csrf, FieldErr, StaffFrame, Tel, when, type StaffCtx, type StaffForm } from './parts.js'

export function StaffConfirmPage({ vm }: { ctx: StaffCtx; vm: StaffConfirmVM }): ReactElement {
  const target = vm.target
  const booking = target.kind === 'booking' ? target.booking : null
  const name = target.kind === 'booking' ? target.booking.name : target.request.name
  const back =
    booking === null ? paths.staff.requests() : paths.staff.day(tehranDate(booking.startsAt))
  const f: StaffForm = {
    prefix: 'q',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { free: { required: t.confirm.freeLegend, invalid: t.confirm.freeLegend } },
  }
  const action =
    vm.action === 'cancel' && booking !== null
      ? paths.staff.cancelBooking(booking.id)
      : paths.staff.remove(
          target.kind === 'booking' ? 'bookings' : 'requests',
          target.kind === 'booking' ? target.booking.id : target.request.id,
        )
  const chosen = typeof vm.form.values.free === 'string' ? vm.form.values.free : 'open'
  return (
    <StaffFrame chrome={vm.chrome} tab={booking === null ? 'requests' : 'day'}>
      <div className="dialog-page">
        <section className="dialog" data-dialog="" aria-labelledby="dg-h">
          {vm.action === 'cancel' && booking !== null ? (
            <>
              <h1 id="dg-h">{t.confirm.cancelHeading(booking.name)}</h1>
              <p>{when(booking.startsAt)}</p>
              <div className="notice notice--danger">
                <Icon name="alert" />
                <p>
                  <b>{t.confirm.noMessage}</b> {t.confirm.callYourself}{' '}
                  <Tel phone={booking.phone} />
                  {booking.abroad ? <> {t.confirm.abroadNumber}</> : null}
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
              <p>
                {booking === null
                  ? t.confirm.deleteRequest
                  : t.confirm.deleteBooking(when(booking.startsAt))}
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
