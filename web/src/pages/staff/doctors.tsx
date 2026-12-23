// (cr-8-T19) The doctors' weekly hours (S43, R68, D39; mockups/staff.fa.html#hours): a table of
// each doctor with the days, the hours and the length of a visit; doctor 1's hours are the
// configured ones and read-only (R20a). Admin and assistant correct another doctor's hours in a
// form folded under the row (POST /staff/doctors/{did}/hours/, HoursForm: per weekday
// `<day>_opens` and `<day>_closes`, both or neither, and one `slot_minutes`). A doctor reads
// only. A refused form (422) comes back with its summary first and its form open.
import { portalPaths, type StaffDoctorsVM, type Weekday } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { Csrf, StaffFrame } from './parts.js'
import { useStaff } from './view.js'

const DAYS: Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
type Doc = StaffDoctorsVM['doctors'][number]

function HoursForm({ vm, d, open }: { vm: StaffDoctorsVM; d: Doc; open: boolean }): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const v = t.visit
  const id = String(d.doctor.id)
  const at = (day: Weekday) => d.hours.find((h) => h.day === day)
  const sent = vm.form.values as Record<string, unknown>
  const typed = (name: string, fallback: string) => {
    const x = open ? sent[name] : undefined
    return typeof x === 'string' ? x : fallback
  }
  return (
    <details className="more" id={`h-${id}`} open={open ? true : undefined}>
      <summary>
        <span>
          {d.configured ? v.editHours : v.setHours}: <bdi>{d.doctor.name}</bdi>
        </span>
      </summary>
      <form
        className="form hours"
        method="post"
        action={portalPaths.staff.hours(lang, d.doctor.id)}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        {DAYS.map((day) => (
          <fieldset key={day} className="field hours__day">
            <legend className="label small">{t.weekdays[day]}</legend>
            <div className="hours__pair">
              <div className="field">
                <label className="label small" htmlFor={`h${id}-${day}-o`}>
                  {v.opens}
                </label>
                <input
                  className="input input--tel"
                  id={`h${id}-${day}-o`}
                  name={`${day}_opens`}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="16:00"
                  maxLength={5}
                  dir="ltr"
                  defaultValue={typed(`${day}_opens`, at(day)?.opens ?? '')}
                />
              </div>
              <div className="field">
                <label className="label small" htmlFor={`h${id}-${day}-c`}>
                  {v.closes}
                </label>
                <input
                  className="input input--tel"
                  id={`h${id}-${day}-c`}
                  name={`${day}_closes`}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="19:30"
                  maxLength={5}
                  dir="ltr"
                  defaultValue={typed(`${day}_closes`, at(day)?.closes ?? '')}
                />
              </div>
            </div>
          </fieldset>
        ))}
        <div className="field">
          <label className="label" htmlFor={`h${id}-slot`}>
            {v.slot}
          </label>
          <input
            className="input input--tel"
            id={`h${id}-slot`}
            name="slot_minutes"
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            dir="ltr"
            defaultValue={typed('slot_minutes', String(d.slotMinutes))}
          />
        </div>
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={t.sending}>
            {v.save}
          </button>
        </div>
      </form>
    </details>
  )
}

export function StaffDoctorsPage({ vm }: { vm: StaffDoctorsVM }): ReactElement {
  const s = useStaff()
  const { t } = s
  const v = t.visit
  const errors = vm.form.errors
  const ranges = (d: Doc) =>
    [...new Set(d.hours.map((h) => v.hoursTo(s.digits(h.opens), s.digits(h.closes))))].join(t.sep)
  return (
    <StaffFrame chrome={vm.chrome} tab="hours">
      <h1>{v.hoursHeading}</h1>
      {errors.length === 0 ? null : (
        <div className="errsum" role="alert" tabIndex={-1} data-focus="summary">
          <h2>{t.bookingForm.summary(s.n(errors.length))}</h2>
          <ul>
            {[
              ...new Set(
                errors.map((e) =>
                  e.field === 'slot_minutes' ? v.hoursErrors.slot_minutes : v.hoursErrors.hours,
                ),
              ),
            ].map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {/* A table wider than a phone scrolls in its region, which takes focus so a keyboard can
          scroll it (WCAG 2.1.1; axe scrollable-region-focusable). */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="tblwrap" role="region" aria-label={v.hoursHeading} tabIndex={0}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{v.colDoctor}</th>
              <th scope="col">{v.colDays}</th>
              <th scope="col">{v.colHours}</th>
              <th scope="col">{v.colSlot}</th>
              {s.acts ? (
                <th scope="col">
                  <span className="vh">{v.colActs}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {vm.doctors.map((d) => (
              <tr key={d.doctor.id}>
                <th scope="row">
                  <bdi>{d.doctor.name}</bdi>
                  {d.active ? null : <span className="tag tag--off">{v.inactive}</span>}
                </th>
                {d.configured && d.hours.length > 0 ? (
                  <>
                    <td>{d.hours.map((h) => t.weekdays[h.day]).join(t.sep)}</td>
                    <td>{ranges(d)}</td>
                    <td>{v.minutes(s.n(d.slotMinutes))}</td>
                  </>
                ) : (
                  <td colSpan={3} className="soft">
                    {v.noHours}
                  </td>
                )}
                {s.acts ? (
                  <td>
                    {d.doctor.id === 1 ? (
                      <span className="small soft">
                        <Icon name="lock" />
                        {v.fixed}
                      </span>
                    ) : (
                      <a
                        className={d.configured ? 'btn btn--quiet btn--s' : 'btn btn--line btn--s'}
                        href={`#h-${String(d.doctor.id)}`}
                      >
                        {d.configured ? v.editHours : v.setHours}
                      </a>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {s.acts
        ? vm.doctors
            .filter((d) => d.doctor.id !== 1)
            .map((d) => <HoursForm key={d.doctor.id} vm={vm} d={d} open={errors.length > 0} />)
        : null}
      <p className="small soft narrow">{v.hoursNote}</p>
    </StaffFrame>
  )
}
