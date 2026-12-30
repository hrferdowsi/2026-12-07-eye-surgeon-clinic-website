// (cr-8-T19) "Which patient's record does this booking belong to?" (S42, DS-68, R70; design-spec
// F14; mockups/staff.fa.html#checkin): the booking with its name, phone, time, reason and the
// patient number the patient typed; the likely records with what matched, each with "It is this
// patient: check in" (a POST that links and checks in) and "Open the record"; the look-up (POST, so
// the term never reaches an address); and "Create a new record", prefilled from the
// booking. (cr-11-T70, R105) Each record shows its email or that it has none; choosing one adds the
// booking's to an empty record, on the server. Focus goes to the heading. A problem (409) is said above it.
import { portalPaths, type StaffLinkVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { BackLink, PatientNo } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import { Born, Csrf, Notice, StaffFrame, Tel, reasonName, type StaffCtx } from './parts.js'
import { RecordEmail } from './record-fields.js'
import { useStaff } from './view.js'

function Candidate({
  vm,
  p,
  primary,
}: {
  vm: StaffLinkVM
  /** (cr-11-T129, DS-161) `kind` and `same` on the likely rows; a search result has neither. */
  p: StaffLinkVM['likely'][number]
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
          {p.kind === undefined ? null : (
            <span className={p.kind === 'likely' ? 'tag tag--likely' : 'tag tag--off'}>
              {p.kind === 'likely' ? v.match.likely : v.match.possibleRecord}
            </span>
          )}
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
          {p.same !== undefined ? (
            p.same.length === 0 ? null : (
              <span>
                <b>{v.match.same}</b> {p.same.map((k) => v.match.what[k]).join(s.t.sep)}
              </span>
            )
          ) : p.matched.length === 0 ? null : (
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

/** What the page's own search was sent with; null before one. */
const searchedFor = (vm: StaffLinkVM): string | null => {
  const q = (vm.form.values as Record<string, unknown>).q
  return typeof q === 'string' ? q : null
}

/** (cr-11-T89; cr-11-52, R70, R106 c, BA-125, BA-126, DS-145; openapi Q15, Q16) The look-up, filled
 *  from the booking. Without script it is this page's own search: its field is `q` here and not
 *  `patient_q`, so PickField cannot draw it, and what combo.js needs of the parts of combo.tsx
 *  stands here. A choice fills the field and checks nobody in: the button under the person chosen
 *  does. "Create a new record" in the list sends the typed name by POST (`start`). */
function LookUp({ vm }: { vm: StaffLinkVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const w = portalDict(lang).combo
  const { id, name } = vm.booking
  return (
    <form
      className="stack narrow"
      role="search"
      method="post"
      action={portalPaths.staff.link(lang, id)}
      aria-labelledby="ci-s"
      noValidate
    >
      <h2 id="ci-s">{v.searchAgain}</h2>
      <Csrf value={vm.chrome.csrf} />
      <div
        className="field combo"
        data-combo={portalPaths.staff.suggest(lang, 'patients')}
        data-place="check_in"
        data-chosen={w.chosen}
      >
        <div className="field" data-field="">
          <label className="label" htmlFor="ci-q">
            {w.pick.label}
          </label>
          <p className="hint" id="ci-q-h">
            {w.pick.hint}
          </p>
          <div className="combo__row">
            <div className="combo__box">
              <span className="combo__ic">
                <Icon name="search" />
              </span>
              <input
                className="input"
                id="ci-q"
                name="q"
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck="false"
                maxLength={80}
                defaultValue={searchedFor(vm) ?? name}
                aria-describedby="ci-q-h"
              />
              <span className="combo__spin" aria-hidden="true" hidden />
              <button className="combo__clear" type="button" aria-label={w.clear} hidden>
                <Icon name="close" />
              </button>
              <div className="combo__pop" hidden>
                <div
                  className="combo__list"
                  role="listbox"
                  id="ci-q-list"
                  aria-label={w.list.patients}
                  hidden
                />
              </div>
            </div>
            <button className="btn btn--line" type="submit" data-find="">
              {w.search}
            </button>
          </div>
          <button
            hidden
            type="submit"
            name="start"
            value="on"
            formAction={portalPaths.staff.newPatientAtDesk(lang, id)}
            data-do="create"
          />
          <p className="vh" role="status" data-live="" />
          <template data-wait="">
            <div>
              <p className="combo__msg">
                <span>{w.searching}</span>
              </p>
            </div>
          </template>
          <template data-failed="">
            <div>
              <p className="combo__msg combo__msg--error">
                <Icon name="stop" />
                <span>{w.failed}</span>
              </p>
            </div>
          </template>
        </div>
        {/* Only the script chooses here: without it each record found has its own button. */}
        <div role="group" aria-labelledby="ci-q-l" data-picked="" hidden>
          <span className="label" id="ci-q-l">
            {w.pick.label}
          </span>
          <div className="combo__chosen">
            <span className="combo__person" data-who="" />
            <input type="hidden" name="patient" disabled />
            <button className="btn btn--quiet btn--s" type="button" aria-label={w.changeName}>
              {w.change}
            </button>
          </div>
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={t.sending}>
              {vm.arrives === false ? v.thisOneLink : v.thisOne}
            </button>
          </div>
        </div>
      </div>
    </form>
  )
}

export function StaffLinkPage({ ctx, vm }: { ctx: StaffCtx; vm: StaffLinkVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const b = vm.booking
  const problem = vm.form.problem
  const results = vm.results
  const q = searchedFor(vm) ?? ''
  const none = vm.likely.length === 0 && (results === null || results.length === 0)
  return (
    <StaffFrame chrome={vm.chrome} tab="day">
      <div className="stack">
        <BackLink href={portalPaths.staff.day(lang, b.startsAt.slice(0, 10))}>
          {v.linkBack}
        </BackLink>
        <h1 tabIndex={-1} data-focus={problem === null && results === null ? 'heading' : undefined}>
          {v.linkHeading}
        </h1>
        {problem === null ? null : (
          <Notice kind="error" role="alert" focus>
            <p>{problem === 'search_limited' ? t.patients.limited : v.linkProblems[problem]}</p>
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
              {v.facts.typed}: <PatientNo value={b.patientNumberHint} lang={lang} />
            </>
          )}
        </Notice>
      </div>
      <section className="stack" aria-labelledby="ci-found">
        <h2 id="ci-found">
          {v.likely}
          {vm.likely.length === 0 ? null : (
            <>
              {' '}
              <span className="count">{s.n(vm.likely.length)}</span>
            </>
          )}
        </h2>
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
      <LookUp vm={vm} />
      {results === null ? null : (
        <section className="stack" aria-labelledby="ci-r">
          {/* (bug cr-11-sit2-accessibility-2-5, -2-3) A heading, which takes the focus after a search:
              a status that is on the page as it loads is not announced. */}
          <h2 id="ci-r" tabIndex={-1} data-focus={problem === null ? 'heading' : undefined}>
            {v.results}
          </h2>
          {results.length === 0 ? (
            <p>{q === '' ? v.likelyNone : portalDict(lang).combo.none.patients(q)}</p>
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
        <form
          className="btn-row"
          method="post"
          action={portalPaths.staff.newPatientAtDesk(lang, b.id)}
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="start" value="on" />
          <button className={none ? 'btn' : 'btn btn--line'} type="submit">
            <Icon name="plus" />
            {v.create}
          </button>
        </form>
      </section>
    </StaffFrame>
  )
}
