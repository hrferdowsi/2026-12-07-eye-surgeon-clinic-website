// (cr-8-T36) Check-ups due (S58, R94, BA-85; staff.fa.html #followups; openapi
// /staff/follow-ups/): due in the next 14 days or overdue, each with the patient, phone, doctor and
// "booked" or "no booking". "Book" opens the staff booking form at the doctor's first free time
// with the follow-up and patient filled in (1.17.0, change request follow-up-book-link:
// /staff/follow-ups/{fid}/book/; no free time is answered with the doctor's day). In the Visits
// section of the staff pages.
import { portalPaths, type StaffFollowUpsVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { visitsDict } from '../../i18n/visits.js'
import { StaffFrame, Tel } from './parts.js'
import { checkupName } from './record-path.js'
import { useStaff } from './view.js'

export function StaffFollowUpsPage({ vm }: { vm: StaffFollowUpsVM }): ReactElement {
  const s = useStaff()
  const w = visitsDict(s.lang)
  const p = w.followUpsPage
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <h1>{p.title}</h1>
      <p className="soft">{p.intro}</p>
      {vm.items.length === 0 ? (
        <p className="soft">{p.none}</p>
      ) : (
        <ol className="rows">
          {vm.items.map((x) => (
            <li className="row" key={x.id}>
              <span className="row__time small">{s.dayOf(x.dueOn)}</span>
              <div className="row__main">
                <p className="row__name">
                  <a href={portalPaths.staff.section(s.lang, x.patient.id, 'path')}>
                    <bdi>
                      {x.patient.first} {x.patient.last}
                    </bdi>
                  </a>
                  {x.booking === null ? (
                    <span className="tag tag--off">{w.path.notBooked}</span>
                  ) : (
                    <span className="tag tag--held">
                      {w.path.booked(s.when(x.booking.startsAt))}
                    </span>
                  )}
                </p>
                <p className="row__meta">
                  <span>
                    {s.t.visit.number} <bdi dir="ltr">{s.digits(x.patient.number)}</bdi>
                  </span>
                  <span>
                    <bdi>{p.doctor(x.doctor.name)}</bdi>
                  </span>
                  {x.patient.tel === null ? null : <Tel phone={x.patient.tel} />}
                  {/* (cr-9-T4, DS-90) which check-up, after the phone, with the operation's date */}
                  <span>{checkupName(s, w, x, true, vm.today)}</span>
                </p>
                {x.note === '' ? null : (
                  <p className="small">
                    <bdi dir="auto">{x.note}</bdi>
                  </p>
                )}
              </div>
              {x.booking === null && s.acts ? (
                <div className="row__act">
                  <a
                    className="btn btn--line btn--s"
                    href={`${portalPaths.staff.followUps(s.lang)}${String(x.id)}/book/`}
                  >
                    {p.book}
                  </a>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </StaffFrame>
  )
}
