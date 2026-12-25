// (cr-8-T19) A booking row of the day list in the portal chrome (DS-67, DS-60; design-spec F14,
// S42, S43; mockups/staff.fa.html#day): the status as one of six words (arrived with its time),
// the name a link to the record or "Not linked to a record" beside a plain name, the doctor when
// the list shows every doctor, the possible-operation and pathway marks, the payment state; and
// at most one filled button, the next step for the status. Admin and assistant check in, mark a
// no-show, confirm, cancel, correct and move to another doctor; a doctor only sends a patient in
// for examination and marks them seen. Every control is a POST form that works without script.
// As the cr-7 row did, it also shows "Confirmed" after Confirm (R31, DS F8), the booking's
// language (R35, BA-5, BA-13, BA-18) and "By the office" for a desk booking (R34 criterion 6).
import {
  paths,
  portalPaths,
  type BookingRowPortalFields,
  type BookingRowVM,
  type StaffRef,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { PatientNo } from '../../components/portal-chrome.js'
import { ActionForm, Csrf, LangName, Tel, reasonName, type StaffCtx } from './parts.js'
import { visitsDict } from '../../i18n/visits.js'
import { useStaff } from './view.js'

export type PortalBooking = BookingRowVM & BookingRowPortalFields

/** A row the cr-8 backend fills (openapi 1.9.0): it carries the visit status. */
export const isPortalBooking = (b: BookingRowVM): b is PortalBooking => 'visitStatus' in b

function StatusTag({ b }: { b: PortalBooking }): ReactElement {
  const s = useStaff()
  const t = s.t
  const v = t.visit.status
  switch (b.visitStatus) {
    case 'cancelled':
      return (
        <span className="tag tag--bad">
          {b.cancelledBy === 'patient' ? t.day.cancelledByPatient : t.day.cancelled}
        </span>
      )
    case 'arrived':
      return (
        <span className="tag tag--held">
          {v.arrived(b.arrivedAt === null ? '' : s.time(b.arrivedAt))}
        </span>
      )
    case 'in_exam':
      return <span className="tag tag--on">{v.in_exam}</span>
    case 'seen':
      return (
        <span className="tag">
          <Icon name="check" />
          {v.seen}
        </span>
      )
    case 'no_show':
      return <span className="tag tag--bad">{v.no_show}</span>
    default:
      return <span className="tag">{v.booked}</span>
  }
}

export function VisitRow({
  ctx,
  b,
  csrf,
  back,
  doctors,
  showDoctor,
}: {
  ctx: StaffCtx
  b: PortalBooking
  csrf: string
  /** The day path the POSTs return to. */
  back: string
  doctors: readonly StaffRef[]
  showDoctor: boolean
}): ReactElement {
  const s = useStaff()
  const { t, lang, n } = s
  const v = t.visit
  const vd = visitsDict(lang)
  const p = b.patient
  const status = b.visitStatus
  const cancelled = status === 'cancelled'
  const others = doctors.filter((d) => d.id !== b.doctor.id && d.role === 'doctor')
  const state = (to: 'in_exam' | 'seen' | 'no_show' | 'booked', label: string, cls: string) => (
    <ActionForm
      action={portalPaths.staff.visitState(lang, b.id)}
      csrf={csrf}
      label={label}
      className={cls}
      hidden={{ state: to, back }}
    />
  )
  const acts: ReactElement[] = []
  if (status === 'booked' && s.acts) {
    acts.push(
      <ActionForm
        key="in"
        action={portalPaths.staff.checkIn(lang, b.id)}
        csrf={csrf}
        label={v.checkIn}
        className="btn btn--s"
        hidden={{ back }}
      />,
    )
    if (!b.confirmed)
      acts.push(
        <ActionForm
          key="ok"
          action={s.path(paths.staff.confirmBooking(b.id))}
          csrf={csrf}
          label={t.day.confirm}
        />,
      )
    acts.push(<span key="ns">{state('no_show', v.noShow, 'btn btn--line btn--s')}</span>)
    acts.push(
      <a
        key="x"
        className="btn btn--line btn--s"
        href={s.path(paths.staff.cancelBooking(b.id))}
        data-dialog-link=""
      >
        {t.day.cancel}
      </a>,
    )
  }
  if (status === 'arrived')
    acts.push(<span key="ex">{state('in_exam', v.toExam, 'btn btn--s')}</span>)
  if (status === 'in_exam') acts.push(<span key="sn">{state('seen', v.seenDo, 'btn btn--s')}</span>)
  if (status === 'no_show' && s.acts)
    acts.push(<span key="bk">{state('booked', v.backToBooked, 'btn btn--quiet btn--s')}</span>)
  // (cr-9-T4, bug cr-8-audience-1-p1-2; design-spec "Row buttons", "Who sees which control":
  // the assistant and the admin, not a doctor; staff.fa.html#day) a checked-in visit's payment
  // form on its record, by a link to the visits section (no new route)
  if (s.acts && p !== null && (status === 'arrived' || status === 'in_exam' || status === 'seen'))
    acts.push(
      <a
        key="pay"
        className="btn btn--line btn--s"
        href={`${portalPaths.staff.section(lang, p.id, 'visits')}#pay-${String(b.id)}`}
      >
        {b.payment === null ? vd.payment.record : vd.payment.correct}
      </a>,
    )
  if (!cancelled && s.acts && status !== 'no_show')
    acts.push(
      <a
        key="ed"
        className="btn btn--quiet btn--s"
        href={s.path(paths.staff.edit('bookings', b.id))}
      >
        {t.day.edit}
      </a>,
    )
  const moveId = `mv-${String(b.id)}`
  /** An amount in tomans with grouped digits (٬ in Persian). */
  const money = (x: number) => {
    const g = s.digits(Math.round(x).toLocaleString('en-US'))
    return lang === 'fa' ? g.replace(/,/g, '٬') : g
  }
  return (
    <li
      className={cancelled ? 'row row--cancelled' : status === 'in_exam' ? 'row row--now' : 'row'}
    >
      <span className="row__time">{s.time(b.startsAt)}</span>
      <div className="row__main">
        <p className="row__name">
          {p === null ? (
            <bdi>{b.name}</bdi>
          ) : (
            <a href={portalPaths.staff.patient(lang, p.id)}>
              <bdi className="name-wrap">
                {p.first} {p.last}
              </bdi>
            </a>
          )}
          <StatusTag b={b} />
          {!cancelled && status === 'booked' ? (
            b.confirmed ? (
              <span className="tag">
                <Icon name="check" />
                {t.day.confirmed}
              </span>
            ) : (
              <span className="tag tag--new">{t.day.newTag}</span>
            )
          ) : null}
          {p === null && !cancelled ? <span className="tag tag--off">{v.notLinked}</span> : null}
          {b.surgeryHint === 'yes' || b.surgeryHint === 'unsure' ? (
            <span className="tag">
              <Icon name="info" />
              {v.possibleSurgery}
            </span>
          ) : null}
          {p !== null && p.stage !== 'none' ? (
            <span className="tag">
              {v.stage}: {t.patients.stages[p.stage]}
            </span>
          ) : null}
          {b.abroad && b.phone.trim() !== '' ? <span className="tag">{t.row.abroad}</span> : null}
        </p>
        <p className="row__meta">
          {p === null ? null : (
            <span>
              {v.number} <PatientNo value={p.number} lang={lang} />
            </span>
          )}
          <Tel phone={b.phone} />
          {showDoctor ? (
            <span>
              {v.doctor} <bdi>{b.doctor.name}</bdi>
            </span>
          ) : null}
          <span>{reasonName(ctx, t, b.reason)}</span>
          <span>
            {b.child ? (b.age === null ? t.row.childNoAge : t.row.child(n(b.age))) : t.row.adult}
          </span>
          <span>
            <LangName lang={b.lang} />
          </span>
          {b.source === 'staff' ? <span>{t.row.byOffice}</span> : null}
          {p === null ? (
            <span>
              {t.row.reference('')}
              <bdi dir="ltr">{s.reference(b.reference)}</bdi>
            </span>
          ) : null}
          {b.referralName === '' ? null : (
            <span>
              {v.referral} <bdi>{b.referralName}</bdi>
            </span>
          )}
          {p === null && b.patientNumberHint !== null ? (
            <span>{v.typedNumber(s.digits(b.patientNumberHint))}</span>
          ) : null}
          {cancelled ? null : b.payment !== null ? (
            <span>
              {b.payment.amount === null || b.payment.state === 'unpaid' ? (
                v.payment[b.payment.state]
              ) : (
                <>
                  <b>{v.payment[b.payment.state]}:</b>{' '}
                  <bdi>{v.fee.amount(money(b.payment.amount))}</bdi>
                </>
              )}
            </span>
          ) : status === 'arrived' || status === 'in_exam' || status === 'seen' ? (
            <span>{v.paymentNone}</span>
          ) : null}
          {cancelled || b.fee === null ? null : (
            <span>
              <b>{b.fee.kind === 'free' ? v.fee.free : v.fee.adjust}</b>{' '}
              <bdi>{v.fee.by(b.fee.by?.login.name ?? b.doctor.name, b.fee.why)}</bdi>
              {b.fee.kind === 'adjust' && (b.fee.percent !== null || b.fee.amount !== null) ? (
                <>
                  {': '}
                  <bdi>
                    {b.fee.percent !== null
                      ? v.fee.percent(n(b.fee.percent))
                      : v.fee.amount(money(b.fee.amount ?? 0))}
                  </bdi>
                </>
              ) : null}
            </span>
          )}
        </p>
        {b.note === '' ? null : (
          <p className="row__note">
            {t.row.note} <bdi dir="auto">{b.note}</bdi>
          </p>
        )}
      </div>
      {acts.length === 0 && !(status === 'booked' && s.acts && others.length > 0) ? null : (
        <div className="row__act row__act--full">
          {acts}
          {status === 'booked' && s.acts && others.length > 0 ? (
            <details className="more move">
              <summary>{v.move}</summary>
              <form
                method="post"
                action={portalPaths.staff.move(lang, b.id)}
                className="move__form"
              >
                <Csrf value={csrf} />
                <input type="hidden" name="back" value={back} />
                <label className="label small" htmlFor={moveId}>
                  {v.moveTo}
                </label>
                <select className="input" id={moveId} name="doctor" required>
                  {others.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button className="btn btn--line btn--s" type="submit" data-sending={t.sending}>
                  {v.moveDo}
                </button>
              </form>
            </details>
          ) : null}
        </div>
      )}
    </li>
  )
}
