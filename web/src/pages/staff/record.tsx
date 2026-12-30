// (cr-8-T15b) A patient record on the staff pages (S46, S48; design-spec F12, F13; DS-60, DS-63;
// R54, R59 to R61, R65, R66; mockups/staff.fa.html#rec-details, #issue). The same head on every
// section (DS-63): the name, checked or not, the pathway stage, the patient number, the age, the
// phone and the allergy alert. Then the sections the role may open, as tabs (DS-60), and the one
// open: the details as a list of facts, with "Correct the details" and "Details checked" for a
// role that may edit; or the linked accounts, with "New one-time password" (R54: a required
// "I have checked who is asking" tick and what the new password does), "Unlink", "Link to another
// account" and, on a record with no account of its own, "Make an account for the patient" (R66).
// A doctor gets none of these controls (DS-60): the server sends canEdit and canIssuePassword.
// Every control is a POST form that works without script; a refused form comes back open, with
// its summary or its error beside the field.
import {
  jalaliOf,
  portalPaths,
  tehranDate,
  type EmailProblem,
  type FormValues,
  type LinkVM,
  type Phone,
  type RecordDetailsVM,
  type RecordSection,
  type StaffRecordVM,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { StopNotice } from '../../components/notice.js'
import { Count, PatientNo, SignInName } from '../../components/portal-chrome.js'
import {
  ActionForm,
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  Tel,
  fid,
  invalid,
  type StaffCtx,
  type StaffForm,
} from './parts.js'
import { RecordAdminForms, RecordArchived, RecordRaiseForms } from '../admin/admin-2.js'
import { RecordFields } from './record-fields.js'
import { CareSection, MessagesSection, PrivateSection, TalkSection } from './record-notes.js'
import { PathSection } from './record-path.js'
import { VisitsSection } from './record-visits.js'
import { useStaff, type StaffView } from './view.js'

type Details = Extract<RecordSection, { section: 'details' }>
type Links = Extract<RecordSection, { section: 'links' }>
type Patient = StaffRecordVM['patient']

const RELS = ['mother', 'father', 'guardian', 'spouse', 'child', 'other'] as const

/** DS-63: the head on every section. */
function RecordHead({ p }: { p: Patient }): ReactElement {
  const s = useStaff()
  const { t, lang, n } = s
  const w = t.rec
  return (
    <div className="rechead">
      <h1>
        <bdi className="name-wrap">
          {p.first} {p.last}
        </bdi>
        {p.verified ? (
          <span className="tag tag--held">
            <Icon name="check" />
            {t.patients.verified}
          </span>
        ) : (
          <span className="tag tag--off">{t.patients.unverified}</span>
        )}
        {p.possibleDuplicate ? <span className="tag">{t.patients.duplicate}</span> : null}
        {p.archived ? <span className="tag tag--off">{t.patients.archived}</span> : null}
        {p.stage === 'none' ? null : (
          <span className="tag">
            {t.patients.stage}: {t.patients.stages[p.stage]}
          </span>
        )}
      </h1>
      <p className="rechead__meta">
        <span>
          {w.number} <PatientNo value={p.number} lang={lang} />
        </span>
        {p.age === null ? null : <span>{w.age(n(p.age))}</span>}
        {p.tel === null ? null : <Tel phone={p.tel} />}
        {p.mergedNumbers.length === 0 ? null : (
          <span>
            {w.merged}{' '}
            {p.mergedNumbers.map((m, i) => (
              <span key={m}>
                {i === 0 ? '' : t.sep}
                <PatientNo value={m} lang={lang} />
              </span>
            ))}
          </span>
        )}
      </p>
      {p.allergy ? (
        <StopNotice lang={lang} kind="allergy">
          <p>
            <b>{w.allergy}</b> {w.allergyText}
          </p>
        </StopNotice>
      ) : null}
    </div>
  )
}

/** The record's sections the role may open (DS-60), the open one marked. (1.16.0, DS-76) A
 *  section's count of unread items beside its name, with the header's hidden word; none when the
 *  server sends none or 0. */
function Sections({ vm }: { vm: StaffRecordVM }): ReactElement {
  const { t, lang } = useStaff()
  return (
    <nav className="tabs tabs--wrap tabs--sub tabs--rec" aria-label={t.rec.sectionsLabel}>
      {vm.sections.map((k) => (
        <a
          key={k}
          href={portalPaths.staff.section(lang, vm.patient.id, k)}
          aria-current={k === vm.body.section ? 'page' : undefined}
        >
          {t.rec.sections[k]}
          {(vm.counts?.[k] ?? 0) > 0 ? <Count n={vm.counts?.[k] ?? 0} lang={lang} /> : null}
        </a>
      ))}
    </nav>
  )
}

/** The form's values from the stored details: the date in the page's calendar (P16). */
function valuesOf(s: StaffView, d: RecordDetailsVM): FormValues {
  const phone = (x: Phone | null) => x ?? ''
  const date =
    d.birth === null
      ? null
      : s.lang === 'fa'
        ? jalaliOf(d.birth)
        : {
            year: Number(d.birth.slice(0, 4)),
            month: Number(d.birth.slice(5, 7)),
            day: Number(d.birth.slice(8, 10)),
          }
  return {
    first: d.first,
    last: d.last,
    first_en: d.firstEn ?? '',
    last_en: d.lastEn ?? '',
    tel: phone(d.tel),
    email: d.email,
    father: d.father,
    nid: d.nid,
    passport: d.passport,
    nationality: d.nationality,
    birth_year: date === null ? '' : String(date.year),
    birth_month: date === null ? '' : String(date.month),
    birth_day: date === null ? '' : String(date.day),
    sex: d.sex,
    landline: phone(d.landline),
    lang: d.lang,
    province: d.province,
    city: d.city,
    address: d.address,
    postal: d.postal,
    em_first: d.emFirst ?? '',
    em_last: d.emLast ?? '',
    em_rel: d.emRel,
    em_tel: phone(d.emTel),
    insurer: d.insurer,
    insurance_no: d.insuranceNo,
    supp: d.supp,
    supp_no: d.suppNo,
    source: d.source ?? '',
    ref_name: d.refName,
  }
}

/** One fact of the details list; an empty one says "Not recorded". */
function Fact({ term, children }: { term: string; children: ReactNode }): ReactElement {
  const { t } = useStaff()
  const empty = children === null || children === '' || children === false
  return (
    <>
      <dt>{term}</dt>
      {empty ? <dd className="soft unset">{t.rec.notSet}</dd> : <dd>{children}</dd>}
    </>
  )
}

/** Parts joined by " · ", empty ones left out. */
function joined(parts: ReactNode[]): ReactNode {
  const kept = parts.filter((x) => x !== null && x !== '' && x !== false)
  if (kept.length === 0) return null
  return kept.map((x, i) => (
    <span key={i}>
      {i === 0 ? '' : ' · '}
      {x}
    </span>
  ))
}

/** (cr-11-T68; R104, Q13, DS-129) The record's email and its own account's. The same in both, in
 *  neither, or a record without an account of its own: one row. Otherwise a row each, and for the
 *  roles that settle it "use this for both" beside every address but one that another account
 *  has, which says why. A refused press says so at the address it was about. */
function Emails({ vm, body }: { vm: StaffRecordVM; body: Details }): ReactElement {
  const { t, lang } = useStaff()
  const w = t.rec.emails
  const record = body.emails?.record ?? body.details.email
  const account = body.emails?.account ?? null
  const settles = body.emails?.canSettle === true
  const { op, email: tried } = body.form.values
  const bad = typeof op === 'string' ? body.form.errors.find((e) => e.field === 'email') : undefined
  const refused =
    body.form.problem !== null && body.form.problem in w.problems
      ? w.problems[body.form.problem as EmailProblem]
      : bad === undefined
        ? null
        : (t.record.errors.email?.[bad.code] ?? t.required)
  const two = account !== null && account !== record
  const refusal =
    refused === null ? null : (
      <p className="error kv__note" role="alert" tabIndex={-1} data-focus="">
        <Icon name="stop" />
        {refused}
      </p>
    )
  const address = (x: string, id: string) =>
    x === '' ? (
      <span className="soft unset">{t.rec.notSet}</span>
    ) : (
      <bdi dir="ltr" id={id}>
        {x}
      </bdi>
    )
  if (!two)
    return (
      <>
        <dt>{t.record.email}</dt>
        <dd>
          {address(record, 'rd-mail')}
          {refusal}
        </dd>
      </>
    )
  const row = (term: string, x: string, id: string, reason: string | null, note: string | null) => (
    <>
      <dt>{term}</dt>
      <dd className="kv__two">
        {address(x, id)}
        {!settles || x === '' || reason !== null ? null : (
          <form
            className="act"
            method="post"
            action={portalPaths.staff.recordEmail(lang, vm.patient.id)}
          >
            <Csrf value={vm.chrome.csrf} />
            <input type="hidden" name="op" value="both" />
            <input type="hidden" name="email" value={x} />
            <button
              className="btn btn--quiet btn--s"
              type="submit"
              aria-describedby={id}
              data-sending={t.sending}
            >
              {w.both}
            </button>
          </form>
        )}
        {/* The refusal stands at the address that was pressed; at the record's when neither is it. */}
        {(tried === account) === (id === 'rd-mail-a') ? refusal : null}
        {reason === null || reason === refused ? null : <span className="kv__note">{reason}</span>}
        {note === null ? null : <span className="kv__note">{note}</span>}
      </dd>
    </>
  )
  const inUse = body.emails?.recordInUse === true && record !== ''
  return (
    <>
      {row(t.rec.recordEmail, record, 'rd-mail-r', inUse ? w.problems.email_in_use : null, null)}
      {row(
        t.rec.accountEmail,
        account,
        'rd-mail-a',
        null,
        settles && record !== '' && account !== '' ? w.differ : null,
      )}
    </>
  )
}

function DetailsSection({ vm, body }: { vm: StaffRecordVM; body: Details }): ReactElement {
  const s = useStaff()
  const { t, lang, config } = s
  const r = t.record
  const d = body.details
  const listLabel = (key: string, list: readonly { key: string; fa: string; en: string }[]) =>
    key === 'other'
      ? r.insurerOther
      : key === 'none'
        ? r.insurerNone
        : (list.find((i) => i.key === key)?.[lang] ?? key)
  const province = d.province === '' ? '' : listLabel(d.province, config.portal.provinces)
  // (cr-8-T40 part 2) a refused archive or delete (its `op` sent) belongs to the admin's forms.
  const adminSent =
    typeof body.form.values.op === 'string' ||
    (body.form.errors.length > 0 &&
      body.form.errors.every((e) => e.field === 'reason' || e.field === 'sure'))
  const f: StaffForm = {
    prefix: 'd',
    values:
      Object.keys(body.form.values).length > 0 && !adminSent ? body.form.values : valuesOf(s, d),
    errors: adminSent ? [] : body.form.errors,
    messages: r.errors,
  }
  const refused = f.errors.length > 0
  const pid = vm.patient.id
  const english = `${d.firstEn ?? ''} ${d.lastEn ?? ''}`.trim()
  const emergency = `${d.emFirst ?? ''} ${d.emLast ?? ''}`.trim() || d.emName
  return (
    <section className="stack rec" aria-labelledby="rd-h">
      <h2 id="rd-h">{t.rec.sections.details}</h2>
      <dl className="kv">
        {/* (BA-93) A name the migration split at its last space. */}
        {d.nameCheck === true ? (
          <Fact term={t.rec.name}>
            <bdi>
              {d.first} {d.last}
            </bdi>{' '}
            <span className="tag tag--off">{t.row.nameCheck}</span>
          </Fact>
        ) : null}
        {english === '' ? null : (
          <Fact term={t.rec.nameEn}>
            <bdi lang="en">{english}</bdi>
          </Fact>
        )}
        <Fact term={r.father}>{d.father}</Fact>
        <Fact term={r.nid}>{d.nid === '' ? null : <bdi dir="ltr">{s.digits(d.nid)}</bdi>}</Fact>
        {d.passport === '' ? null : (
          <Fact term={r.passport}>
            <bdi dir="ltr">{d.passport}</bdi>
          </Fact>
        )}
        {d.nationality === '' ? null : <Fact term={r.nationality}>{s.country(d.nationality)}</Fact>}
        <Fact term={r.birth}>{d.birth === null ? null : s.date(d.birth)}</Fact>
        <Fact term={r.sex}>{d.sex === '' ? null : d.sex === 'female' ? r.female : r.male}</Fact>
        <Fact term={r.tel}>{d.tel === null ? null : <Tel phone={d.tel} />}</Fact>
        {d.landline === null ? null : (
          <Fact term={r.landline}>
            <Tel phone={d.landline} />
          </Fact>
        )}
        <Emails vm={vm} body={body} />
        <Fact term={r.address}>
          {[province, d.city, d.address].filter((x) => x !== '').join(t.sep)}
        </Fact>
        {d.postal === '' ? null : (
          <Fact term={r.postal}>
            <bdi dir="ltr">{s.digits(d.postal)}</bdi>
          </Fact>
        )}
        <Fact term={t.rec.emergency}>
          {joined([
            [emergency, d.emRel].filter((x) => x !== '').join(t.sep),
            d.emTel === null ? null : <Tel phone={d.emTel} />,
          ])}
        </Fact>
        <Fact term={r.insurer}>
          {joined([
            d.insurer === '' ? '' : listLabel(d.insurer, config.portal.insurers.basic),
            d.insuranceNo === '' ? null : <bdi dir="ltr">{s.digits(d.insuranceNo)}</bdi>,
          ])}
        </Fact>
        <Fact term={r.supp}>
          {joined([
            d.supp === '' ? '' : listLabel(d.supp, config.portal.insurers.supplementary),
            d.suppNo === '' ? null : <bdi dir="ltr">{s.digits(d.suppNo)}</bdi>,
          ])}
        </Fact>
        <Fact term={t.rec.referral}>
          {d.source === null ? null : (
            <>
              {t.sources[d.source]}
              {d.refName === '' ? null : (
                <>
                  {': '}
                  <bdi>{d.refName}</bdi>
                </>
              )}
            </>
          )}
        </Fact>
        <Fact term={r.lang}>{d.lang === '' ? null : r.langs[d.lang]}</Fact>
        {/* (Q8, BA-110) Given by the patient, never by the staff. */}
        {d.agreement === undefined ? null : (
          <Fact term={t.rec.agreement}>
            {d.agreement === null ? null : s.date(tehranDate(d.agreement.at))}
          </Fact>
        )}
      </dl>
      {body.canEdit ? (
        <div className="btn-row">
          <details className="more rec-edit" open={refused}>
            <summary className="btn btn--line btn--s">{t.rec.edit}</summary>
            <form
              className="form staff-form"
              noValidate
              method="post"
              action={portalPaths.staff.section(lang, pid, 'details')}
            >
              <Csrf value={vm.chrome.csrf} />
              <Summary f={f} />
              <RecordFields f={f} provinces={body.provinces} insurers={body.insurers} />
              <div className="btn-row">
                <button className="btn" type="submit" data-sending={t.sending}>
                  {t.rec.save}
                </button>
                <a className="btn btn--line" href={portalPaths.staff.section(lang, pid, 'details')}>
                  {r.cancel}
                </a>
              </div>
            </form>
          </details>
          {vm.patient.verified ? null : (
            <ActionForm
              action={portalPaths.staff.verify(lang, pid)}
              csrf={vm.chrome.csrf}
              label={t.rec.verify}
              className="btn btn--quiet btn--s"
            />
          )}
        </div>
      ) : null}
    </section>
  )
}

/** R54: the one-time password for one login, behind its button; the tick is required. */
function IssueForm({
  link,
  csrf,
  token,
  refused,
  patient,
}: {
  link: LinkVM
  csrf: string
  token: string
  refused: boolean
  patient: number
}): ReactElement {
  const { t, lang } = useStaff()
  const w = t.rec
  const id = `issue-${String(link.login.id)}`
  // (bug cr-8-sit7-accessibility-3, WCAG 3.3.1) A refused form has its summary, which takes focus.
  const f: StaffForm = {
    prefix: id,
    values: {},
    errors: refused ? [{ field: 'checked', code: 'required' }] : [],
    messages: { checked: { required: w.issueError } },
  }
  return (
    <details className="more issue" open={refused}>
      <summary className="btn btn--quiet btn--s">{w.issue}</summary>
      <form
        className="form issue__form"
        method="post"
        action={portalPaths.staff.loginPassword(lang, link.login.id)}
        noValidate
      >
        <Csrf value={csrf} />
        <input type="hidden" name="form_token" value={token} />
        <Summary f={f} />
        <Notice>
          <p id={`${id}-note`}>{w.issueNote}</p>
        </Notice>
        <div className="field">
          <label className="choice choice--plain">
            <input
              type="checkbox"
              name="checked"
              value="yes"
              id={`${id}-checked`}
              required
              aria-invalid={refused ? true : undefined}
              aria-describedby={refused ? `${id}-checked-e` : undefined}
            />
            <span>{w.issueTick}</span>
          </label>
          {refused ? (
            <p className="error" id={`${id}-checked-e`}>
              <Icon name="stop" />
              {w.issueError}
            </p>
          ) : null}
        </div>
        <div className="btn-row">
          <button
            className="btn btn--s"
            type="submit"
            data-sending={t.sending}
            aria-describedby={`${id}-note`}
          >
            {w.issueDo}
          </button>
          {/* (bug cr-8-sit7-mobile-4) "Cancel", as #issue has: back to the closed section. */}
          <a
            className="btn btn--line btn--s"
            href={portalPaths.staff.section(lang, patient, 'links')}
          >
            {t.record.cancel}
          </a>
        </div>
      </form>
    </details>
  )
}

function LinksSection({ vm, body }: { vm: StaffRecordVM; body: Links }): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const w = t.rec
  const csrf = vm.chrome.csrf
  const action = portalPaths.staff.section(lang, vm.patient.id, 'links')
  const errors = body.form.errors
  const tickRefused = errors.some((e) => e.field === 'checked')
  // (change request issue-password-which-login, openapi 1.13.0) The refused form's login id:
  // only that account's form opens; with none sent, every form does.
  const sentFor = (body.form.values as Record<string, unknown>).login
  const refusedFor = (id: number) =>
    tickRefused && (typeof sentFor !== 'string' || sentFor === '' || sentFor === String(id))
  const f: StaffForm = {
    prefix: 'l',
    values: body.form.values,
    errors: errors.filter((e) => e.field === 'login'),
    // (1.15.0, bug cr-8-sit7-accessibility-4) `invalid`: no patient login has what was typed.
    messages: { login: { required: w.linkError, invalid: w.linkUnknown } },
  }
  const addRefused = f.errors.length > 0 || body.form.problem === 'already_linked'
  const problem = body.form.problem
  return (
    <section className="stack rec" aria-labelledby="rl-h">
      <h2 id="rl-h">{w.linksHeading}</h2>
      {problem === null ? null : (
        <Notice kind="error" role="alert">
          <p>{w.problems[problem]}</p>
        </Notice>
      )}
      {body.links.length === 0 ? (
        <p>{w.noLinks}</p>
      ) : (
        <ul className="entries">
          {body.links.map((l) => (
            <li className="entry" key={l.login.id}>
              <p className="entry__head">
                <b>{l.relationship === 'self' ? w.self : t.record.rels[l.relationship]}</b>
                <span>
                  {w.signInWith} <SignInName value={l.login.signIn} lang={lang} />
                </span>
                {l.login.email === '' || l.login.email === l.login.signIn ? null : (
                  <span>
                    {t.row.email} <bdi dir="ltr">{l.login.email}</bdi>
                  </span>
                )}
                {l.login.status === 'active' ? null : (
                  <span className={l.login.status === 'must_change' ? 'tag' : 'tag tag--bad'}>
                    {w.status[l.login.status]}
                  </span>
                )}
              </p>
              {l.canIssuePassword || body.canEdit ? (
                <div className="entry__act">
                  {l.canIssuePassword ? (
                    <IssueForm
                      link={l}
                      csrf={csrf}
                      token={body.form.token}
                      refused={refusedFor(l.login.id)}
                      patient={vm.patient.id}
                    />
                  ) : null}
                  {body.canEdit ? (
                    <ActionForm
                      action={action}
                      csrf={csrf}
                      label={w.unlink}
                      className="btn btn--quiet btn--s"
                      hidden={{ op: 'remove', login: String(l.login.id) }}
                    />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {body.canEdit ? (
        <div className="stack">
          <details className="more" open={addRefused}>
            <summary className="btn btn--line btn--s">{w.linkAnother}</summary>
            <form className="form" method="post" action={action} noValidate>
              <Csrf value={csrf} />
              <input type="hidden" name="form_token" value={body.form.token} />
              <input type="hidden" name="op" value="add" />
              <Summary f={f} />
              <div className="field">
                <label className="label" htmlFor={fid(f, 'login')}>
                  {w.linkLogin}
                </label>
                <input
                  className="input input--tel"
                  id={fid(f, 'login')}
                  name="login"
                  autoComplete="off"
                  maxLength={254}
                  dir="ltr"
                  required
                  defaultValue={
                    // Only this form's own refusal refills it; a refused password form's
                    // `login` is a login id (issue-password-which-login), not what was typed.
                    addRefused && typeof body.form.values.login === 'string'
                      ? body.form.values.login
                      : ''
                  }
                  aria-invalid={invalid(f, 'login')['aria-invalid']}
                  aria-describedby={['l-login-h', invalid(f, 'login')['aria-describedby']]
                    .filter(Boolean)
                    .join(' ')}
                />
                <p className="hint" id="l-login-h">
                  {w.linkLoginHint}
                </p>
                <FieldErr f={f} field="login" />
              </div>
              <div className="field">
                <label className="label" htmlFor="l-rel">
                  {w.linkRel}
                </label>
                <select className="input" id="l-rel" name="rel" defaultValue="mother">
                  {RELS.map((k) => (
                    <option key={k} value={k}>
                      {t.record.rels[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="btn-row">
                <button className="btn btn--line btn--s" type="submit" data-sending={t.sending}>
                  {w.linkDo}
                </button>
              </div>
            </form>
          </details>
          {body.canGiveOwnLogin ? (
            <div className="stack-s">
              <ActionForm
                action={action}
                csrf={csrf}
                label={w.ownLogin}
                className="btn btn--line btn--s"
                describedBy="l-own-h"
                hidden={{ op: 'own_login', form_token: body.form.token }}
                plain
              />
              <p className="hint" id="l-own-h">
                {w.ownLoginHint}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

export function StaffRecordPage({
  vm,
  ctx,
}: {
  vm: StaffRecordVM
  /** The areas, for a visit's reason (bug cr-8-sit10-mobile-7). */
  ctx?: StaffCtx
}): ReactElement {
  const body = vm.body
  return (
    <StaffFrame chrome={vm.chrome} tab="patients">
      <RecordHead p={vm.patient} />
      {/* (cr-9-T4, DS-64) an archived record says so in its head, with restore for the admin */}
      <RecordArchived
        vm={vm}
        form={body.section === 'details' ? body.form : { values: {}, errors: [] }}
      />
      <Sections vm={vm} />
      {body.section === 'details' ? (
        <>
          <DetailsSection vm={vm} body={body} />
          {/* (cr-8-T40 part 2, R64, BA-56) the admin's archive, restore and delete */}
          <RecordAdminForms vm={vm} form={body.form} />
          {/* (cr-8-T43, S48, R81) an assistant asks the admin to delete or merge it */}
          <RecordRaiseForms vm={vm} />
        </>
      ) : body.section === 'links' ? (
        <LinksSection vm={vm} body={body} />
      ) : body.section === 'care' ? (
        <CareSection vm={vm} body={body} />
      ) : body.section === 'private' ? (
        <PrivateSection vm={vm} body={body} />
      ) : body.section === 'messages' ? (
        <MessagesSection vm={vm} body={body} />
      ) : body.section === 'talk' ? (
        <TalkSection vm={vm} body={body} />
      ) : body.section === 'visits' ? (
        <VisitsSection vm={vm} body={body} ctx={ctx} />
      ) : (
        <PathSection vm={vm} body={body} />
      )}
    </StaffFrame>
  )
}
