// (cr-8-T14b) The search page in the portal chrome (R62, DS-61; design-spec F12, S47;
// mockups/staff.fa.html#patients): the look-up sent by POST (the term never reaches an address),
// "include archived" as a labelled tick, "create a new record" for those who may; the patients
// found with name, number (page digits, left to right), birth year, the last four digits of the
// phone (cr-11-T48, DS-116: the whole number is on the record only) and the marks;
// then the bookings and requests the same term found, as on the cr-7 page.
import {
  nameFor,
  paths,
  portalPaths,
  type PatientRowVM,
  type RequestRowVM,
  type StaffFindVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { Typed, Combo } from '../../components/combo.js'
import { Code, PatientNo } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import {
  rowName,
  ActionForm,
  BookingActions,
  Born,
  BookingMain,
  Csrf,
  LangName,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  message,
  reasonName,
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
            <bdi className="name-wrap">{nameFor(s.lang, p)}</bdi>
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
          <Typed person={p} lang={s.lang} />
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
        <div className="vbar__head">
          <h1
            tabIndex={focusHeading ? -1 : undefined}
            data-focus={focusHeading ? 'heading' : undefined}
          >
            {t.patients.heading}
          </h1>
          <p>{t.patients.hint}</p>
        </div>
        {s.acts ? (
          <a className="btn btn--line btn--s" href={create}>
            <Icon name="plus" />
            {t.patients.create}
          </a>
        ) : null}
      </div>
      <Summary f={f} />
      {limited ? (
        <Notice kind="error" role="alert" focus>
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
          before={
            <label className="choice choice--plain">
              <input
                type="checkbox"
                name="archived"
                value="on"
                defaultChecked={vm.archived === true}
              />
              <span>{t.patients.withArchived}</span>
            </label>
          }
        />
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
              <CallRow key={r.id} ctx={ctx} r={r} csrf={vm.chrome.csrf} />
            ))}
          </ol>
        </section>
      )}
    </StaffFrame>
  )
}

/** (cr-11-T50; BA-97; staff.*.html#requests) A request to be called, in the portal chrome: at most
 *  one filled button, "Turn into a booking" beside it, and the rest in the row's menu. */
export function CallRow({
  ctx,
  r,
  csrf,
}: {
  ctx: StaffCtx
  r: RequestRowVM
  csrf: string
}): ReactElement {
  const s = useStaff()
  const { t } = s
  const q = t.requests
  const country =
    r.country === null ? null : 'other' in r.country ? r.country.other : s.country(r.country.code)
  const mark = (to: 'called' | 'closed', label: string, cls: string) => (
    <ActionForm
      action={s.path(paths.staff.markRequest(r.id, to))}
      csrf={csrf}
      label={label}
      className={cls}
    />
  )
  return (
    <li className="row row--call">
      <span className="row__time small">
        {s.shortDay(r.createdAt)}
        <br />
        {s.time(r.createdAt)}
      </span>
      <div className="row__main">
        <p className="row__name">
          <bdi>{rowName(s.lang, r)}</bdi>
          {r.status === 'new' ? <span className="tag tag--new">{q.newTag}</span> : null}
          {r.status === 'called' ? (
            <span className="tag">
              <Icon name="check" />
              {q.called}
            </span>
          ) : null}
          {r.status === 'closed' ? (
            <span className="tag tag--off">
              {r.bookingId === null ? q.closedTag : t.row.booked}
            </span>
          ) : null}
          {r.abroad ? <span className="tag">{t.row.abroad}</span> : null}
          {r.nameCheck === true ? <span className="tag tag--off">{t.row.nameCheck}</span> : null}
          {r.cause === 'none_free' ? <span className="tag tag--held">{q.noneFree}</span> : null}
          {r.cause === 'paused' ? <span className="tag tag--held">{q.paused}</span> : null}
        </p>
        <p className="row__meta">
          {r.phone === null ? null : <Tel phone={r.phone} />}
          {r.email === null ? null : (
            <span>
              {t.row.email} <bdi dir="ltr">{r.email}</bdi>
            </span>
          )}
          {r.whom === undefined ? null : <span>{t.row.whom[r.whom]}</span>}
          <span>{reasonName(ctx, t, r.reason)}</span>
          {r.lang === 'fa' && country === null ? null : (
            <span>
              <LangName lang={r.lang} />
              {country === null ? null : (
                <>
                  {t.sep}
                  {country}
                </>
              )}
            </span>
          )}
          {r.abroad ? (
            <span>
              {q.via} {q.ways[r.via]}
            </span>
          ) : null}
          {r.preferredDays.length === 0 ? null : (
            <span>
              {q.days} {r.preferredDays.map((d) => t.weekdays[d]).join(t.sep)}
            </span>
          )}
          {r.promiseDay === null || r.abroad ? null : (
            <span>
              {q.callBy} {s.dayOf(r.promiseDay)}
            </span>
          )}
          <span>
            {t.visit.facts.reference} <Code>{s.reference(r.reference)}</Code>
          </span>
        </p>
        {r.note === '' ? null : (
          <p className="row__note">
            {t.row.note} <bdi dir="auto">{r.note}</bdi>
          </p>
        )}
      </div>
      {s.acts ? (
        <div className="row__act">
          {r.status === 'new' ? mark('called', q.markCalled, 'btn btn--s') : null}
          {r.status === 'closed' ? null : (
            <a className="btn btn--line btn--s" href={s.path(paths.staff.bookRequest(r.id))}>
              {q.toBooking}
            </a>
          )}
          <details className="vmenu" data-menu="">
            <summary aria-label={t.visit.menuFor(rowName(s.lang, r))}>
              <Icon name="dots" />
            </summary>
            <div className="me__panel">
              <a href={s.path(paths.staff.edit('requests', r.id))}>{q.edit}</a>
              {r.status === 'closed' ? null : mark('closed', q.close, '')}
            </div>
          </details>
        </div>
      ) : null}
    </li>
  )
}
