// (cr-8-T15a) Creating a patient record (S44, S45; R60, R61, R70; design-spec F12; DS-62;
// mockups/staff.fa.html#new and #similar). The form: the three required fields first (first
// name, last name, mobile or email), then identity, contact and address, insurance and referral,
// each marked optional, then the account choice and, above the button, one line on what is kept
// (cr-11-T48, MK-59, DS-119: no tick). Dates are three fields (P16). The similar-patient page is a
// page, not a dialog: the warning, each similar record with what matched and "It is this patient:
// open the record", and "It is someone else: create a new record" apart below, as the outlined
// button, which sends the same fields again with `anyway=yes`. Focus goes to its heading.
import {
  nameFor,
  typedBeside,
  normaliseEmail,
  paths,
  phoneReader,
  phoneRules,
  portalPaths,
  type PatientRowVM,
  type StaffNewPatientVM,
  type StaffSimilarVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Typed } from '../../components/combo.js'
import { Icon } from '../../components/icons.js'
import { formatPhoneWithCode } from '../../format.js'
import { portalDict } from '../../i18n/portal.js'
import { BackLink, PatientNo } from '../../components/portal-chrome.js'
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
import { RecordEmail, RecordFields } from './record-fields.js'
import { useStaff } from './view.js'

const RELS = ['mother', 'father', 'guardian', 'spouse', 'child', 'other'] as const

export function StaffNewPatientPage({ vm }: { vm: StaffNewPatientVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const r = s.t.record
  const p = portalDict(lang)
  const f: StaffForm = {
    prefix: 'p',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: r.errors,
  }
  const b = vm.booking
  const given = vm.fromBooking
  // The server fills the form: from the booking at check-in (R70), or with what was typed in the
  // look-up (BA-126). "A new account" is chosen until the form comes back with another choice.
  const login = val(f, 'login', 'new')
  const notice = paths.privacy(lang)
  const back = b === null ? portalPaths.staff.home(lang) : s.path('/staff/day/')
  return (
    <StaffFrame chrome={vm.chrome} tab="patients">
      <div className="stack new-head">
        <BackLink href={back}>{b === null ? p.sections.home : p.sections.staffVisits}</BackLink>
        {/* (bug cr-11-sit3-accessibility-2-3; design-spec "Keyboard order") The form is a new screen,
            opened from the visit by a form. Refused, its error summary has the focus. */}
        <h1 tabIndex={-1} data-focus={f.errors.length === 0 ? 'heading' : undefined}>
          {r.heading}
        </h1>
      </div>
      {vm.form.problem === 'token_reused' ? (
        <Notice role="status">
          <p>{r.tokenReused}</p>
        </Notice>
      ) : null}
      {/* (cr-11-T129, BA-144) What the booking filled in, and what it only tells: the typed number
          is never the new record's. The age stands under the birth date, which stays empty. */}
      {b === null ? null : (
        <Notice>
          <p>{r.fromBooking.line}</p>
          {given?.numberHint == null ? null : (
            <p>
              {s.t.visit.facts.typed}: <PatientNo value={given.numberHint} lang={lang} />{' '}
              {s.t.visit.notChecked}. {r.fromBooking.number}
            </p>
          )}
        </Notice>
      )}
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
        <RecordFields
          f={f}
          provinces={vm.provinces}
          insurers={vm.insurers}
          birthNote={given?.age == null ? undefined : r.fromBooking.age(s.n(given.age))}
        />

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

        <p className="small">
          {r.kept[0]}{' '}
          <a href={notice}>
            <bdi dir="ltr">{`${new URL(s.config.site.url).host}${notice.replace(/\/$/, '')}`}</bdi>
          </a>
          {r.kept[1] === '' ? '.' : ` ${r.kept[1]}`}
        </p>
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
function SimilarRow({
  vm,
  p,
  first,
}: {
  vm: StaffSimilarVM
  p: PatientRowVM
  first: boolean
}): ReactElement {
  const s = useStaff()
  const r = s.t.record
  const t = s.t.patients
  // (cr-11-T70, R105, DS-130) The typed email is added only by the press of the second button, and
  // only to a record that has none. An archived record takes no email (404), so it has no button.
  // From check-in the press also links the booking (/link/).
  const typed = vm.form.values.email
  const email = typeof typed === 'string' && normaliseEmail(typed) !== null ? typed : ''
  const adds = email !== '' && p.email === '' && !p.archived
  // (bug cr-11-sit3-accessibility-2-1) Whose record: the same words stand on every row.
  const id = `sim-${String(p.id)}`
  const who = `${id} ${id}-n`
  return (
    <li className="row row--plain row--stack">
      <div className="row__main">
        <p className="row__name">
          <bdi className="name-wrap" id={id}>
            {nameFor(s.lang, p)}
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
          <Typed person={p} lang={s.lang} />
          <span id={`${id}-n`}>
            {t.number} <PatientNo value={p.number} lang={s.lang} />
          </span>
          <Born p={p} />
          {p.tel === null ? null : <Tel phone={p.tel} />}
          <RecordEmail email={p.email} />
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
          aria-describedby={who}
        >
          {r.open}
        </a>
        {adds ? (
          <form
            className="act"
            method="post"
            action={
              vm.bookingId === null
                ? portalPaths.staff.recordEmail(s.lang, p.id)
                : portalPaths.staff.link(s.lang, vm.bookingId)
            }
          >
            <Csrf value={vm.chrome.csrf} />
            {vm.bookingId === null ? (
              <input type="hidden" name="op" value="add" />
            ) : (
              <input type="hidden" name="patient" value={String(p.id)} />
            )}
            <input type="hidden" name="email" value={email} />
            <button
              className="btn btn--line btn--s"
              type="submit"
              aria-describedby={who}
              data-sending={s.t.sending}
            >
              {vm.bookingId === null
                ? r.openAndAdd
                : vm.arrives === false
                  ? r.linkAndAdd
                  : r.checkInAndAdd}
            </button>
          </form>
        ) : null}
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
  // An email is shown as typed; a phone number with its code (R20b), read from its three parts as
  // the server reads them.
  const sent = (part: 'country' | 'cc' | 'was') => {
    const v = str(`tel_${part}`)
    return v === '' ? {} : { [part]: v }
  }
  const number = phoneReader(phoneRules(s.config))({
    number: tel,
    ...sent('country'),
    ...sent('cc'),
    ...sent('was'),
  })
  const phone = tel === '' ? '' : number.ok ? formatPhoneWithCode(number) : s.digits(tel)
  const typed = {
    first: str('first'),
    last: str('last'),
    firstEn: str('first_en'),
    lastEn: str('last_en'),
  }
  return (
    <StaffFrame chrome={vm.chrome} tab="patients">
      <h1 tabIndex={-1} data-focus="heading">
        {r.similarHeading}
      </h1>
      <Notice kind="warning" role="status">
        <p>{r.similarWarning}</p>
      </Notice>
      {/* (bug cr-8-sit3-mobile-1) A long name or email wraps: no sideways scroll at 320 px or
          at 200% text. */}
      <p className="creating">
        <span>{r.creating}</span>{' '}
        <b>
          <bdi>{nameFor(s.lang, typed)}</bdi>
        </b>
        {/* (cr-11-T176) As typed too: it is compared with the records under it. */}
        {typedBeside(s.lang, typed) === '' ? null : (
          <span>
            <span className="creating__sep"> · </span>
            <Typed person={typed} lang={s.lang} />
          </span>
        )}
        {[phone, str('email')]
          .filter((x) => x !== '')
          .map((x) => (
            <span key={x}>
              <span className="creating__sep"> · </span>
              <bdi dir="ltr">{x}</bdi>
            </span>
          ))}
      </p>
      <ol className="rows">
        {vm.similar.map((p, i) => (
          <SimilarRow key={p.id} vm={vm} p={p} first={i === 0} />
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
