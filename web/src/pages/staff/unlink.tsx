// (cr-11-T146; R70a, BA-143, DS-161; openapi Q23; mockups/schedule.fa.html#unlink) The question before
// a wrong link between a visit and a record is removed. It names the record, says that the visit is
// not cancelled, and, of a patient who is here, that the visit goes back to "booked".
import { portalPaths, tehranDate, type StaffUnlinkVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { BackLink } from '../../components/portal-chrome.js'
import { Csrf, Notice, RecordIn, StaffFrame } from './parts.js'
import { useStaff } from './view.js'

export function StaffUnlinkPage({ vm }: { vm: StaffUnlinkVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const b = vm.booking
  const status = b.visitStatus
  const day = portalPaths.staff.day(lang, tehranDate(b.startsAt))
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      {/* #done: the 303 keeps it, so the day opens at the answer (OneShot). */}
      <form
        className="stack staff-form"
        method="post"
        action={`${portalPaths.staff.unlink(lang, b.id)}#done`}
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="patient" value={String(vm.patient.id)} />
        <BackLink href={day}>{v.linkBack}</BackLink>
        <h1 tabIndex={-1} data-focus="heading">
          <RecordIn text={v.wrong.question} person={vm.patient} />
        </h1>
        <dl className="kv narrow">
          <dt>{v.wrong.visit}</dt>
          <dd>
            {s.when(b.startsAt)} · <bdi>{b.doctor.name}</bdi>
          </dd>
          <dt>{v.heads.status}</dt>
          <dd>{status === 'cancelled' ? t.day.cancelled : v.status[status]}</dd>
        </dl>
        <p className="narrow">{v.wrong.stays}</p>
        {status === 'arrived' || status === 'in_exam' ? (
          <Notice kind="warning" line>
            {v.wrong.again}
          </Notice>
        ) : null}
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={t.sending}>
            {v.wrong.remove}
          </button>
          <a className="btn btn--line" href={day}>
            {v.wrong.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}
