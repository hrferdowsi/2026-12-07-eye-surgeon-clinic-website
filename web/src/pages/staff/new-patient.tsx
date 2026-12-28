// (cr-8-T15a) Creating a patient record (S44, S45; R60, R61, R70; design-spec F12; DS-62;
// mockups/staff.fa.html#new and #similar). The form: the three required fields first (first
// name, last name, mobile or email), then identity, contact and address, insurance and referral,
// each marked optional, then the account choice and the patient's agreement (a required tick,
// NewPatientForm.consent; Art. 58). Dates are three fields (P16). The similar-patient page is a
// page, not a dialog: the warning, each similar record with what matched and "It is this patient:
// open the record", and "It is someone else: create a new record" apart below, as the outlined
// button, which sends the same fields again with `anyway=yes`. Focus goes to its heading.
import {
  parsePhone,
  portalPaths,
  type FieldName,
  type PatientRowVM,
  type StaffNewPatientVM,
  type StaffSimilarVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { PatientNo } from '../../components/portal-chrome.js'
import {
  Born,
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  fid,
  invalid,
  val,
  type StaffForm,
} from './parts.js'
import { RecordFields } from './record-fields.js'
import { useStaff } from './view.js'

const RELS = ['mother', 'father', 'guardian', 'spouse', 'child', 'other'] as const

export function StaffNewPatientPage({ vm }: { vm: StaffNewPatientVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const r = s.t.record
  const f: StaffForm = {
    prefix: 'p',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: r.errors,
  }
  const b = vm.booking
  // Prefilled from the booking at check-in (R70): the name split at the last space, and the
  // phone, unless the form came back with its own values.
  const sent = Object.keys(vm.form.values).length > 0
  const words = sent || b === null ? [] : b.name.trim().split(/\s+/)
  const fallback = (field: FieldName): string => {
    if (sent || b === null) return ''
    if (field === 'first') return words.length > 1 ? words.slice(0, -1).join(' ') : words.join('')
    if (field === 'last') return words.length > 1 ? (words[words.length - 1] ?? '') : ''
    if (field === 'tel') return s.phone(b.phone)
    return ''
  }
  const login = sent ? val(f, 'login') : 'new'
  const consentErr = invalid(f, 'consent')
  const back = b === null ? portalPaths.staff.home(lang) : s.path('/staff/day/')
  return (
    <StaffFrame chrome={vm.chrome} tab="patients" search={false}>
      <div className="stack">
        <p>
          {/* (bug cr-8-sit3-accessibility-4, DS-54) at least 24 by 24 px, as the other back links */}
          <a className="back" href={back}>
            {r.back}
          </a>
        </p>
        <h1>{r.heading}</h1>
      </div>
      {vm.form.problem === 'token_reused' ? (
        <Notice role="status">
          <p>{r.tokenReused}</p>
        </Notice>
      ) : null}
      {/* (bug cr-8-sit3-mobile-3) The server's own errors, not the browser's bubble. */}
      <form
        className="form staff-form new-record"
        noValidate
        method="post"
        action={
          b === null
            ? portalPaths.staff.newPatient(lang)
            : portalPaths.staff.newPatientAtDesk(lang, b.id)
        }
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="form_token" value={vm.form.token} />
        <Summary f={f} />
        <p className="hint">{r.lead}</p>
        <RecordFields f={f} fallback={fallback} provinces={vm.provinces} insurers={vm.insurers} />

        <fieldset className="field group">
          <legend className="label group__legend">{r.account}</legend>
          <div className="choices">
            {(
              [
                ['new', r.loginNew],
                ['guardian', r.loginGuardian],
                ['', r.loginNone],
              ] as const
            ).map(([v, text]) => (
              <label className="choice" key={v}>
                <input type="radio" name="login" value={v} defaultChecked={login === v} />
                {text}
              </label>
            ))}
          </div>
          <div className="pairs">
            <div className="field">
              <label className="label" htmlFor={fid(f, 'guardian')}>
                {r.guardian}
              </label>
              <input
                className="input input--tel"
                id={fid(f, 'guardian')}
                name="guardian"
                autoComplete="off"
                maxLength={254}
                dir="ltr"
                defaultValue={val(f, 'guardian')}
                aria-invalid={invalid(f, 'guardian')['aria-invalid']}
                aria-describedby={['p-guardian-h', invalid(f, 'guardian')['aria-describedby']]
                  .filter(Boolean)
                  .join(' ')}
              />
              <p className="hint" id="p-guardian-h">
                {r.guardianHint}
              </p>
              <FieldErr f={f} field="guardian" />
            </div>
            <div className="field">
              <label className="label" htmlFor={fid(f, 'rel')}>
                {r.rel}
              </label>
              <select
                className="input"
                id={fid(f, 'rel')}
                name="rel"
                defaultValue={val(f, 'rel', 'mother')}
                {...invalid(f, 'rel')}
              >
                {RELS.map((k) => (
                  <option key={k} value={k}>
                    {r.rels[k]}
                  </option>
                ))}
              </select>
              <FieldErr f={f} field="rel" />
            </div>
          </div>
        </fieldset>

        <div className="field">
          <label className="choice choice--plain">
            <input
              type="checkbox"
              name="consent"
              id={fid(f, 'consent')}
              value="on"
              required
              defaultChecked={val(f, 'consent') === 'on'}
              {...consentErr}
            />
            <span>{r.consent}</span>
          </label>
          <FieldErr f={f} field="consent" />
        </div>
        <div className="btn-row">
          <button className="btn" type="submit">
            {r.submit}
          </button>
          <a className="btn btn--line" href={back}>
            {r.cancel}
          </a>
        </div>
      </form>
    </StaffFrame>
  )
}

/** One similar record (DS-62): the row of the search results with what matched, and its link. */
function SimilarRow({ p, first }: { p: PatientRowVM; first: boolean }): ReactElement {
  const s = useStaff()
  const r = s.t.record
  const t = s.t.patients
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
          {p.archived ? <span className="tag tag--off">{t.archived}</span> : null}
        </p>
        <p className="row__meta">
          <span>
            {t.number} <PatientNo value={p.number} lang={s.lang} />
          </span>
          <Born p={p} />
          {p.tel === null ? null : <Tel phone={p.tel} />}
          {p.matched.length === 0 ? null : (
            <span>
              <b>{r.matched}</b> {p.matched.map((m) => r.matchedWhat[m]).join(s.t.sep)}
            </span>
          )}
        </p>
      </div>
      <div className="row__act">
        <a
          className={first ? 'btn btn--s' : 'btn btn--line btn--s'}
          href={portalPaths.staff.patient(s.lang, p.id)}
        >
          {r.open}
        </a>
      </div>
    </li>
  )
}

export function StaffSimilarPage({ vm }: { vm: StaffSimilarVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const r = s.t.record
  const values = vm.form.values
  const str = (k: string) => {
    const v = (values as Record<string, unknown>)[k]
    return typeof v === 'string' ? v : ''
  }
  const action =
    vm.bookingId === null
      ? portalPaths.staff.newPatient(lang)
      : portalPaths.staff.newPatientAtDesk(lang, vm.bookingId)
  const tel = str('tel')
  // An email is shown as typed; a phone number with its code (R20b), as typed until it reads as one.
  const number = parsePhone(tel)
  const contact = tel === '' ? str('email') : number === null ? s.digits(tel) : s.phone(number.e164)
  return (
    <StaffFrame chrome={vm.chrome} tab="patients" search={false}>
      <h1 tabIndex={-1} data-focus="heading">
        {r.similarHeading}
      </h1>
      <Notice kind="warning" role="status">
        <p>{r.similarWarning}</p>
      </Notice>
      {/* (bug cr-8-sit3-mobile-1) A long name or email wraps: no sideways scroll at 320 px or
          at 200% text. */}
      <p className="creating">
        {r.creating}{' '}
        <b>
          <bdi>
            {str('first')} {str('last')}
          </bdi>
        </b>
        {contact === '' ? null : (
          <>
            {' · '}
            <bdi dir="ltr">{contact}</bdi>
          </>
        )}
      </p>
      <ol className="rows">
        {vm.similar.map((p, i) => (
          <SimilarRow key={p.id} p={p} first={i === 0} />
        ))}
      </ol>
      <form method="post" action={action} className="btn-row">
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="form_token" value={vm.form.token} />
        {Object.entries(values)
          .filter(([k]) => k !== 'anyway' && k !== 'csrf' && k !== 'form_token')
          .flatMap(([k, v]) =>
            (Array.isArray(v) ? v : [v]).map((one, i) => (
              <input key={`${k}-${String(i)}`} type="hidden" name={k} value={one} />
            )),
          )}
        <input type="hidden" name="anyway" value="yes" />
        <button className="btn btn--line" type="submit">
          {r.anyway}
        </button>
        <a className="btn btn--quiet" href={action}>
          {r.backToForm}
        </a>
      </form>
    </StaffFrame>
  )
}
