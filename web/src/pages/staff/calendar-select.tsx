// (cr-11-T133; cr-11-69, DS-163, DS-185; openapi Q24, StaffBookingForm.show) Whose calendar the days
// under it are, with the button that shows another one's. The button is the form's own submit, so all
// that was typed is kept and it works without script; only `show` is acted on.
import type { StaffRef } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { useStaff } from './view.js'

export function CalendarSelect({
  id,
  doctors,
  doctor,
  action,
}: {
  id: string
  doctors: readonly StaffRef[]
  /** The calendar on screen. */
  doctor: number
  /** The form's address with the fragment of the month's heading, as the month buttons have. */
  action: string
}): ReactElement {
  const { t } = useStaff()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {t.visit.doctorField}
      </label>
      <div className="combo__row calendars">
        {/* The inner box: the room for a search icon is for a field that has one. */}
        <div className="combo__box">
          <div>
            <select className="input" id={id} name="doctor" defaultValue={String(doctor)}>
              {doctors.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          className="btn btn--line"
          type="submit"
          name="show"
          value="1"
          formAction={action}
          formNoValidate
        >
          {t.visit.show}
        </button>
      </div>
    </div>
  )
}
