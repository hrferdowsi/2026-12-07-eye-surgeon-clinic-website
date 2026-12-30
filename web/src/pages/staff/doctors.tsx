// (cr-8-T19; cr-11-T145) The doctors' weekly hours (S43, R68, R68a, D39; BA-157;
// mockups/staff.fa.html#hours): a table of each doctor with the days, the hours and the length of
// a visit. Doctor 1's hours are the configured ones, printed on every public page, so his row has
// no control (R20a). Another doctor's row links to the page of that doctor's hours (hours.tsx),
// the one hours form: for the admin and an assistant every row, for a doctor their own.
import { portalPaths, type StaffDoctorsVM, type StaffRef, type Weekday } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { hoursDict } from '../../i18n/hours.js'
import { StaffFrame } from './parts.js'
import { useStaff } from './view.js'

const DAYS: Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
type Doc = StaffDoctorsVM['doctors'][number]

export function StaffDoctorsPage({
  vm,
}: {
  // `saved`: whose hours were just saved (change request c10-frontend-developer-3-hours-saved).
  vm: StaffDoctorsVM & { saved?: StaffRef | null }
}): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const v = t.visit
  const h = hoursDict(lang)
  const mayOpen = (d: Doc) => d.doctor.id !== 1 && (s.acts || d.doctor.id === vm.ownId)
  const acts = vm.doctors.some(mayOpen)
  const range = (x: Doc['hours'][number]) => v.hoursTo(s.digits(x.opens), s.digits(x.closes))
  /** The days in the week's order; days with different hours are a line each (BA-157). */
  const week = (d: Doc) => {
    const hours = [...d.hours].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day))
    const [first] = hours
    return first !== undefined && hours.every((x) => range(x) === range(first)) ? (
      <>
        <td>{hours.map((x) => t.weekdays[x.day]).join(t.sep)}</td>
        <td>{range(first)}</td>
      </>
    ) : (
      <td colSpan={2}>
        <ul className="hlist">
          {hours.map((x) => (
            <li key={x.day}>
              {t.weekdays[x.day]}
              {t.sep}
              {range(x)}
            </li>
          ))}
        </ul>
      </td>
    )
  }
  // Until the server names the doctor: with one doctor whose hours can be set, it is that one.
  const others = vm.doctors.filter((d) => d.doctor.id !== 1)
  const saved = vm.saved ?? (others.length === 1 ? others[0]?.doctor : undefined)
  const notice =
    vm.chrome.notice === 'hours_saved' && saved !== undefined ? h.savedFor(saved.name) : null
  return (
    <StaffFrame chrome={vm.chrome} tab="hours" notice={notice}>
      <h1>{v.hoursHeading}</h1>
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
              {acts ? (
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
                    {week(d)}
                    <td>{v.minutes(s.n(d.slotMinutes))}</td>
                  </>
                ) : (
                  <td colSpan={3} className="soft">
                    {v.noHours}
                  </td>
                )}
                {acts ? (
                  <td>
                    {mayOpen(d) ? (
                      <a
                        className="btn btn--line btn--s"
                        href={portalPaths.staff.hours(lang, d.doctor.id)}
                      >
                        {d.configured ? v.editHours : v.setHours}
                        <span className="vh">: {d.doctor.name}</span>
                      </a>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small soft narrow hours-note">
        {h.fixed} {h.table}
      </p>
    </StaffFrame>
  )
}
