// (cr-8-T19) "Which patient's record does this booking belong to?" (S42, DS-68, R70; design-spec
// F14; mockups/staff.fa.html#checkin): the booking with its name, phone, time, reason and the
// patient number the patient typed; the likely records with what matched, each with "It is this
// patient: check in" (a POST that links and checks in) and "Open the record"; the look-up (POST, so
// the term never reaches an address); and "Create a new record", prefilled from the
// booking. (cr-11-T70, R105) Each record shows its email or that it has none; choosing one adds the
// booking's to an empty record, on the server. (cr-11-T146, R70a, BA-143) Of a visit that is linked
// already the same page changes the link: the record linked now stands first, without a button. Focus goes to the heading. A problem (409) is said above it.
import {
  nameFor,
  portalPaths,
  type PatientSuggestionVM,
  type StaffLinkVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Typed, PickField } from '../../components/combo.js'
import { Icon } from '../../components/icons.js'
import { BackLink, PatientNo } from '../../components/portal-chrome.js'
import { portalDict } from '../../i18n/portal.js'
import { rowName, Born, Csrf, Notice, StaffFrame, Tel, reasonName, type StaffCtx } from './parts.js'
import { RecordEmail } from './record-fields.js'
import { useStaff } from './view.js'

function Candidate({
  vm,
  list,
  p,
  primary,
}: {
  vm: StaffLinkVM
  /** Which list it stands in: a record may be in both, and an id is on the page once. */
  list: 'l' | 'r'
  /** (cr-11-T129, DS-161) `kind` and `same` on the likely rows; a search result has neither. */
  p: StaffLinkVM['likely'][number]
  primary: boolean
}): ReactElement {
  const s = useStaff()
  const { lang } = s
  const r = s.t.record
  const t = s.t.patients
  const v = s.t.visit
  // (cr-11-T146) The record linked now is named, and is not a choice.
  const now = p.id === vm.current?.id
  // (bug cr-11-sit3-accessibility-2-1) The buttons say the same on every row: each is described by
  // its record's name and number, and the one that links by the visit too.
  const id = `ci-${list}${String(p.id)}`
  const who = `${id} ${id}-n`
  // (bug cr-11-sit3-functional-2-02, R70a) The typed number alone agrees: the name and the phone are
  // another's. The record linked now was chosen by somebody, so it carries no such warning.
  const conflict = !now && p.same?.length === 1 && p.same[0] === 'number'
  return (
    <li className="row row--plain row--stack">
      <div className="row__main">
        <p className="row__name">
          <bdi className="name-wrap" id={id}>
            {nameFor(lang, p)}
          </bdi>
          {now ? (
            <span className="tag tag--held">
              <Icon name="check" />
              {v.wrong.now}
            </span>
          ) : null}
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
          {p.archived ? <span className="tag tag--off">{t.archived}</span> : null}
          {p.possibleDuplicate ? <span className="tag tag--new">{t.duplicate}</span> : null}
        </p>
        <p className="row__meta">
          <Typed person={p} lang={lang} />
          <span id={`${id}-n`}>
            {t.number} <PatientNo value={p.number} lang={lang} />
          </span>
          <Born p={p} />
          {p.tel === null ? null : <Tel phone={p.tel} />}
          <RecordEmail email={p.email} />
          {p.same !== undefined ? (
            p.same.length === 0 ? null : (
              <span>
                <b>{v.match.same}</b> {p.same.map((k) => v.match.what[k]).join(s.t.sep)}
                {conflict ? `. ${v.match.conflict}` : null}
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
        {now || p.archived ? null : (
          <form method="post" action={portalPaths.staff.link(lang, vm.booking.id)} className="act">
            <Csrf value={vm.chrome.csrf} />
            <input type="hidden" name="patient" value={String(p.id)} />
            <DoIt
              vm={vm}
              className={primary ? 'btn btn--s' : 'btn btn--line btn--s'}
              about={`${who} ci-when`}
            />
          </form>
        )}
        <a
          className="btn btn--quiet btn--s"
          href={portalPaths.staff.patient(lang, p.id)}
          aria-describedby={who}
        >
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
 *  from the booking. Without script it is this page's own search (its field is `q`). A choice fills
 *  the field and checks nobody in: the button under the person chosen does. "Create a new record" in
 *  the list sends the typed name by POST (`start`). (cr-11-T146) Of a linked visit nothing is
 *  created here, so its list may not offer it: it asks as `message`, the place that offers nothing. */
function LookUp({ vm }: { vm: StaffLinkVM }): ReactElement {
  const s = useStaff()
  const { lang, t } = s
  const v = t.visit
  const w = portalDict(lang).combo
  const { id, name } = vm.booking
  const relink = (vm.current ?? null) !== null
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
      <PickField<PatientSuggestionVM>
        id="ci-q"
        name="patient"
        lang={lang}
        kind="patients"
        place={relink ? 'message' : 'check_in'}
        label={w.pick.label}
        hint={w.pick.hint}
        pick={{ q: searchedFor(vm) ?? name, results: null, more: false, chosen: null }}
        own={{
          field: 'q',
          act: (
            <div className="btn-row">
              <DoIt vm={vm} className="btn" />
            </div>
          ),
        }}
      >
        {relink ? null : (
          <button
            hidden
            type="submit"
            name="start"
            value="on"
            formAction={portalPaths.staff.newPatientAtDesk(lang, id)}
            data-do="create"
          />
        )}
      </PickField>
    </form>
  )
}

/** What a choice is sent with, and its button: check in, link, or (cr-11-T146, Q23) link in place of
 *  the record linked now. `replace` is the button's own value, so a search never sends it. */
function DoIt({
  vm,
  className,
  about,
}: {
  vm: StaffLinkVM
  className: string
  /** The ids of the record and the visit it would link. */
  about?: string
}): ReactElement {
  const s = useStaff()
  const v = s.t.visit
  const current = vm.current ?? null
  if (current !== null)
    return (
      <button
        className={className}
        type="submit"
        name="replace"
        value={String(current.id)}
        formAction={`${portalPaths.staff.link(s.lang, vm.booking.id)}#done`}
        aria-describedby={about}
        data-sending={s.t.sending}
      >
        {v.match.link}
      </button>
    )
  return (
    <button className={className} type="submit" aria-describedby={about} data-sending={s.t.sending}>
      {vm.arrives === false ? v.thisOneLink : v.thisOne}
    </button>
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
  const current = vm.current ?? null
  const rows = current === null ? vm.likely : [current, ...vm.likely]
  // (cr-11-T146) The visit is over: its link no longer changes, so nothing is offered.
  const over = current !== null && (problem === 'seen' || problem === 'not_booked')
  // (bug cr-11-sit3-functional-2-01, Q23) An archived record is listed, and cannot be linked.
  const linkable = vm.likely.filter((p) => !p.archived)
  const none = linkable.length === 0 && (results === null || results.length === 0)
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
            <bdi className="name-wrap">{rowName(lang, b)}</bdi>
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
          <span id="ci-when">{s.when(b.startsAt)}</span>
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
      {over ? null : (
        <>
          <section className="stack" aria-labelledby="ci-found">
            <h2 id="ci-found">
              {v.likely}
              {rows.length === 0 ? null : (
                <>
                  {' '}
                  <span className="count">{s.n(rows.length)}</span>
                </>
              )}
            </h2>
            {rows.length === 0 ? (
              <p>{v.likelyNone}</p>
            ) : (
              <ol className="rows">
                {rows.map((p) => (
                  <Candidate key={p.id} vm={vm} list="l" p={p} primary={p === linkable[0]} />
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
                    <Candidate key={p.id} vm={vm} list="r" p={p} primary={false} />
                  ))}
                </ol>
              )}
            </section>
          )}
          {current === null ? (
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
          ) : null}
        </>
      )}
    </StaffFrame>
  )
}
