// (cr-8-T19) "Which patient's record does this booking belong to?" (S42, DS-68, R70; design-spec
// F14; mockups/staff.fa.html#checkin): the booking with its name, phone, time, reason and the
// patient number the patient typed; the likely records with what matched, each with "It is this
// patient: check in" (a POST that links and checks in) and "Open the record"; another search
// (POST, so the term never reaches an address); and "Create a new record", prefilled from the
// booking. (cr-11-T70, R105) Each record shows its email or that it has none; choosing one adds the
// booking's to an empty record, on the server. Focus goes to the heading. A problem (409) is said above it.
import { portalPaths, type PatientRowVM, type StaffLinkVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { BackLink, PatientNo } from '../../components/portal-chrome.js'
import { Born, Csrf, Notice, StaffFrame, Tel, reasonName, type StaffCtx } from './parts.js'
import { RecordEmail } from './record-fields.js'
import { useStaff } from './view.js'

function Candidate({
  vm,
  p,
  primary,
}: {
  vm: StaffLinkVM
  p: PatientRowVM
  primary: boolean
}): ReactElement {
  const s = useStaff()
  const { lang } = s
  const r = s.t.record
  const t = s.t.patients
  const v = s.t.visit
  return (
    <li className="row row--plain row--stack">
      <div className="row__main">
        <p className="row__name">
          <bdi className="name-wrap">
            {p.first} {p.last}
          </bdi>
          {p.verified ? (
            <span className="tag tag--held">
              <Icon name="check" />
              {t.verified}
            </span>
          ) : (
            <span className="tag tag--off">{t.unverified}</span>
          )}
          {p.possibleDuplicate ? <span className="tag tag--new">{t.duplicate}</span> : null}
        </p>
        <p className="row__meta">
          <span>
            {t.number} <PatientNo value={p.number} lang={lang} />
          </span>
          <Born p={p} />
          {p.tel === null ? null : <Tel phone={p.tel} />}
          <RecordEmail email={p.email} />
          {p.matched.length === 0 ? null : (
            <span>
              <b>{v.matched}</b> {p.matched.map((m) => r.matchedWhat[m]).join(s.t.sep)}
            </span>
          )}
        </p>
      </div>
      <div className="row__act">
        <form method="post" action={portalPaths.staff.link(lang, vm.booking.id)} className="act">
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="patient" value={String(p.id)} />
          <button
            className={primary ? 'btn btn--s' : 'btn btn--line btn--s'}
            type="submit"
            data-sending={s.t.sending}
          >
            {vm.arrives === false ? v.thisOneLink : v.thisOne}
          </button>
        </form>
        <a className="btn btn--quiet btn--s" href={portalPaths.staff.patient(lang, p.id)}>
          {v.openRecord}
        </a>
      </div>
    </li>
  )
}

export function StaffLinkPage({ ctx, vm }: { ctx: StaffCtx; vm: StaffLinkVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const b = vm.booking
  const problem = vm.form.problem
  const q = (vm.form.values as Record<string, unknown>).q
  const results = vm.results
  const none = vm.likely.length === 0 && (results === null || results.length === 0)
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <div className="stack">
        <BackLink href={portalPaths.staff.day(lang, b.startsAt.slice(0, 10))}>
          {v.linkBack}
        </BackLink>
        <h1 tabIndex={-1} data-focus={problem === null ? 'heading' : undefined}>
          {v.linkHeading}
        </h1>
        {problem === null ? null : (
          <Notice kind="error" role="alert" focus>
            <p>{v.linkProblems[problem]}</p>
          </Notice>
        )}
        <Notice line>
          <b>
            <bdi className="name-wrap">{b.name}</bdi>
          </b>
          {b.phone.trim() === '' ? null : (
            <>
              {t.sep}
              <bdi dir="ltr" className="tel">
                {s.phone(b.phone)}
              </bdi>
            </>
          )}
          {t.sep}
          {s.when(b.startsAt)}
          {t.sep}
          {reasonName(ctx, t, b.reason)}
          {b.patientNumberHint === null ? null : (
            <>
              {t.sep}
              {t.patients.number} <PatientNo value={b.patientNumberHint} lang={lang} />
            </>
          )}
        </Notice>
      </div>
      <section className="stack" aria-labelledby="ci-found">
        <h2 id="ci-found">{v.likely}</h2>
        {vm.likely.length === 0 ? (
          <p>{v.likelyNone}</p>
        ) : (
          <ol className="rows">
            {vm.likely.map((p, i) => (
              <Candidate key={p.id} vm={vm} p={p} primary={i === 0} />
            ))}
          </ol>
        )}
      </section>
      <form
        className="stack narrow"
        role="search"
        method="post"
        action={portalPaths.staff.link(lang, b.id)}
        aria-labelledby="ci-s"
        noValidate
      >
        <h2 id="ci-s">{v.searchAgain}</h2>
        <Csrf value={vm.chrome.csrf} />
        <div className="field">
          <label className="label small" htmlFor="ci-q">
            {v.searchLabel}
          </label>
          <div className="find__row">
            <input
              className="input"
              id="ci-q"
              name="q"
              type="search"
              inputMode="search"
              autoComplete="off"
              maxLength={80}
              defaultValue={typeof q === 'string' ? q : b.name}
            />
            <button className="btn btn--line" type="submit">
              {v.find}
            </button>
          </div>
        </div>
      </form>
      {results === null ? null : (
        <section className="stack" aria-labelledby="ci-r">
          <h2 id="ci-r" role="status">
            {v.results}
          </h2>
          {results.length === 0 ? (
            <p>{v.resultsNone}</p>
          ) : (
            <ol className="rows">
              {results.map((p) => (
                <Candidate key={p.id} vm={vm} p={p} primary={false} />
              ))}
            </ol>
          )}
        </section>
      )}
      <section className="stack narrow" aria-labelledby="ci-n">
        <h2 id="ci-n">{v.noneOfThese}</h2>
        <p>{v.noneLead}</p>
        <div className="btn-row">
          <a
            className={none ? 'btn' : 'btn btn--line'}
            href={portalPaths.staff.newPatientAtDesk(lang, b.id)}
          >
            <Icon name="plus" />
            {v.create}
          </a>
        </div>
      </section>
    </StaffFrame>
  )
}
