// (cr-8-T14b) The search page in the portal chrome (R62, DS-61; design-spec F12, S47;
// mockups/staff.fa.html#patients): the look-up sent by POST (the term never reaches an address),
// "include archived" as a labelled tick, "create a new record" for those who may; the patients
// found with name, number (page digits, left to right), birth year, the last four digits of the
// phone (cr-11-T48, DS-116: the whole number is on the record only) and the marks;
// then the bookings and requests the same term found, as on the cr-7 page.
import { portalPaths, type PatientRowVM, type StaffFindVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { Combo } from '../../components/combo.js'
import { Code, PatientNo } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import {
  BookingActions,
  Born,
  BookingMain,
  Csrf,
  Notice,
  RequestRow,
  StaffFrame,
  Summary,
  message,
  val,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { useStaff, type WithChrome } from './view.js'

function PatientRow({ p }: { p: PatientRowVM }): ReactElement {
  const s = useStaff()
  const t = s.t.patients
  return (
    <li className="row row--find">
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
          {(p.telEnd ?? '') === '' ? null : (
            <span>
              {portalDict(s.lang).combo.tel} <Code>{s.digits(p.telEnd ?? '')}</Code>
            </span>
          )}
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
  const words = portalDict(lang).combo.patients
  const f: StaffForm = {
    prefix: 'f',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: { q: t.patients.errors },
  }
  const patients = vm.patients ?? []
  const none =
    vm.searched &&
    vm.form.problem === null &&
    patients.length === 0 &&
    vm.bookings.length === 0 &&
    vm.requests.length === 0
  const q = val(f, 'q')
  const error = f.errors.find((e) => e.field === 'q')
  const limited = vm.form.problem === 'search_limited'
  const create = portalPaths.staff.newPatient(lang)
  // (bug cr-8-sit3-accessibility-1) After a search the new page puts focus on its heading;
  // a refused search (422) on its error summary instead (forms.js, as the account forms do).
  // The Patients page before any search (openapi 1.11.0, `searched: false`) moves nothing.
  const refused = vm.form.errors.length > 0 || limited
  const focusHeading = vm.searched && !refused
  return (
    <StaffFrame chrome={vm.chrome} tab="patients">
      <div className="vbar">
        <h1
          tabIndex={focusHeading ? -1 : undefined}
          data-focus={focusHeading ? 'heading' : undefined}
        >
          {t.patients.heading} <small>{t.patients.hint}</small>
        </h1>
        {s.acts ? (
          <a className="btn btn--line btn--s" href={create}>
            <Icon name="plus" />
            {t.patients.create}
          </a>
        ) : null}
      </div>
      <Summary f={f} />
      {limited ? (
        <Notice kind="warning" role="status" focus>
          <p>{t.patients.limited}</p>
        </Notice>
      ) : null}
      <form
        className="filters filters--lookup"
        role="search"
        method="post"
        action={portalPaths.staff.find(lang)}
        aria-label={words.label}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <Combo
          id="f-q"
          lang={lang}
          kind="patients"
          label={words.label}
          hint={words.hint}
          value={q}
          error={error === undefined ? null : message(f, error, t)}
          open={(id) => portalPaths.staff.patient(lang, id)}
        />
        <label className="choice choice--plain">
          <input type="checkbox" name="archived" value="on" defaultChecked={vm.archived === true} />
          <span>{t.patients.withArchived}</span>
        </label>
      </form>
      {patients.length === 0 ? null : (
        <section aria-labelledby="find-p" className="stack-s">
          <h2 id="find-p" className="h-staff" role="status">
            {t.patients.found(s.n(patients.length), q, patients.length === 1)}
          </h2>
          <ol className="rows">
            {patients.map((p) => (
              <PatientRow key={p.id} p={p} />
            ))}
          </ol>
        </section>
      )}
      {none ? (
        <div className="stack-s">
          <Notice role="status">
            <p>{t.patients.none}</p>
          </Notice>
          {/* (BA-126) The typed name goes into the new record's form by POST, never in an address. */}
          {s.acts ? (
            <form method="post" action={create}>
              <Csrf value={vm.chrome.csrf} />
              <input type="hidden" name="start" value="on" />
              <input type="hidden" name="q" value={q} />
              <button className="btn btn--line" type="submit">
                <Icon name="plus" />
                {t.patients.create}
              </button>
            </form>
          ) : null}
        </div>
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
