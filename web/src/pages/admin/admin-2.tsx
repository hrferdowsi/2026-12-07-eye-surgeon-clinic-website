// (cr-8-T40 part 2) The requests pages (S56, S57, S62; DS-78, DS-79; R81 to R83;
// staff.fa.html #change-reqs, #my-reqs; admin.fa.html #requests), the merge (R63, BA-55;
// admin.fa.html #merge), the admin's archive, restore and delete forms on the record's details
// (R64, BA-56; admin.fa.html #archive), the history (R88, BA-79; admin.fa.html #history) and the
// figures (R85, R97, DS-81; admin.fa.html #figures). Every control is a POST form or a link and
// works without script; filters go by POST, so nothing typed reaches the address. A refused form
// comes back with its summary, which takes focus; a 409 problem is said once above the form.
import {
  SWITCH_ROWS,
  nameFor,
  portalPaths,
  tehranDate,
  type CHANGEABLE_FIELDS,
  type CHANGEABLE_NAME_FIELDS,
  type AdminAuditVM,
  type AdminFiguresVM,
  type AdminMergeVM,
  type AdminRequestKind,
  type AdminRequestStatus,
  type AdminRequestVM,
  type AuthorVM,
  type EmailProblem,
  type FieldError,
  type FormValues,
  type Lang,
  type PatientRowVM,
  type PersonRef,
  type RecordDetailsVM,
  type StaffAdminRequestsVM,
  type StaffRecordVM,
  type StaffRef,
  type Weekday,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { MainSubmit, PickField } from '../../components/combo.js'
import { Icon } from '../../components/icons.js'
import { StopNotice } from '../../components/notice.js'
import { BackLink, PatientNo } from '../../components/portal-chrome.js'
import { adminDict } from '../../i18n/admin.js'
import { admin2Dict, type Admin2Dict } from '../../i18n/admin-2.js'
import { portalDict } from '../../i18n/portal.js'
import {
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  fid,
  invalid,
  message,
  val,
  type StaffForm,
} from '../staff/parts.js'
import { useStaff, type StaffView } from '../staff/view.js'
import { AdminNav, Date3, Kept } from './admin.js'
import { TypedFirst } from './names.js'

/** The server lists the newest 50 at most (contract, `/admin-requests/`). */
const REQUESTS_LIMIT = 50

/** (contract 1.27.13, bug cr-11-sit6-functional-2-01) The filter's kinds: `erase`, to delete a patient's
 *  information, is a kind of its own there, and `delete` is the plain delete of a record. */
const KINDS = ['general', 'archive', 'delete', 'erase', 'merge', 'detail_change'] as const
const STATUSES = ['open', 'done', 'declined'] as const

const sees = (s: StaffView, a: AuthorVM): string => {
  const roles = portalDict(s.lang).roles
  const who = (x: AuthorVM['login']) =>
    'role' in x ? `${x.name} (${roles[x.role]})` : `${x.name} (${roles.patient})`
  return a.actingAdmin === null
    ? who(a.login)
    : adminDict(s.lang).from(a.actingAdmin.name, a.login.name)
}

const grouped = (s: StaffView, n: number) =>
  new Intl.NumberFormat(s.lang === 'fa' ? 'fa-IR' : 'en-GB', { useGrouping: true }).format(n)

/** A form's state as the staff form parts read it. */
const formOf = (
  prefix: string,
  values: FormValues,
  errors: readonly FieldError[],
  messages: StaffForm['messages'],
): StaffForm => ({ prefix, values, errors, messages })

// ---------- Raising a request to the admin (cr-8-T43; S48, S57; R81) ----------

type RaiseKind = 'general' | 'archive' | 'delete' | 'merge'

/** (cr-8-T43; staff.fa.html#ask-admin, #my-reqs; R81, BA-74) One request to the admin behind
 *  its disclosure: "delete" (archive or delete this record), "merge" (with the other number) or
 *  a general request, each with a reason. It posts to /staff/admin-requests/; a 422 is the
 *  requests page with this form open, its summary and what was typed (contract 1.18.0). */
export function RaiseForm({
  prefix,
  label,
  kinds,
  erase = false,
  about = null,
  patient,
  csrf,
  values = {},
  errors = [],
  subject = null,
}: {
  prefix: string
  label: string
  /** (cr-11-sit4-functional-01, R103) The patient asked for their information to be deleted: a
   *  request of its own, sent as kind `delete` with `erase`. Not a tick beside "archive or
   *  delete": the server reads the mark with `delete` only, so a tick made while "archive" is
   *  still chosen would be lost without a word. */
  erase?: boolean
  /** What this request is for, above its fields. */
  about?: string | null
  /** `['archive', 'delete']` is one form with the choice; any other is one kind, sent hidden. */
  kinds: readonly RaiseKind[]
  /** The record's id, for every kind but general. */
  patient: string | null
  csrf: string
  values?: FormValues
  errors?: readonly FieldError[]
  /** (cr-9-T4, bug cr-8-audience-1-p2-2; 1.20.0 `subject`) The record a refused form is about,
   *  named on the form (name and patient number) so an interrupted clerk can check it. */
  subject?: PersonRef | null
}): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const r = w.raise
  const f = formOf(prefix, values, errors, r.errors)
  const refused = errors.length > 0
  const sentKind = typeof values.kind === 'string' ? values.kind : ''
  const chosen = kinds.includes(sentKind as RaiseKind) ? sentKind : kinds[0]
  const kindErr = errors.some((e) => e.field === 'kind')
  const reasonErr = invalid(f, 'reason')
  const otherErr = invalid(f, 'other_patient')
  return (
    <details className="more raise" open={refused ? true : undefined}>
      <summary className="btn btn--line btn--s">{label}</summary>
      <form
        className="form"
        method="post"
        action={`${portalPaths.staff.adminRequests(s.lang)}#done`}
        noValidate
        aria-label={label}
      >
        <Csrf value={csrf} />
        {patient === null ? null : <input type="hidden" name="patient" value={patient} />}
        {erase ? <input type="hidden" name="erase" value="on" /> : null}
        <Summary f={f} />
        {about === null ? null : <p>{about}</p>}
        {subject === null || patient === null ? null : (
          <p className="raise__subject">
            {r.about}{' '}
            <b>
              <bdi>{nameFor(s.lang, subject)}</bdi>
            </b>
            {w.sep}
            {s.t.rec.number} <PatientNo value={subject.number} lang={s.lang} />
          </p>
        )}
        {kinds.length > 1 ? (
          <fieldset
            className="field"
            id={fid(f, 'kind')}
            tabIndex={kindErr ? -1 : undefined}
            aria-describedby={kindErr ? `${fid(f, 'kind')}-e` : undefined}
          >
            <legend className="label">{r.which}</legend>
            <div className="choices">
              {kinds.map((k) => (
                <label className="choice" key={k}>
                  {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    defaultChecked={chosen === k}
                    aria-invalid={kindErr ? true : undefined}
                  />
                  {w.requests.kinds[k]}
                </label>
              ))}
            </div>
            <FieldErr f={f} field="kind" />
          </fieldset>
        ) : (
          <input type="hidden" name="kind" value={chosen} />
        )}
        {chosen === 'merge' ? (
          <div className="field">
            <label className="label" htmlFor={fid(f, 'other_patient')}>
              {r.other}
            </label>
            <input
              className="input input--tel input--short"
              id={fid(f, 'other_patient')}
              name="other_patient"
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
              required
              defaultValue={val(f, 'other_patient')}
              aria-invalid={otherErr['aria-invalid']}
              aria-describedby={[`${fid(f, 'other_patient')}-h`, otherErr['aria-describedby']]
                .filter(Boolean)
                .join(' ')}
            />
            <p className="hint" id={`${fid(f, 'other_patient')}-h`}>
              {r.otherHint}
            </p>
            <FieldErr f={f} field="other_patient" />
          </div>
        ) : null}
        <div className="field">
          <label className="label" htmlFor={fid(f, 'reason')}>
            {r.reason}
          </label>
          <p className="sees" id={`${prefix}-sees`}>
            <Icon name="user" />
            {r.sees}
          </p>
          <textarea
            className="input"
            id={fid(f, 'reason')}
            name="reason"
            maxLength={1000}
            required
            defaultValue={val(f, 'reason')}
            aria-invalid={reasonErr['aria-invalid']}
            aria-describedby={[`${prefix}-sees`, reasonErr['aria-describedby']]
              .filter(Boolean)
              .join(' ')}
          />
          <FieldErr f={f} field="reason" />
        </div>
        {errors.some((e) => e.field === 'patient') ? <FieldErr f={f} field="patient" /> : null}
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={s.t.sending}>
            {r.send}
          </button>
        </div>
      </form>
    </details>
  )
}

/** (cr-8-T43, S48) An assistant's requests on the record's details: delete (or archive) this
 *  record, (R103) delete the patient's information because they asked, or merge it with another
 *  number. */
export function RecordRaiseForms({ vm }: { vm: StaffRecordVM }): ReactElement | null {
  const s = useStaff()
  if (s.portal?.me.role !== 'assistant') return null
  const r = admin2Dict(s.lang).raise
  const pid = String(vm.patient.id)
  return (
    <div className="btn-row raise-row">
      <RaiseForm
        prefix="rq-del"
        label={r.askDelete}
        kinds={['archive', 'delete']}
        about={r.deleteAbout}
        patient={pid}
        csrf={vm.chrome.csrf}
      />
      <RaiseForm
        prefix="rq-ers"
        label={r.askErase}
        kinds={['delete']}
        erase
        about={r.eraseAbout}
        patient={pid}
        csrf={vm.chrome.csrf}
      />
      <RaiseForm
        prefix="rq-mrg"
        label={r.askMerge}
        kinds={['merge']}
        patient={pid}
        csrf={vm.chrome.csrf}
      />
    </div>
  )
}

/** The refused raise on the requests page (1.18.0): its kind's form, open, with what was sent. */
function OwnRaise({ vm }: { vm: StaffAdminRequestsVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const v = vm.form.values
  const errors = vm.form.errors.filter((e) =>
    ['kind', 'reason', 'other_patient', 'patient'].includes(e.field),
  )
  const kind = typeof v.kind === 'string' ? v.kind : 'general'
  const patient = typeof v.patient === 'string' && v.patient !== '' ? v.patient : null
  const sent = errors.length > 0
  const erase = sent && patient !== null && kind === 'delete' && v.erase === 'on'
  const kinds: readonly RaiseKind[] =
    !sent || patient === null || kind === 'general'
      ? ['general']
      : kind === 'merge'
        ? ['merge']
        : erase
          ? ['delete']
          : ['archive', 'delete']
  const label = erase
    ? w.raise.askErase
    : kinds[0] === 'general'
      ? w.raise.newRequest
      : kinds[0] === 'merge'
        ? w.raise.askMerge
        : w.raise.askDelete
  return (
    <RaiseForm
      prefix="rq-new"
      label={label}
      kinds={kinds}
      erase={erase}
      about={erase ? w.raise.eraseAbout : null}
      patient={kinds[0] === 'general' ? null : patient}
      csrf={vm.chrome.csrf}
      values={sent ? v : {}}
      errors={errors}
      subject={vm.subject ?? null}
    />
  )
}

// ---------- Requests to the admin (DS-79) ----------

/** One request: kind, status in words, who asked, the reason, the reply and the history. */
function RequestHead({ r, w }: { r: AdminRequestVM; w: Admin2Dict }): ReactElement {
  const s = useStaff()
  return (
    <>
      <p className="entry__head">
        <span
          className={
            r.status === 'open'
              ? 'tag tag--new'
              : r.status === 'done'
                ? 'tag tag--on'
                : 'tag tag--off'
          }
        >
          {adminDict(s.lang).requestStatus[r.status]}
        </span>
        <b>{kindOf(w, r)}</b>
        <span>{s.when(r.at)}</span>
      </p>
      <p className="small">
        <bdi>{sees(s, r.raisedBy)}</bdi>
      </p>
      {r.patient === null ? null : (
        <p className="small">
          {w.requests.patient}{' '}
          <a href={portalPaths.staff.section(s.lang, r.patient.id, 'details')}>
            <bdi>{nameFor(s.lang, r.patient)}</bdi>
            {s.lang === 'fa' ? '، ' : ', '}
            <PatientNo value={r.patient.number} lang={s.lang} />
          </a>
        </p>
      )}
      {r.otherPatient === null ? null : (
        <p className="small">
          {w.requests.other}{' '}
          <a href={portalPaths.staff.section(s.lang, r.otherPatient.id, 'details')}>
            <bdi>{nameFor(s.lang, r.otherPatient)}</bdi>
            {s.lang === 'fa' ? '، ' : ', '}
            <PatientNo value={r.otherPatient.number} lang={s.lang} />
          </a>
        </p>
      )}
      {r.reason === '' ? null : (
        <p>
          {w.requests.reason} <bdi dir="auto">{r.reason}</bdi>
        </p>
      )}
      {r.reply === '' ? null : (
        <p className="small">
          {w.requests.replyShown(
            s.shortDay(r.history.find((h) => h.event !== 'raised')?.at ?? r.at),
          )}{' '}
          <bdi dir="auto">{r.reply}</bdi>
        </p>
      )}
    </>
  )
}

/** (R103) A request to delete the patient's information, whoever asked: only that page answers it. */
const isErase = (r: AdminRequestVM) => r.kind === 'delete' && r.erase === true
const kindOf = (w: Admin2Dict, r: AdminRequestVM) =>
  isErase(r) ? w.requests.erase : w.requests.kinds[r.kind]

/** The admin's decision on an open request: reply (needed to decline), done, not done. */
function Decide({
  r,
  vm,
  w,
}: {
  r: AdminRequestVM
  vm: StaffAdminRequestsVM
  w: Admin2Dict
}): ReactElement {
  const s = useStaff()
  const sent = vm.form.values as Readonly<Record<string, unknown>>
  const mine = vm.form.errors.length > 0 && sent.request === String(r.id)
  const f = formOf(
    `rq-${String(r.id)}`,
    mine ? vm.form.values : {},
    mine ? vm.form.errors : [],
    w.requests.errors,
  )
  const reply = invalid(f, 'reply')
  return (
    // (bug cr-11-sit5-accessibility-1) #done: the 303 keeps it, so the list opens at the answer.
    <form
      className="form"
      method="post"
      action={`${portalPaths.staff.decide(s.lang, r.id)}#done`}
      noValidate
    >
      <Csrf value={vm.chrome.csrf} />
      <input type="hidden" name="request" value={String(r.id)} />
      <Summary f={f} />
      <div className="field">
        <label className="label" htmlFor={fid(f, 'reply')}>
          {w.requests.reply}
        </label>
        <textarea
          className="input"
          id={fid(f, 'reply')}
          name="reply"
          maxLength={1000}
          defaultValue={val(f, 'reply')}
          aria-invalid={reply['aria-invalid']}
          aria-describedby={[`${fid(f, 'reply')}-h`, reply['aria-describedby']]
            .filter(Boolean)
            .join(' ')}
        />
        <p className="hint" id={`${fid(f, 'reply')}-h`}>
          {w.requests.replyHint}
        </p>
        <FieldErr f={f} field="reply" />
      </div>
      <div className="btn-row">
        {r.kind === 'merge' ? (
          <a className="btn btn--s" href={portalPaths.admin.merge(s.lang)}>
            {w.requests.toMerge}
          </a>
        ) : null}
        {isErase(r) && r.patient !== null ? (
          <a className="btn btn--s" href={portalPaths.admin.erase(s.lang, r.patient.id)}>
            {w.requests.toErase}
          </a>
        ) : null}
        {(r.kind === 'archive' || (r.kind === 'delete' && !isErase(r))) && r.patient !== null ? (
          <a
            className="btn btn--s"
            href={`${portalPaths.staff.section(s.lang, r.patient.id, 'details')}#ad-h`}
          >
            {w.requests.toRecord}
          </a>
        ) : null}
        {/* (1.27.8) the deletion itself marks its request done: no such button, and 422 without it */}
        {isErase(r) ? null : (
          <button
            className="btn btn--line btn--s"
            type="submit"
            name="decision"
            value="done"
            data-sending={s.t.sending}
          >
            {w.requests.done}
          </button>
        )}
        <button
          className="btn btn--line btn--s"
          type="submit"
          name="decision"
          value="declined"
          data-sending={s.t.sending}
        >
          {w.requests.declined}
        </button>
      </div>
    </form>
  )
}

/** What a filter's answer gives the focus to, with the script and without it. */
const resultFocus = { tabIndex: -1, 'data-focus': 'heading', autoFocus: true } as const

/** S62, DS-79: the admin's list of every request with filters, or the session's own requests. */
export function StaffAdminRequestsPage({ vm }: { vm: StaffAdminRequestsVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const admin = s.portal?.me.role === 'admin'
  const problem = vm.form.problem
  // Who raised a request: patients as one choice, and each staff member on the list.
  const raisers = new Map<string, string>()
  for (const r of vm.items)
    if ('role' in r.raisedBy.login) raisers.set(String(r.raisedBy.login.id), r.raisedBy.login.name)
  const filtered = vm.filter.kind !== '' || vm.filter.status !== '' || vm.filter.raisedBy !== ''
  // (bug cr-11-sit8-accessibility-2; "Keyboard order", 2.4.3) The page "Show" answers with: the focus
  // goes to the line that says how many match, or that nothing does. "All" chosen three times
  // is no filter, so the page is known by its address too.
  const answer =
    admin &&
    problem === null &&
    vm.form.errors.length === 0 &&
    (filtered || vm.chrome.otherLangPath.endsWith('/admin-requests/filter/'))
  const empty = vm.items.length === 0
  const found = vm.items.length
  const list = (
    <ol className="entries">
      {vm.items.map((r) => (
        <li className="entry" key={r.id}>
          <section className="stack-s" aria-labelledby={`rq-${String(r.id)}-h`}>
            {/* (cr-11-sit4-accessibility-2) whose request, and when it came: two of one kind
                    and one patient are told apart too */}
            <h2 className="vh" id={`rq-${String(r.id)}-h`}>
              {kindOf(w, r)}
              {w.sep}
              {adminDict(s.lang).requestStatus[r.status]}
              {w.sep}
              <bdi>{r.patient === null ? r.raisedBy.login.name : nameFor(s.lang, r.patient)}</bdi>
              {w.sep}
              {s.when(r.at)}
            </h2>
            <RequestHead r={r} w={w} />
            {r.history.length <= 1 ? null : (
              <details className="more">
                <summary className="btn btn--quiet btn--s">{w.requests.history}</summary>
                <ul className="small">
                  {r.history.map((h, i) => (
                    <li key={`${h.at}-${String(i)}`}>
                      {s.when(h.at)} · {w.requests.events[h.event](sees(s, h.by))}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {admin && r.status === 'open' && r.can.decide && r.kind !== 'detail_change' ? (
              <Decide r={r} vm={vm} w={w} />
            ) : null}
          </section>
        </li>
      ))}
    </ol>
  )
  const body = (
    <>
      {problem === null ? null : (
        <Notice kind="error" role="alert" focus>
          <p>{w.requests.problems[problem]}</p>
        </Notice>
      )}
      {admin ? (
        <form
          className="filters"
          method="post"
          action={portalPaths.staff.adminRequestsFilter(s.lang)}
          noValidate
          aria-label={w.requests.filterLabel}
        >
          <Csrf value={vm.chrome.csrf} />
          <div className="field">
            <label className="label small" htmlFor="rf-kind">
              {w.requests.kind}
            </label>
            <select className="input" id="rf-kind" name="kind" defaultValue={vm.filter.kind}>
              <option value="">{w.requests.all}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k === 'erase' ? w.requests.erase : w.requests.kinds[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label small" htmlFor="rf-status">
              {w.requests.status}
            </label>
            <select className="input" id="rf-status" name="status" defaultValue={vm.filter.status}>
              <option value="">{w.requests.all}</option>
              {STATUSES.map((k) => (
                <option key={k} value={k}>
                  {adminDict(s.lang).requestStatus[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label small" htmlFor="rf-by">
              {w.requests.raisedBy}
            </label>
            <select className="input" id="rf-by" name="raised_by" defaultValue={vm.filter.raisedBy}>
              <option value="">{w.requests.all}</option>
              <option value="patient">{w.requests.patients}</option>
              {[...raisers].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <button className="btn btn--line" type="submit">
            {w.requests.show}
          </button>
        </form>
      ) : null}
      {empty ? (
        <p className="soft" {...(answer ? { ...resultFocus, role: 'status' } : {})}>
          {filtered ? w.requests.noMatch : w.requests.none}
        </p>
      ) : answer ? (
        <section className="stack">
          {/* (cr-11-T177) how many "Show" found; a full list may not be all of them */}
          <p className="small" role="status" {...resultFocus}>
            {w.requests.shown(s.n(found), found, found >= REQUESTS_LIMIT)}
          </p>
          {list}
        </section>
      ) : (
        list
      )}
      {admin ? (
        <>
          <p className="small soft narrow">{w.requests.note}</p>
          <p>
            <a href={portalPaths.admin.sealed(s.lang)}>{w.requests.sealed}</a>
          </p>
        </>
      ) : null}
    </>
  )
  return admin ? (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <AdminNav at="requests" />
      <h1>{w.requests.titleAll}</h1>
      {body}
    </StaffFrame>
  ) : (
    <StaffFrame chrome={vm.chrome} tab="adminRequests">
      <h1>{w.requests.titleOwn}</h1>
      {/* (cr-8-T43, staff.fa.html#my-reqs) "New request"; a doctor raises only this kind. */}
      <OwnRaise vm={vm} />
      {body}
    </StaffFrame>
  )
}

// ---------- Patients' changes of details (DS-78) ----------

/** A detail's name in the page's language. */
function fieldName(s: StaffView, w: Admin2Dict, field: string): string {
  const r = s.t.record
  const names: Partial<Record<string, string>> = {
    first: r.first,
    last: r.last,
    father: r.father,
    nid: r.nid,
    passport: r.passport,
    nationality: r.nationality,
    birth: r.birth,
    sex: r.sex,
    landline: r.landline,
    province: r.province,
    city: r.city,
    address: r.address,
    postal: r.postal,
    em_name: r.emName,
    em_rel: r.emRel,
    em_tel: r.emTel,
    insurer: r.insurer,
    insurance_no: r.insuranceNo,
    supp: r.supp,
    supp_no: r.suppNo,
    lang: r.lang,
    ref_name: r.refName,
    ...w.change.fields,
  }
  return names[field] ?? field
}

/** (cr-8-T45, bug cr-8-sit11-mobile-2) Details that are always Latin or digits: left to right.
 *  The rest (names, address, a date in words) take their own direction. */
const PHONE_FIELDS: ReadonlySet<string> = new Set(['tel', 'landline', 'em_tel'])
const LTR_FIELDS: ReadonlySet<string> = new Set([
  ...PHONE_FIELDS,
  'email',
  'nid',
  'passport',
  'postal',
  'insurance_no',
  'supp_no',
])

/** A detail's value as a person reads it: a listed key in words, a date in the page's calendar. */
function fieldValue(s: StaffView, w: Admin2Dict, field: string, value: string): ReactNode {
  if (value === '') return <span className="soft">{w.change.notSet}</span>
  if (PHONE_FIELDS.has(field)) {
    return (
      <bdi dir="ltr" className="phone">
        {s.phone(value)}
      </bdi>
    )
  }
  if (LTR_FIELDS.has(field)) {
    return (
      <bdi dir="ltr">{field === 'email' || field === 'passport' ? value : s.digits(value)}</bdi>
    )
  }
  const list = (items: readonly { key: string; fa: string; en: string }[]) =>
    items.find((i) => i.key === value)?.[s.lang] ?? value
  const p = s.config.portal
  const text =
    field === 'province'
      ? list(p.provinces)
      : field === 'insurer'
        ? list(p.insurers.basic)
        : field === 'supp'
          ? list(p.insurers.supplementary)
          : field === 'sex'
            ? value === 'female'
              ? s.t.record.female
              : value === 'male'
                ? s.t.record.male
                : value
            : field === 'lang' && value in s.t.record.langs
              ? s.t.record.langs[value as keyof typeof s.t.record.langs]
              : field === 'birth' && /^\d{4}-\d{2}-\d{2}$/.test(value)
                ? s.date(value)
                : value
  return <bdi dir="auto">{s.digits(text)}</bdi>
}

/** S57, DS-78: each open change of details, now and requested side by side, approve or decline. */
export function StaffChangeRequestsPage({ vm }: { vm: StaffAdminRequestsVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const problem = vm.form.problem
  const sent = vm.form.values as Readonly<Record<string, unknown>>
  return (
    <StaffFrame chrome={vm.chrome} tab="change">
      <h1>{w.change.title}</h1>
      {problem === null ? null : (
        <Notice kind="error" role="alert" focus>
          <p>{w.requests.problems[problem]}</p>
        </Notice>
      )}
      {vm.items.length === 0 ? (
        <p className="soft">{w.change.none}</p>
      ) : (
        vm.items.map((r) => {
          const id = String(r.id)
          const mine = vm.form.errors.length > 0 && sent.request === id
          const f = formOf(
            `cr-${id}`,
            mine ? vm.form.values : {},
            mine ? vm.form.errors : [],
            w.requests.errors,
          )
          const reply = invalid(f, 'reply')
          const name = r.patient === null ? '' : nameFor(s.lang, r.patient)
          return (
            <section className="stack" key={r.id} aria-labelledby={`cr-${id}-h`}>
              <h2 id={`cr-${id}-h`}>
                {r.patient === null ? (
                  <bdi>{name}</bdi>
                ) : (
                  <a href={portalPaths.staff.section(s.lang, r.patient.id, 'details')}>
                    <bdi>{name}</bdi>
                  </a>
                )}{' '}
                <span className="small">
                  {w.change
                    .caption('', s.digits(r.patient?.number ?? ''), s.dayWithYear(tehranDate(r.at)))
                    .replace(/^[،,] /, '')}
                </span>
              </h2>
              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
              <div className="tblwrap" role="region" aria-labelledby={`cr-${id}-c`} tabIndex={0}>
                <table className="tbl">
                  <caption id={`cr-${id}-c`} className="vh">
                    {w.change.caption(
                      name,
                      s.digits(r.patient?.number ?? ''),
                      s.dayWithYear(tehranDate(r.at)),
                    )}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{w.change.detail}</th>
                      <th scope="col">{w.change.now}</th>
                      <th scope="col">{w.change.asked}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map((row) => (
                      <tr key={row.field}>
                        <th scope="row">{fieldName(s, w, row.field)}</th>
                        <td>{fieldValue(s, w, row.field, row.old)}</td>
                        <td>{fieldValue(s, w, row.field, row.new)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <form
                className="form"
                method="post"
                action={`${portalPaths.staff.decide(s.lang, r.id)}#done`}
                noValidate
              >
                <Csrf value={vm.chrome.csrf} />
                <input type="hidden" name="request" value={id} />
                <Summary f={f} />
                <div className="field">
                  <label className="label" htmlFor={fid(f, 'reply')}>
                    {w.change.why}
                  </label>
                  <textarea
                    className="input"
                    id={fid(f, 'reply')}
                    name="reply"
                    maxLength={1000}
                    defaultValue={val(f, 'reply')}
                    {...reply}
                  />
                  <FieldErr f={f} field="reply" />
                </div>
                <div className="btn-row">
                  <button
                    className="btn"
                    type="submit"
                    name="decision"
                    value="done"
                    data-sending={s.t.sending}
                  >
                    {w.change.approve}
                  </button>
                  <button
                    className="btn btn--line"
                    type="submit"
                    name="decision"
                    value="declined"
                    data-sending={s.t.sending}
                  >
                    {w.change.decline}
                  </button>
                </div>
              </form>
            </section>
          )
        })
      )}
    </StaffFrame>
  )
}

// ---------- Merge (R63, BA-55) ----------

/** (cr-8-T45, bug cr-8-sit11-functional-1) Every field `differing` can hold (the server's
 *  CHANGEABLE_FIELDS) must have its key here, or its value reads "Not recorded" on both sides:
 *  the type makes a missing one a type error. */
const DETAIL_OF: Record<
  | (typeof CHANGEABLE_FIELDS)[number]
  | (typeof CHANGEABLE_NAME_FIELDS)[number]
  | 'lang'
  | 'ref_name',
  keyof RecordDetailsVM
> = {
  first: 'first',
  last: 'last',
  first_en: 'firstEn',
  last_en: 'lastEn',
  father: 'father',
  nid: 'nid',
  passport: 'passport',
  nationality: 'nationality',
  birth: 'birth',
  sex: 'sex',
  tel: 'tel',
  landline: 'landline',
  email: 'email',
  province: 'province',
  city: 'city',
  address: 'address',
  postal: 'postal',
  em_name: 'emName',
  em_first: 'emFirst',
  em_last: 'emLast',
  em_rel: 'emRel',
  em_tel: 'emTel',
  insurer: 'insurer',
  insurance_no: 'insuranceNo',
  supp: 'supp',
  supp_no: 'suppNo',
  lang: 'lang',
  ref_name: 'refName',
}
const detailText = (d: RecordDetailsVM, field: string): string => {
  const k = (DETAIL_OF as Partial<Record<string, keyof RecordDetailsVM>>)[field]
  // The one row of the emergency contact: a contact written in two names has no whole one.
  if (field === 'em_name' && d.emName === '') return `${d.emFirst ?? ''} ${d.emLast ?? ''}`.trim()
  const v = k === undefined ? '' : d[k]
  return typeof v === 'string' ? v : ''
}

/** (cr-11-T176, DS-202, BA-167) The two people by name, on an English page only: the table names them
 *  just where they differ. */
function Sides({
  keep,
  other,
  m,
}: {
  keep: PatientRowVM
  other: PatientRowVM
  m: Admin2Dict['merge']
}): ReactElement | null {
  const s = useStaff()
  if (s.lang !== 'en') return null
  const one = (p: PatientRowVM, number: string) => (
    <li>
      <div>
        <b>
          <bdi>{nameFor(s.lang, p)}</bdi>
        </b>
        <small>
          <TypedFirst person={p} />
          {number}
        </small>
      </div>
    </li>
  )
  return (
    <ul className="found">
      {one(keep, m.keeps(s.digits(keep.number)))}
      {one(other, s.digits(other.number))}
    </ul>
  )
}

/** R63, BA-55: choose two records, then compare them with the counts that move, "cannot be
 *  undone", a tick box and the confirmation. */
export function AdminMergePage({ vm }: { vm: AdminMergeVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const m = w.merge
  const { combo } = portalDict(s.lang)
  const choose = { choose: combo.choose, required: combo.choose }
  const f = formOf('mg', vm.form.values, vm.form.errors, {
    ...m.errors,
    keep: { ...m.errors.keep, ...choose },
    other: { ...m.errors.other, ...choose },
  })
  /** The two fields refuse in the same words, so the summary says which field each is about. */
  const inField = (k: 'keep' | 'other') =>
    Object.fromEntries(
      Object.entries({ ...m.errors[k], ...choose }).map(([code, words]) => [
        code,
        `${m[k]}: ${words}`,
      ]),
    )
  const named: StaffForm = {
    ...f,
    messages: { ...f.messages, keep: inField('keep'), other: inField('other') },
  }
  const keep = vm.keep
  const other = vm.other
  const compare = vm.step === 'compare' && keep !== null && other !== null
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.staff.adminRequests(s.lang)}>{m.back}</BackLink>
        {/* (bug cr-11-sit5-accessibility-2-2) The two records are a new screen: it opens at its
            heading, unless a refusal has something to say first. */}
        <h1
          tabIndex={compare ? -1 : undefined}
          data-focus={
            compare && vm.form.problem === null && f.errors.length === 0 ? 'heading' : undefined
          }
        >
          {m.title}
        </h1>
        {compare ? null : <p className="narrow">{m.lead}</p>}
      </div>
      {vm.form.problem === null ? null : vm.form.problem === 'search_limited' ? (
        <Notice kind="warning" role="status" focus>
          <p>{s.t.patients.limited}</p>
        </Notice>
      ) : (
        <Notice kind="error" role="alert" focus>
          <p>{m.problems[vm.form.problem]}</p>
        </Notice>
      )}
      {!compare ? (
        // (cr-11-T92, DS-145, #merge-pick) Two look-ups: a record chosen in one is not offered in the
        // other (Q16; the server leaves it out, and combo.js sends it as `except`). Without script each
        // Search and Change is this form's own submit, and brings the page back.
        <form
          className="form"
          method="post"
          action={portalPaths.admin.mergeCompare(s.lang)}
          noValidate
        >
          <MainSubmit />
          <Csrf value={vm.chrome.csrf} />
          <Summary f={named} />
          {(['keep', 'other'] as const).map((k) => {
            const error = f.errors.find((e) => e.field === k)
            return (
              <PickField
                key={k}
                id={fid(f, k)}
                name={k}
                lang={s.lang}
                kind="patients"
                place="merge"
                label={m[k]}
                hint={combo.pick.hint}
                pick={vm.pick?.[k] ?? { q: val(f, k), chosen: null, results: null, more: false }}
                error={error === undefined ? null : message(f, error, s.t)}
              />
            )
          })}
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={s.t.sending}>
              {m.compare}
            </button>
            <a className="btn btn--line" href={portalPaths.staff.adminRequests(s.lang)}>
              {m.cancel}
            </a>
          </div>
        </form>
      ) : (
        <form
          className="form"
          method="post"
          action={`${portalPaths.admin.mergeConfirm(s.lang)}#done`}
          noValidate
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="keep" value={String(keep.id)} />
          <input type="hidden" name="other" value={String(other.id)} />
          {typeof (vm.form.values as Readonly<Record<string, unknown>>).request === 'string' ? (
            <input
              type="hidden"
              name="request"
              value={String((vm.form.values as Readonly<Record<string, unknown>>).request)}
            />
          ) : null}
          <Summary f={f} />
          <Sides keep={keep} other={other} m={m} />
          {vm.differing.length === 0 ? (
            <p>{m.noDiff}</p>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            <div className="tblwrap" role="region" aria-labelledby="mg-c" tabIndex={0}>
              <table className="tbl">
                <caption id="mg-c">{m.caption}</caption>
                <thead>
                  <tr>
                    <th scope="col">{m.detail}</th>
                    <th scope="col">{m.keeps(s.digits(keep.number))}</th>
                    <th scope="col">{s.digits(other.number)}</th>
                  </tr>
                </thead>
                <tbody>
                  {vm.differing.map((field) => {
                    const name = `pick_${field}`
                    const picked = (vm.form.values as Readonly<Record<string, unknown>>)[name]
                    return (
                      <tr key={field}>
                        <th scope="row" id={`mg-${field}`}>
                          {fieldName(s, w, field)}
                        </th>
                        {(['keep', 'other'] as const).map((side) => (
                          <td key={side}>
                            <label className="choice choice--plain">
                              <input
                                type="radio"
                                name={name}
                                value={side}
                                defaultChecked={
                                  picked === side || (picked === undefined && side === 'keep')
                                }
                                aria-describedby={`mg-${field}`}
                              />
                              {fieldValue(
                                s,
                                w,
                                field,
                                detailText(side === 'keep' ? keep.details : other.details, field),
                              )}
                            </label>
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <StopNotice lang={s.lang} kind="last">
            <p>{m.what(s.digits(keep.number), s.digits(other.number))}</p>
            <p>
              {m.moves(
                s.n(vm.moves.visits),
                s.n(vm.moves.notes),
                s.n(vm.moves.messages),
                s.n(vm.moves.payments),
                s.n(vm.moves.links),
                s.digits(other.number),
                s.digits(keep.number),
              )}
            </p>
            <p>
              <b>{m.undo}</b>
            </p>
          </StopNotice>
          <div className="field" id="mg-sure" tabIndex={-1}>
            <label className="choice narrow">
              <input
                type="checkbox"
                name="sure"
                value="yes"
                required
                aria-invalid={
                  f.errors.some((e) => e.field === ('sure' as never)) ? true : undefined
                }
                aria-describedby={
                  f.errors.some((e) => e.field === ('sure' as never)) ? 'mg-sure-e' : undefined
                }
              />
              <span>{m.sure}</span>
            </label>
            <FieldErr f={f} field={'sure'} />
          </div>
          <div className="btn-row">
            <button className="btn btn--danger" type="submit" data-sending={s.t.sending}>
              {m.confirm}
            </button>
            <a className="btn btn--line" href={portalPaths.staff.adminRequests(s.lang)}>
              {m.cancel}
            </a>
          </div>
        </form>
      )}
    </StaffFrame>
  )
}

// ---------- The admin's forms on the record's details (R64, BA-56) ----------

/** Archive (or restore) and delete, with a reason and "I am sure"; the 409 `already` and
 *  `not_empty` said above them. Only for the admin (`vm.admin`). */
export function RecordAdminForms({
  vm,
  form,
}: {
  vm: StaffRecordVM
  form: {
    values: FormValues
    errors: readonly FieldError[]
    problem: 'already' | 'not_empty' | EmailProblem | null
  }
}): ReactElement | null {
  const s = useStaff()
  if (!vm.admin) return null
  const w = admin2Dict(s.lang).record
  const archived = vm.patient.archived
  const p = vm.patient
  /** The same sentence, with the way to the page that does it. */
  const eraseAsked = (
    <span>
      {w.eraseAsked}{' '}
      <a href={portalPaths.admin.erase(s.lang, p.id)}>{admin2Dict(s.lang).requests.toErase}</a>
    </span>
  )
  const name = <bdi>{nameFor(s.lang, p)}</bdi>
  const number = <PatientNo value={p.number} lang={s.lang} />
  const one = (op: 'archive' | 'delete') => {
    const f = adminFormOf(s, form, archived, op)
    const reasonErr = invalid(f, 'reason')
    const sureErr = f.errors.some((e) => e.field === 'sure')
    const requestErr = f.errors.some((e) => e.field === 'request')
    const sentRequest = typeof f.values.request === 'string' ? f.values.request : ''
    const q = op === 'archive' ? w.archiveQ : w.deleteQ
    const id = `ad-${op}`
    // (cr-9-T4, DS-64, bug cr-8-sit11-mobile-5; admin.fa.html#archive) one button each that
    // asks once more: without script the button opens its question in place (a disclosure);
    // session.js shows the same question as a modal dialog. A refused one opens again.
    return (
      <details
        className="more ask"
        data-ask=""
        id={id}
        open={f.errors.length > 0 ? true : undefined}
      >
        <summary className="btn btn--line">{w[op]}</summary>
        <form
          className="form ask__form"
          method="post"
          action={`${portalPaths.admin.patient(s.lang, p.id, op)}#done`}
          noValidate
          aria-labelledby={`${id}-h`}
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="op" value={op} />
          {/* a request that was refused is not sent again (contract 1.20.0) */}
          {sentRequest !== '' && !requestErr ? (
            <input type="hidden" name="request" value={sentRequest} />
          ) : null}
          <h3 id={`${id}-h`}>
            {q.before}
            {op === 'archive' ? (
              <>
                {name} ({number})
              </>
            ) : (
              number
            )}
            {q.after}
          </h3>
          <Summary f={f} />
          {requestErr ? (
            <p className="error" id={fid(f, 'request')} tabIndex={-1}>
              <Icon name="stop" />
              {isEraseAsked(op, f.values) ? eraseAsked : w.requestInvalid}
            </p>
          ) : null}
          {op === 'archive' ? (
            <>
              <p>{w.archiveText}</p>
              <p className="small">{w.archiveMore}</p>
            </>
          ) : (
            <>
              <p>{w.deleteText}</p>
              <p className="small" id="ad-delete-n">
                {w.deleteNote} <b>{w.undo}</b>
              </p>
            </>
          )}
          <div className="field">
            <label className="label" htmlFor={fid(f, 'reason')}>
              {w.reason}
            </label>
            <textarea
              className="input"
              id={fid(f, 'reason')}
              name="reason"
              maxLength={300}
              required
              defaultValue={val(f, 'reason')}
              aria-invalid={reasonErr['aria-invalid']}
              aria-describedby={[`${fid(f, 'reason')}-h`, reasonErr['aria-describedby']]
                .filter(Boolean)
                .join(' ')}
            />
            <p className="hint" id={`${fid(f, 'reason')}-h`}>
              {w.reasonHint}
            </p>
            <FieldErr f={f} field={'reason'} />
          </div>
          <div className="field" id={fid(f, 'sure')} tabIndex={-1}>
            <label className="choice">
              <input
                type="checkbox"
                name="sure"
                value="yes"
                required
                aria-invalid={sureErr ? true : undefined}
                aria-describedby={sureErr ? `${fid(f, 'sure')}-e` : undefined}
              />
              <span>{w.sure}</span>
            </label>
            <FieldErr f={f} field={'sure'} />
          </div>
          <div className="btn-row">
            <button
              className={op === 'delete' ? 'btn btn--danger' : 'btn'}
              type="submit"
              data-sending={s.t.sending}
            >
              {op === 'delete' ? w.doDelete : w.doArchive}
            </button>
            <button className="btn btn--line" type="button" data-ask-close="" hidden>
              {w.keep}
            </button>
          </div>
        </form>
      </details>
    )
  }
  return (
    <section className="stack" aria-labelledby="ad-h">
      <h2 id="ad-h">{w.heading}</h2>
      {/* (cr-11-T1) the three email problems (Q13) belong to the email, not to these forms */}
      {form.problem === 'already' || form.problem === 'not_empty' ? (
        <Notice kind="error" role="alert" focus>
          <p>{w.problems[form.problem]}</p>
        </Notice>
      ) : null}
      <div className="btn-row">
        {/* (DS-64) restore stands in the archived record's head (RecordArchived) */}
        {archived ? null : one('archive')}
        {one('delete')}
        {/* (cr-11-T55, R103) asked by phone or at the desk: no request on the site leads there */}
        <a className="btn btn--line" href={portalPaths.admin.erase(s.lang, p.id)}>
          {admin2Dict(s.lang).requests.toErase}
        </a>
      </div>
    </section>
  )
}

/** (cr-11-sit4-functional-02; contract 1.27.9) A delete that cited no request and is refused for
 *  one: the patient's own request to delete their information is open, and only the erase page
 *  answers it. A delete that did cite a request keeps the general sentence, for either may be
 *  the reason; the request is not sent again, so the next answer says which. */
const isEraseAsked = (op: string, values: FormValues): boolean =>
  op === 'delete' && (values.request === undefined || values.request === '')

/** A refused archive, restore or delete comes back with its errors and (change request
 *  admin-action-op, 1.18.0) `op`, the form it came from; (1.20.0, bug cr-8-sit11-functional-2) a
 *  refused `request` too. Without `op` (an older answer) the guess stays: delete when the record
 *  is archived, else archive. */
function adminFormOf(
  s: StaffView,
  form: { values: FormValues; errors: readonly FieldError[] },
  archived: boolean,
  op: 'archive' | 'restore' | 'delete',
): StaffForm {
  const refused = form.errors.some(
    (e) => e.field === 'reason' || e.field === 'sure' || e.field === 'request',
  )
  const sent = form.values.op
  const opSent =
    sent === 'archive' || sent === 'restore' || sent === 'delete'
      ? sent
      : archived
        ? 'delete'
        : 'archive'
  const mine = refused && op === opSent
  return formOf(`ad-${op}`, mine ? form.values : {}, mine ? form.errors : [], {
    reason: { required: s.lang === 'fa' ? 'دلیل را بنویسید.' : 'Write the reason.' },
    sure: { required: s.lang === 'fa' ? 'تأیید کنید که مطمئنید.' : 'Confirm that you are sure.' },
    request: {
      invalid: isEraseAsked(op, form.values)
        ? admin2Dict(s.lang).record.eraseAsked
        : admin2Dict(s.lang).record.requestInvalid,
    },
  })
}

/** (cr-9-T4, DS-64, bug cr-8-sit11-mobile-5; admin.fa.html#archive) An archived record's head:
 *  the notice, with "Bring the record back" for the admin only (one press, no reason needed). */
export function RecordArchived({
  vm,
  form,
}: {
  vm: StaffRecordVM
  form: { values: FormValues; errors: readonly FieldError[] }
}): ReactElement | null {
  const s = useStaff()
  if (!vm.patient.archived) return null
  const w = admin2Dict(s.lang).record
  const f = adminFormOf(s, form, true, 'restore')
  return (
    <Notice className="archived">
      <b>{w.archivedNotice}</b>
      {vm.admin ? (
        <form
          className="archived__form"
          method="post"
          action={portalPaths.admin.patient(s.lang, vm.patient.id, 'restore')}
          aria-label={w.restoreNow}
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="op" value="restore" />
          <Summary f={f} />
          {f.errors.some((e) => e.field === 'request') ? (
            <p className="error" id={fid(f, 'request')} tabIndex={-1}>
              <Icon name="stop" />
              {w.requestInvalid}
            </p>
          ) : null}
          <button className="btn btn--quiet btn--s" type="submit" data-sending={s.t.sending}>
            {w.restoreNow}
          </button>
        </form>
      ) : null}
    </Notice>
  )
}

// ---------- History (R88, BA-79) ----------

/** (contract Q20) A line of the list of online services, `booking.public:ar=0`, `tg=0`, as its
 *  sentence; null when the row or a language is not one of the list's. */
function switchWords(w: Admin2Dict, fields: readonly string[]): string | null {
  const t = w.audit.switches
  const [key = '', ...rest] = fields.join(',').split(':')
  const row = SWITCH_ROWS.find((r) => r.key === key)
  if (row === undefined) return null
  const states = rest.join(':').split(',')
  const langs = (state: '0' | '1') => row.langs.filter((l) => states.includes(`${l}=${state}`))
  const [off, on] = [langs('0'), langs('1')]
  if (off.length + on.length === 0 || off.length + on.length !== states.length) return null
  const names = (list: readonly Lang[]) => {
    const all = list.map((l) => t.languages[l])
    return [all.slice(0, -1).join(w.sep), ...all.slice(-1)].filter((x) => x !== '').join(t.and)
  }
  const where = `${t.services[row.feature]} ${t.where[row.place]}`
  if (off.length > 0 && on.length > 0) return t.both(where, names(off), names(on))
  const changed = off.length > 0 ? off : on
  const said = `${where} ${changed.length === row.langs.length ? t.inAll : t.inLanguages(names(changed))}`
  return off.length > 0 ? t.off(said) : t.on(said)
}

/** (cr-11-T157; contract Q21, 1.27.6) A calendar line's day, days, hours or calendar in words, or
 *  null when `x` is a field's name. The page names its doctors (1.27.7); before that, and for a
 *  calendar that is gone, doctor 1 is the configuration's and another is a number. */
function calendarWords(
  s: StaffView,
  w: Admin2Dict,
  x: string,
  doctors: readonly StaffRef[],
): string | null {
  const a = w.audit
  if (x === 'office') return a.office
  const [key = '', value = ''] = x.split('=')
  if (value === '') return null
  const [from = '', to = ''] = value.split('-')
  const hours = () => s.t.visit.hoursTo(s.digits(from), s.digits(to))
  if (key === 'day') return s.dayWithYear(value)
  if (key === 'hours') return hours()
  if (key === 'doctor') {
    const name = doctors.find((d) => String(d.id) === value)?.name ?? ''
    if (name !== '') return name
    return value === '1' ? s.config.doctor.name[s.lang] : a.doctorNo(s.digits(value))
  }
  if (key === 'place') return a.places[value] ?? value
  if (key === 'asked_by') return a.askedBy[value] ?? value
  if (key === 'slot_minutes') return a.each(s.t.visit.minutes(s.digits(value)))
  return key in s.t.weekdays ? a.dayHours(s.t.weekdays[key as Weekday], hours()) : null
}

/** R88, BA-79: every line newest first, filtered by POST, 50 a page; nothing changes a line. */
export function AdminAuditPage({ vm }: { vm: AdminAuditVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const a = w.audit
  const roles = portalDict(s.lang).roles
  const f = formOf('hf', vm.filter, vm.errors ?? [], a.errors)
  const action = portalPaths.admin.audit(s.lang)
  const who = (r: AdminAuditVM['rows'][number]): string => {
    if (r.actor === null) return a.system
    const name =
      'role' in r.actor ? `${r.actor.name} (${roles[r.actor.role]})` : a.patientWho(r.actor.name)
    return r.actingAdmin === null ? name : a.acting(r.actingAdmin.name, r.actor.name)
  }
  const pageForm = (n: number, label: string) => (
    <form method="post" action={action}>
      <Csrf value={vm.chrome.csrf} />
      <Kept filter={vm.filter} />
      <input type="hidden" name="page" value={String(n)} />
      <button className="btn btn--line btn--s" type="submit">
        {label}
      </button>
    </form>
  )
  const actions = Object.entries(a.actions)
  // (cr-9-T4, bug cr-8-sit11-mobile-6) A decision's first value is the decision (done, declined)
  // and a raised request's first value its kind: both in the page's language, never the code.
  const ad = adminDict(s.lang)
  const auditValue = (action: string, i: number, x: string): string => {
    if (i === 0 && action === 'admin_request_decide' && x in ad.requestStatus)
      return ad.requestStatus[x as AdminRequestStatus]
    if (i === 0 && action === 'admin_request_raise' && x in ad.kinds)
      return ad.kinds[x as AdminRequestKind]
    return calendarWords(s, w, x, vm.doctors ?? []) ?? a.names[x] ?? fieldName(s, w, x)
  }
  /** A line that is a sentence of its own, without a list of fields. */
  const said = (r: AdminAuditVM['rows'][number]): string | null =>
    r.action === 'switches' ? switchWords(w, r.fields) : null
  /** The fields of a line in words. A first and a last day are one part; the bare names `hours`
   *  and `slot_minutes` are left out where their values stand beside them (Q21). */
  const fieldWords = (r: AdminAuditVM['rows'][number]): string => {
    // (1.27.8) A moved visit, after its field names: the old time's day, hours and doctor, then the
    // new one's. A line from before has the names alone.
    // (cr-11-sit4-functional-01) kind `delete` with the mark `erase` is one thing, by its name
    if (r.action === 'admin_request_raise' && r.fields.includes('erase')) return w.requests.erase
    const times = r.fields.filter((x) => x.includes('='))
    const second = times.findLastIndex((x) => x.startsWith('day='))
    if (r.action === 'booking_move' && second > 0) {
      const say = (list: readonly string[]) =>
        list.map((x, i) => auditValue(r.action, i, x)).join(w.sep)
      return a.moved(say(times.slice(0, second)), say(times.slice(second)))
    }
    const valueOf = (key: string) =>
      r.fields.find((x) => x.startsWith(`${key}=`))?.slice(key.length + 1)
    const [from, to] = [valueOf('from'), valueOf('to')]
    const told = r.fields.some((x) => x.includes('='))
    return (
      r.fields
        .filter((x) => !(told && (x === 'hours' || x === 'slot_minutes')))
        // (cr-11-T61-regression-1) the reason itself stands after the line
        .filter((x) => !(x === 'reason' && (r.reason ?? '') !== ''))
        .flatMap((x, i) => {
          if (from !== undefined && to !== undefined) {
            if (x.startsWith('to=')) return []
            if (x.startsWith('from=')) return [a.days(s.dayWithYear(from), s.dayWithYear(to))]
          }
          return [auditValue(r.action, i, x)]
        })
        .join(w.sep)
    )
  }
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <AdminNav at="history" />
      <h1>{a.title}</h1>
      <form className="filters" method="post" action={action} noValidate aria-label={a.title}>
        <Csrf value={vm.chrome.csrf} />
        <Summary f={f} />
        <div className="field">
          <label className="label small" htmlFor="hf-patient_no">
            {a.patientNo}
          </label>
          <input
            className="input input--tel"
            id="hf-patient_no"
            name="patient_no"
            inputMode="numeric"
            autoComplete="off"
            maxLength={12}
            defaultValue={val(f, 'patient_no')}
            {...invalid(f, 'patient_no')}
          />
          <FieldErr f={f} field="patient_no" />
        </div>
        <div className="field">
          <label className="label small" htmlFor="hf-login">
            {a.login}
          </label>
          <input
            className="input"
            id="hf-login"
            name="login"
            autoComplete="off"
            autoCapitalize="none"
            maxLength={254}
            defaultValue={val(f, 'login')}
            {...invalid(f, 'login')}
          />
          <FieldErr f={f} field={'login'} />
        </div>
        <div className="field">
          <label className="label small" htmlFor="hf-action">
            {a.action}
          </label>
          <select className="input" id="hf-action" name="action" defaultValue={val(f, 'action')}>
            <option value="">{a.all}</option>
            {actions.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Date3 f={f} name="from" legend={a.from} />
        <Date3 f={f} name="to" legend={a.to} />
        <button className="btn btn--line" type="submit">
          {a.show}
        </button>
      </form>
      {vm.rows.length === 0 ? (
        <p className="soft">{a.none}</p>
      ) : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="hs-c" tabIndex={0}>
          <table className="tbl">
            <caption id="hs-c">{a.caption(s.n(vm.rows.length))}</caption>
            <thead>
              <tr>
                <th scope="col">{a.cols.at}</th>
                <th scope="col">{a.cols.who}</th>
                <th scope="col">{a.cols.what}</th>
                <th scope="col">{a.cols.patient}</th>
              </tr>
            </thead>
            <tbody>
              {vm.rows.map((r, i) => (
                <tr key={`${r.at}-${String(i)}`}>
                  <td>{s.when(r.at)}</td>
                  <td>
                    <bdi>{who(r)}</bdi>
                  </td>
                  <td>
                    {said(r) ?? a.actions[r.action] ?? r.action}
                    {r.targetLogin === null ? null : (
                      <>
                        {' '}
                        <bdi dir="ltr">{r.targetLogin}</bdi>
                      </>
                    )}
                    {said(r) !== null || fieldWords(r) === '' ? null : (
                      <> {a.fields(fieldWords(r))}</>
                    )}
                    {r.reason == null || r.reason === '' ? null : (
                      <>
                        {' '}
                        <bdi dir="auto">{a.reasonLine(r.reason)}</bdi>
                      </>
                    )}
                  </td>
                  <td>
                    {r.patient === null ? (
                      a.noRecord
                    ) : (
                      <PatientNo value={r.patient} lang={s.lang} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {vm.pages > 1 ? (
        <nav className="btn-row" aria-label={a.pager}>
          {vm.page > 1 ? pageForm(vm.page - 1, a.prev) : null}
          <span>{a.page(s.n(vm.page), s.n(vm.pages))}</span>
          {vm.page < vm.pages ? pageForm(vm.page + 1, a.next) : null}
        </nav>
      ) : null}
      <p className="small soft narrow">{a.note}</p>
    </StaffFrame>
  )
}

// ---------- Figures (R85, R97, DS-81) ----------

/** A small table: a caption and one row per label. */
function Pairs({
  id,
  caption,
  rows,
}: {
  id: string
  caption: string
  rows: readonly [string, string][]
}): ReactElement {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="tblwrap" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="tbl">
        <caption id={id}>{caption}</caption>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td className="num">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** R85, R97, DS-81: the period and doctor form (refilled from `filter`, its errors beside the
 *  dates), then every figure as a table with a caption. */
export function AdminFiguresPage({ vm }: { vm: AdminFiguresVM }): ReactElement {
  const s = useStaff()
  const w = admin2Dict(s.lang)
  const g = w.figures
  const values: FormValues = vm.filter ?? datesOf(vm.from, vm.to, vm.doctor?.id ?? null)
  const f = formOf('ff', values, vm.errors ?? [], g.errors)
  const period = g.period(s.date(vm.from), s.date(vm.to))
  const x = vm.success
  // The share of the visits seen in the period: surgical and routine together (mockup #figures).
  const seen = vm.success.seenSurgical + vm.success.seenRoutine
  const pct = (n: number, of: number) =>
    of === 0
      ? s.n(n)
      : `${s.n(n)} (${s.n(Math.round((n * 100) / of))}٪)`.replace('٪', s.lang === 'fa' ? '٪' : '%')
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <AdminNav at="figures" />
      <h1>{g.title}</h1>
      <form
        className="filters"
        method="post"
        action={portalPaths.admin.figures(s.lang)}
        noValidate
        aria-label={g.title}
      >
        <Csrf value={vm.chrome.csrf} />
        <Summary f={f} />
        <Date3 f={f} name="from" legend={g.from} />
        <Date3 f={f} name="to" legend={g.to} />
        <div className="field">
          <label className="label small" htmlFor="ff-doctor">
            {g.doctor}
          </label>
          <select
            className="input"
            id="ff-doctor"
            name="doctor"
            defaultValue={val(f, 'doctor')}
            {...invalid(f, 'doctor')}
          >
            <option value="">{g.allDoctors}</option>
            {vm.doctors.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.name}
              </option>
            ))}
          </select>
          <FieldErr f={f} field={'doctor'} />
        </div>
        <button className="btn btn--line" type="submit">
          {g.show}
        </button>
      </form>
      <p>
        <b>{period}</b>
        {vm.doctor === null ? null : (
          <>
            {w.sep}
            <bdi>{vm.doctor.name}</bdi>
          </>
        )}
      </p>
      {vm.byStatus.length === 0 && vm.newPatients === 0 ? <p className="soft">{g.empty}</p> : null}
      {vm.byStatus.length === 0 ? null : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="fg-st" tabIndex={0}>
          <table className="tbl">
            <caption id="fg-st">
              {g.status}, {period}
            </caption>
            <thead>
              <tr>
                <th scope="col">{g.cols.doctor}</th>
                <th scope="col" className="num">
                  {g.cols.booked}
                </th>
                <th scope="col" className="num">
                  {g.cols.seen}
                </th>
                <th scope="col" className="num">
                  {g.cols.noShow}
                </th>
                <th scope="col" className="num">
                  {g.cols.cancelled}
                </th>
              </tr>
            </thead>
            <tbody>
              {vm.byStatus.map((r) => (
                <tr key={r.doctor.id}>
                  <th scope="row">
                    <bdi>{r.doctor.name}</bdi>
                  </th>
                  <td className="num">{s.n(r.booked)}</td>
                  <td className="num">{s.n(r.seen)}</td>
                  <td className="num">{s.n(r.noShow)}</td>
                  <td className="num">{s.n(r.cancelled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pairs
        id="fg-su"
        caption={g.success}
        rows={[
          [g.seenSurgical, pct(x.seenSurgical, seen)],
          [g.seenRoutine, pct(x.seenRoutine, seen)],
          [g.reachedRecommended, s.n(x.reachedRecommended)],
          [g.reachedBooked, s.n(x.reachedBooked)],
          [g.newPatients, s.n(vm.newPatients)],
          [
            g.wait,
            x.minutesArrivedToExam === null ? g.noWait : g.minutes(s.n(x.minutesArrivedToExam)),
          ],
        ]}
      />
      {x.bookedBySource.length === 0 ? null : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="fg-so" tabIndex={0}>
          <table className="tbl">
            <caption id="fg-so">{g.bySource}</caption>
            <thead>
              <tr>
                <th scope="col">{g.source}</th>
                <th scope="col" className="num">
                  {g.count}
                </th>
              </tr>
            </thead>
            <tbody>
              {x.bookedBySource.map((r, i) => (
                <tr key={`${r.source}-${String(i)}`}>
                  <th scope="row">
                    {g.sources[r.source] ?? r.source}
                    {r.source === 'doctor' ? (
                      <>
                        {s.lang === 'fa' ? ': ' : ': '}
                        <bdi dir="auto">{r.referrer === '' ? g.noName : r.referrer}</bdi>
                      </>
                    ) : null}
                  </th>
                  <td className="num">{s.n(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pairs
        id="fg-fu"
        caption={g.followUps}
        rows={[
          [g.followUpsDue, s.n(x.followUpsDue)],
          [g.followUpsBooked, pct(x.followUpsBooked, x.followUpsDue)],
        ]}
      />
      <Pairs
        id="fg-mo"
        caption={g.money}
        rows={[
          ...(['card_machine', 'cash', 'card_to_card', 'other'] as const).map(
            (k) => [g.methods[k], grouped(s, vm.paymentsByMethod[k])] as [string, string],
          ),
          [g.free, g.visits(s.n(vm.free))],
          [g.adjusted, g.visits(s.n(vm.adjusted))],
        ]}
      />
      {vm.paymentsByDay.length === 0 ? null : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="fg-dy" tabIndex={0}>
          <table className="tbl">
            <caption id="fg-dy">{g.byDay}</caption>
            <thead>
              <tr>
                <th scope="col">{g.day}</th>
                <th scope="col" className="num">
                  {g.total}
                </th>
                <th scope="col" className="num">
                  {g.paymentsCount}
                </th>
              </tr>
            </thead>
            <tbody>
              {vm.paymentsByDay.map((r) => (
                <tr key={r.date}>
                  <th scope="row">{s.date(r.date)}</th>
                  <td className="num">{grouped(s, r.total)}</td>
                  <td className="num">{s.n(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pairs
        id="fg-sa"
        caption={g.satisfaction}
        rows={(['good', 'could_be_better', 'poor'] as const).map(
          (k) => [g.answers[k], s.n(x.satisfaction[k])] as [string, string],
        )}
      />
      {x.comments.length === 0 ? null : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div className="tblwrap" role="region" aria-labelledby="fg-co" tabIndex={0}>
          <table className="tbl">
            <caption id="fg-co">{g.comments}</caption>
            <thead>
              <tr>
                <th scope="col">{g.commentCols.at}</th>
                <th scope="col">{g.commentCols.doctor}</th>
                <th scope="col">{g.commentCols.answer}</th>
                <th scope="col">{g.commentCols.comment}</th>
              </tr>
            </thead>
            <tbody>
              {x.comments.map((c, i) => (
                <tr key={`${c.at}-${String(i)}`}>
                  <td>{s.when(c.at)}</td>
                  <td>
                    <bdi>{c.doctor.name}</bdi>
                  </td>
                  <td>{g.answers[c.answer]}</td>
                  <td>
                    <bdi dir="auto">{c.comment}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small soft narrow">{g.note}</p>
    </StaffFrame>
  )
}

/** The period shown, as the form's fields, when the server sent no `filter` (before 1.17.0). */
function datesOf(from: string, to: string, doctor: number | null): FormValues {
  const [fy = '', fm = '', fd = ''] = from.split('-')
  const [ty = '', tm = '', td = ''] = to.split('-')
  return {
    from_year: fy,
    from_month: String(Number(fm)),
    from_day: String(Number(fd)),
    to_year: ty,
    to_month: String(Number(tm)),
    to_day: String(Number(td)),
    ...(doctor === null ? {} : { doctor: String(doctor) }),
  }
}
