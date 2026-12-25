// (cr-8-T14b) The search page in the portal chrome (R62, DS-61; design-spec F12, S47;
// mockups/staff.fa.html#patients): one field sent by POST (the term never reaches an address),
// "include archived" as a labelled tick, "create a new record" for those who may; the patients
// found with name, number (3+4, page digits, left to right), birth year, phone and the marks;
// then the bookings and requests the same term found, as on the cr-7 page.
import { portalPaths, type PatientRowVM, type StaffFindVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { PatientNo } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import {
  BookingActions,
  Born,
  BookingMain,
  Csrf,
  FieldErr,
  Notice,
  RequestRow,
  StaffFrame,
  Summary,
  Tel,
  invalid,
  val,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { useStaff, type WithChrome } from './view.js'

function PatientRow({ p }: { p: PatientRowVM }): ReactElement {
  const s = useStaff()
  const t = s.t.patients
  return (
    <li className="row row--plain">
      <div className="row__main">
        <p className="row__name">
          <a href={portalPaths.staff.patient(s.lang, p.id)}>
            <bdi className="name-wrap">
              {p.first} {p.last}
            </bdi>
          </a>
          {p.verified ? (
            <span className="tag tag--held">
              <Icon name="check" />
              {t.verified}
            </span>
          ) : (
            <span className="tag tag--off">{t.unverified}</span>
          )}
          {p.possibleDuplicate ? <span className="tag tag--new">{t.duplicate}</span> : null}
          {p.archived ? <span className="tag tag--off">{t.archived}</span> : null}
          {p.stage === 'none' ? null : (
            <span className="tag">
              {t.stage}: {t.stages[p.stage]}
            </span>
          )}
        </p>
        <p className="row__meta">
          <span>
            {t.number} <PatientNo value={p.number} lang={s.lang} />
          </span>
          <Born p={p} />
          {p.tel === null ? null : <Tel phone={p.tel} />}
        </p>
      </div>
    </li>
  )
}

export function PortalFindPage({
  ctx,
  vm,
}: {
  ctx: StaffCtx
  vm: WithChrome<StaffFindVM>
}): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const words = portalDict(lang).search
  const f: StaffForm = {
    prefix: 'f',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { q: t.patients.errors },
  }
  const patients = vm.patients ?? []
  const none =
    vm.searched && patients.length === 0 && vm.bookings.length === 0 && vm.requests.length === 0
  const err = invalid(f, 'q')
  // (bug cr-8-sit3-accessibility-1) After a search the new page puts focus on its heading;
  // a refused search (422) on its error summary instead (forms.js, as the account forms do).
  // The Patients page before any search (openapi 1.11.0, `searched: false`) moves nothing.
  const refused = vm.form.errors.length > 0
  const focusHeading = vm.searched && !refused
  return (
    <StaffFrame chrome={vm.chrome} tab="patients" search={false}>
      <h1
        tabIndex={focusHeading ? -1 : undefined}
        data-focus={focusHeading ? 'heading' : undefined}
      >
        {t.patients.heading}
      </h1>
      <Summary f={f} />
      <form
        className="filters"
        role="search"
        method="post"
        action={portalPaths.staff.find(lang)}
        aria-labelledby="f-q-label"
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <div className="field find__q">
          <label className="label small" htmlFor="f-q" id="f-q-label">
            {words.label}
          </label>
          <input
            className="input"
            id="f-q"
            name="q"
            type="search"
            inputMode="search"
            autoComplete="off"
            maxLength={80}
            required
            defaultValue={val(f, 'q')}
            aria-invalid={err['aria-invalid']}
            aria-describedby={['f-q-h', err['aria-describedby']].filter(Boolean).join(' ')}
          />
          <span className="hint" id="f-q-h">
            {t.patients.hint}
          </span>
          <FieldErr f={f} field="q" />
        </div>
        <label className="choice choice--plain">
          <input type="checkbox" name="archived" value="on" defaultChecked={vm.archived === true} />
          <span>{t.patients.withArchived}</span>
        </label>
        <button className="btn btn--line" type="submit">
          {words.find}
        </button>
        {s.acts ? (
          <a className="btn btn--line" href={portalPaths.staff.newPatient(lang)}>
            <Icon name="plus" />
            {t.patients.create}
          </a>
        ) : null}
      </form>
      {patients.length === 0 ? null : (
        <section aria-labelledby="find-p" className="stack-s">
          <h2 id="find-p" className="h-staff" role="status">
            {t.patients.found(s.n(patients.length))}
          </h2>
          <ol className="rows">
            {patients.map((p) => (
              <PatientRow key={p.id} p={p} />
            ))}
          </ol>
        </section>
      )}
      {none ? (
        <Notice role="status">
          <p>{t.patients.none}</p>
        </Notice>
      ) : null}
      {vm.bookings.length === 0 ? null : (
        <section aria-labelledby="find-b" className="stack-s">
          <h2 id="find-b" className="h-staff">
            {t.find.bookings}
          </h2>
          <ol className="rows">
            {vm.bookings.map((b) => (
              <li key={b.id} className={b.status === 'cancelled' ? 'row row--cancelled' : 'row'}>
                <span className="row__time">{s.time(b.startsAt)}</span>
                <BookingMain ctx={ctx} b={b} withDay />
                <BookingActions b={b} csrf={vm.chrome.csrf} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {vm.requests.length === 0 ? null : (
        <section aria-labelledby="find-r" className="stack-s">
          <h2 id="find-r" className="h-staff">
            {t.find.requests}
          </h2>
          <ol className="rows">
            {vm.requests.map((r) => (
              <RequestRow key={r.id} ctx={ctx} r={r} csrf={vm.chrome.csrf} />
            ))}
          </ol>
        </section>
      )}
    </StaffFrame>
  )
}
