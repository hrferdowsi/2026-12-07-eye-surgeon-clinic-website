// (cr-11-T55) Deleting a patient's information (S72; DS-111 as amended by B-7, R103, BA-104, MK-66;
// admin.fa.html#delete): what goes and what is locked, side by side, exact about each login; how
// the patient asked, the tick, the typed number, and the button. Then the locked records (contract
// `sealed`): the list and one record, read only. They are not drawn: the list is the found list's
// rows and the record is the record's own sections. Every control is a form or a link and works
// without script.
import {
  nameFor,
  portalPaths,
  tehranDate,
  type AdminEraseVM,
  type AdminSealedRecordVM,
  type AdminSealedVM,
  type AuthorVM,
  type FieldName,
  type LinkedRecordVM,
  type RecordSection,
  type StaffRecordVM,
} from '@clinic/shared/core'
import { Fragment, type ReactElement } from 'react'
import { Icon } from '../../components/icons.js'
import { BackLink, PatientNo, SignInName } from '../../components/portal-chrome.js'
import { eraseDict, type EraseDict, type StayKey } from '../../i18n/admin-erase.js'
import { notesDict } from '../../i18n/notes.js'
import { visitsDict } from '../../i18n/visits.js'
import { cardRel } from '../portal/patient.js'
import {
  Csrf,
  FieldErr,
  Notice,
  StaffFrame,
  Summary,
  fid,
  invalid,
  val,
  type StaffCtx,
  type StaffForm,
} from '../staff/parts.js'
import { Head, Text, authorName } from '../staff/record-notes.js'
import { checkupName } from '../staff/record-path.js'
import { VisitsSection } from '../staff/record-visits.js'
import { StaffViewProvider, useStaff, type StaffView } from '../staff/view.js'
import { AdminNav } from './admin.js'
import { TypedLine } from './names.js'

const ASKED = ['portal', 'phone', 'desk'] as const
/** What the record holds, in the design's order (DS-111, 2026-12-31). */
const STAYS: readonly StayKey[] = [
  'visits',
  'notes',
  'messages',
  'pathway',
  'followUps',
  'payments',
]
/** (cr-11-sit6-functional-04) They stay as rows that name nobody, also when nothing is locked. */
const ROWS: readonly StayKey[] = ['visits', 'payments']
/** The drawn lines of "will be deleted": the ways to reach the patient, the numbers, the rest. */
const LINES: readonly (readonly string[])[] = [
  ['first', 'last', 'first_en', 'last_en', 'father', 'birth', 'sex'],
  ['tel', 'landline', 'email', 'province', 'city', 'address', 'postal'],
  ['nid', 'passport', 'nationality', 'insurer', 'insurance_no', 'supp', 'supp_no'],
  ['em_first', 'em_last', 'em_name', 'em_rel', 'em_tel', 'ref_name', 'lang'],
]

/** "a, b and c" in the page's language. */
const listed = (s: StaffView, items: readonly string[]): string =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(s.lang === 'fa' ? '، ' : ', ')}${s.lang === 'fa' ? ' و ' : ' and '}${items.at(-1) ?? ''}`
const capital = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** The page of a record whose information was deleted meanwhile (409): nothing is left to do. */
function Already({ vm, w }: { vm: AdminEraseVM; w: EraseDict }): ReactElement {
  const s = useStaff()
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.staff.adminRequests(s.lang)}>{w.back}</BackLink>
        <h1>{w.title}</h1>
        <Notice kind="error" role="alert" focus>
          <p>{w.already(s.digits(vm.patient.number))}</p>
        </Notice>
      </div>
    </StaffFrame>
  )
}

/** Tick and typed number: the same two on the deletion and on a locked record's. */
function TypedNumber({ f, w }: { f: StaffForm; w: EraseDict }): ReactElement {
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, 'patient_no')}>
        {w.number}
      </label>
      <input
        className="input input--tel input--short"
        id={fid(f, 'patient_no')}
        name="patient_no"
        inputMode="numeric"
        autoComplete="off"
        maxLength={12}
        required
        defaultValue={val(f, 'patient_no')}
        {...invalid(f, 'patient_no')}
      />
      <FieldErr f={f} field="patient_no" />
    </div>
  )
}

function Tick({
  f,
  field,
  label,
}: {
  f: StaffForm
  field: FieldName
  label: string
}): ReactElement {
  const e = invalid(f, field)
  return (
    <div className="field" id={fid(f, field)} tabIndex={e['aria-invalid'] ? -1 : undefined}>
      <label className="choice choice--plain">
        <input
          type="checkbox"
          name={field}
          value="yes"
          required
          defaultChecked={val(f, field) === 'yes'}
          {...e}
        />
        <span>{label}</span>
      </label>
      <FieldErr f={f} field={field} />
    </div>
  )
}

/** What a login that stays opens from now on: the records by name, each with whose it is; without
 *  their names (a server before contract 1.27.11), that it no longer opens this one. */
function StillOpens({ opens, w }: { opens: LinkedRecordVM[]; w: EraseDict }): ReactElement {
  const s = useStaff()
  if (opens.length === 0) return <>{w.loginOther}</>
  const words = opens.length === 1 ? w.opens.one : w.opens.more
  const comma = s.lang === 'fa' ? '، ' : ', '
  const and = s.lang === 'fa' ? ' و ' : ' and '
  return (
    <>
      {words.before}{' '}
      {opens.map((o, i) => (
        <Fragment key={o.id}>
          {i === 0 ? '' : i === opens.length - 1 ? and : comma}
          <bdi>{nameFor(s.lang, o)}</bdi> ({w.rels[cardRel(o.relationship)]})
        </Fragment>
      ))}{' '}
      {words.after}
    </>
  )
}

/** S72: what goes, what stays, and the one form that does it. */
export function AdminErasePage({ vm }: { vm: AdminEraseVM }): ReactElement {
  const s = useStaff()
  const w = eraseDict(s.lang)
  if (vm.form.problem === 'already') return <Already vm={vm} w={w} />
  const back = portalPaths.staff.adminRequests(s.lang)
  const changed = vm.form.problem === 'changed'
  const f: StaffForm = {
    prefix: 'er',
    // (cr-11-sit4-pen-04) the tick was made for what the page showed before: it is made again
    values: changed ? { ...vm.form.values, checked: '' } : vm.form.values,
    errors: vm.form.errors,
    messages: w.errors,
  }
  const { fields, upcoming, requests, logins } = vm.goes
  const lines = LINES.map((line) => [
    ...new Set(line.flatMap((x) => (fields.includes(x as never) ? [w.fields[x] ?? x] : []))),
  ]).filter((x) => x.length > 0)
  const sealed = vm.scope === 'sealed'
  // A count the server does not send (a contract before 1.27.13) draws nothing.
  const many = (k: StayKey) => vm.stays[k] ?? 0
  const held = STAYS.filter((k) => many(k) > 0)
  const count = (k: StayKey) => w.counts[k](s.n(many(k)), many(k) > 1)
  const line = (keys: readonly StayKey[]) =>
    keys.length === 0 ? null : capital(keys.map(count).join(s.lang === 'fa' ? '، ' : ', '))
  const rows = held.filter((k) => ROWS.includes(k))
  const goesToo = held.filter((k) => !ROWS.includes(k))
  const locked = sealed ? line(held) : null
  const medical = sealed ? null : line(goesToo)
  const keptLogins = logins.filter((l) => !l.deleted)
  const r = vm.request
  const byPatient = r !== null && 'patient' in r.raisedBy.login
  const asked = val(f, 'asked_by', byPatient ? 'portal' : '')
  const askedErr = f.errors.some((e) => e.field === 'asked_by')
  const requestErr = f.errors.some((e) => e.field === 'request')
  const sentAlso = f.values.also
  const also = typeof sentAlso === 'string' ? [sentAlso] : (sentAlso ?? [])
  const on = r === null ? '' : s.date(tehranDate(r.at))
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={back}>{w.back}</BackLink>
        <h1>{w.heading(nameFor(s.lang, vm.patient))}</h1>
        <TypedLine person={vm.patient} />
        {changed ? (
          <Notice kind="error" role="alert" focus>
            <p>{w.changed}</p>
          </Notice>
        ) : null}
        {r === null && held.length === 0 && !sealed ? null : (
          <p className="narrow">
            {r === null ? null : (
              <>
                {byPatient ? w.byPatient(on) : w.byStaff(r.raisedBy.login.name, on)}{' '}
                {r.reason === '' ? null : <bdi dir="auto">{w.quoted(r.reason)}</bdi>}{' '}
              </>
            )}
            {held.length === 0 ? null : `${w.has(listed(s, held.slice(0, 2).map(count)))} `}
            {sealed ? w.medicalStays : null}
          </p>
        )}
      </div>
      <div className="twolists">
        <section className="twolists--gone" aria-labelledby="er-g">
          <h2 id="er-g">{w.gone}</h2>
          <ul>
            {lines.map((x) => (
              <li key={x[0]}>{capital(listed(s, x))}</li>
            ))}
            {/* (cr-11-sit4-functional-04) nothing is locked: the medical part goes too */}
            {medical === null ? null : <li>{medical}</li>}
            {upcoming.length === 0 ? null : (
              <li>
                {w.upcoming(
                  s.n(upcoming.length),
                  upcoming.map((x) => s.when(x.startsAt)).join(s.lang === 'fa' ? '؛ ' : '; '),
                  upcoming.length > 1,
                )}
              </li>
            )}
            {logins.map((l) => {
              const words = l.deleted ? w.login : w.link
              return (
                <li key={l.signIn}>
                  {words.before} <SignInName value={l.signIn} lang={s.lang} /> {words.after}
                </li>
              )
            })}
            {requests === 0 ? null : <li>{w.requests(s.n(requests), requests > 1)}</li>}
            <li>{w.texts}</li>
          </ul>
        </section>
        <section aria-labelledby={sealed ? 'er-k' : 'er-s'}>
          {sealed ? (
            <>
              <h2 id="er-k">{w.locked}</h2>
              <ul>
                <li>{w.identity}</li>
                {locked === null ? null : <li>{locked}</li>}
              </ul>
            </>
          ) : null}
          {sealed && keptLogins.length === 0 ? null : <h2 id="er-s">{w.stays}</h2>}
          {keptLogins.length === 0 && (sealed || rows.length === 0) ? null : (
            <ul>
              {sealed || rows.length === 0 ? null : (
                <li>
                  {w.rowsStay(
                    listed(s, rows.map(count)),
                    rows.reduce((n, k) => n + many(k), 0) > 1,
                  )}
                </li>
              )}
              {keptLogins.map((l) => (
                <Fragment key={l.signIn}>
                  <li>
                    {w.loginStays} <SignInName value={l.signIn} lang={s.lang} />.{' '}
                    {l.own === true ? w.ownLogin : <StillOpens opens={l.opens ?? []} w={w} />}
                  </li>
                  {/* the record was the login's own: what it opens stands in a line of its own */}
                  {l.own === true ? (
                    <li>
                      <StillOpens opens={l.opens ?? []} w={w} />
                    </li>
                  ) : null}
                </Fragment>
              ))}
            </ul>
          )}
          <p className="small soft">{w.always}</p>
          {medical === null ? null : <p className="small soft">{w.figures}</p>}
        </section>
      </div>
      <form
        className="form"
        method="post"
        // the answer's notice takes the focus (session.js)
        action={`${portalPaths.admin.erase(s.lang, vm.patient.id)}#done`}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        {/* (cr-11-sit4-pen-04) what this page listed, so that a changed record is not deleted */}
        {vm.shown === undefined ? null : <input type="hidden" name="shown" value={vm.shown} />}
        {/* a request that was refused is not sent again */}
        {r === null || requestErr ? null : (
          <input type="hidden" name="request" value={String(r.id)} />
        )}
        <Summary f={f} />
        {requestErr ? (
          <p className="error" id={fid(f, 'request')} tabIndex={-1}>
            <Icon name="stop" />
            {w.errors.request?.invalid}
          </p>
        ) : null}
        {vm.also.length === 0 ? null : (
          <fieldset className="field" aria-describedby="er-also-h">
            <legend className="label">{w.also}</legend>
            <p className="hint" id="er-also-h">
              {w.alsoHint}
            </p>
            <div className="choices">
              {vm.also.map((x) => (
                <label className="choice" key={x.value}>
                  <input
                    type="checkbox"
                    name="also"
                    value={x.value}
                    defaultChecked={also.includes(x.value)}
                  />
                  <bdi>{w.alsoKinds[x.kind](nameFor(s.lang, x.name), s.when(x.at))}</bdi>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset
          className="field"
          id={fid(f, 'asked_by')}
          tabIndex={askedErr ? -1 : undefined}
          aria-describedby={askedErr ? `${fid(f, 'asked_by')}-e` : undefined}
        >
          <legend className="label">{w.asked}</legend>
          <div className="choices choices--row">
            {ASKED.map((k) => (
              <label className="choice" key={k}>
                {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
                <input
                  type="radio"
                  name="asked_by"
                  value={k}
                  required
                  defaultChecked={asked === k}
                  aria-invalid={askedErr ? true : undefined}
                />
                {w.askedBy[k]}
              </label>
            ))}
          </div>
          <FieldErr f={f} field="asked_by" />
        </fieldset>
        <Tick f={f} field="checked" label={w.checked} />
        <TypedNumber f={f} w={w} />
        <div className="btn-row">
          <button
            className="btn btn--danger"
            type="submit"
            data-sending={s.t.sending}
            aria-describedby="er-undo"
          >
            <Icon name="bin" />
            {w.confirm}
          </button>
          <a className="btn btn--line" href={back}>
            {w.cancel}
          </a>
        </div>
        <p className="small" id="er-undo">
          {w.undo} {logins.some((l) => l.deleted) ? w.tellGone : w.tell}
        </p>
      </form>
    </StaffFrame>
  )
}

/** The locked records, newest first, each a link to its page. */
export function AdminSealedPage({ vm }: { vm: AdminSealedVM }): ReactElement {
  const s = useStaff()
  const w = eraseDict(s.lang).sealed
  const pageLink = (n: number, label: string) => (
    <a
      className="btn btn--line btn--s"
      href={n === 1 ? portalPaths.admin.sealed(s.lang) : portalPaths.admin.sealedPage(s.lang, n)}
    >
      {label}
    </a>
  )
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <AdminNav at="other" />
        <h1>{w.title}</h1>
        <p className="narrow">{w.intro}</p>
        {vm.rows.length === 0 ? (
          <p className="soft">{w.none}</p>
        ) : (
          <ol className="entries">
            {vm.rows.map((r) => (
              <li className="entry" key={r.id}>
                <p className="entry__head">
                  <a href={portalPaths.admin.sealedRecord(s.lang, r.id)}>
                    <bdi>{nameFor(s.lang, r)}</bdi>
                    {s.lang === 'fa' ? '، ' : ', '}
                    <PatientNo value={r.number} lang={s.lang} />
                  </a>
                  <span>{w.on(s.date(tehranDate(r.sealedAt)))}</span>
                </p>
              </li>
            ))}
          </ol>
        )}
        {vm.pages <= 1 ? null : (
          <nav className="btn-row" aria-label={w.pager}>
            {vm.page > 1 ? pageLink(vm.page - 1, w.prev) : null}
            <span className="small">{w.page(s.n(vm.page), s.n(vm.pages))}</span>
            {vm.page < vm.pages ? pageLink(vm.page + 1, w.next) : null}
          </nav>
        )}
      </div>
    </StaffFrame>
  )
}

/** One locked record. (DS-194 b, cr-11-T171) It is kept for years, so every date on its page carries
 *  the year, in the parts it shares with a live record too. */
export function AdminSealedRecordPage(props: {
  ctx: StaffCtx
  vm: AdminSealedRecordVM
}): ReactElement {
  const s = useStaff()
  const dated: StaffView = {
    ...s,
    when: (at) => s.t.when(s.dayWithYear(tehranDate(at)), s.time(at)),
    dayOf: s.dayWithYear,
    shortDay: (at) => s.date(tehranDate(at)),
  }
  return (
    <StaffViewProvider value={dated}>
      <SealedRecord {...props} />
    </StaffViewProvider>
  )
}

/** Read only: who it was, then the record's sections, one after another. */
function SealedRecord({ ctx, vm }: { ctx: StaffCtx; vm: AdminSealedRecordVM }): ReactElement {
  const s = useStaff()
  const words = eraseDict(s.lang)
  const w = words.sealed
  const notes = notesDict(s.lang)
  const visitWords = visitsDict(s.lang)
  const path = visitWords.path
  const followUps = vm.followUps ?? []
  const sep = s.lang === 'fa' ? '، ' : ', '
  const me = s.portal?.me.name ?? null
  const headingOf = (key: string) =>
    s.config.portal.note_headings.find((h) => h.key === key)?.[s.lang] ?? key
  const hospital = (k: string | null) =>
    k === null ? '' : (s.config.portal.hospitals.find((h) => h.key === k)?.[s.lang] ?? k)
  const who = (a: AuthorVM) => <bdi>{authorName(notes, a, me)}</bdi>
  const f: StaffForm = {
    prefix: 'se',
    values: vm.form.values,
    errors: vm.form.errors,
    messages: words.errors,
  }
  // The visits' section reads only the csrf of the record's page, and only for its forms, which
  // a locked record never has (`can` is false on every visit).
  const record = { chrome: vm.chrome } as StaffRecordVM
  const visits: Extract<RecordSection, { section: 'visits' }> = {
    section: 'visits',
    visits: vm.visits,
    form: { token: '', values: {}, errors: [], problem: null },
  }
  return (
    <StaffFrame chrome={vm.chrome} tab="admin">
      <div className="stack">
        <BackLink href={portalPaths.admin.sealed(s.lang)}>{w.back}</BackLink>
        <h1>
          <bdi>{nameFor(s.lang, vm.person)}</bdi>{' '}
          <span className="tag tag--off">
            <Icon name="lock" />
            {w.heading}
          </span>
        </h1>
        <TypedLine person={vm.person} />
        <p className="narrow">
          {w.on(s.date(tehranDate(vm.sealedAt)))}. {w.readOnly}
        </p>
        <dl className="kv">
          <dt>{w.number}</dt>
          <dd>
            <PatientNo value={vm.person.number} lang={s.lang} />
          </dd>
          {vm.father === '' ? null : (
            <>
              <dt>{w.father}</dt>
              <dd>
                <bdi>{vm.father}</bdi>
              </dd>
            </>
          )}
          {vm.birth === null ? null : (
            <>
              <dt>{w.birth}</dt>
              <dd>{s.date(vm.birth)}</dd>
            </>
          )}
          {vm.sex === '' ? null : (
            <>
              <dt>{w.sex}</dt>
              <dd>{s.t.record[vm.sex]}</dd>
            </>
          )}
        </dl>
      </div>
      <VisitsSection vm={record} body={visits} ctx={ctx} />
      <section className="stack" aria-labelledby="se-n">
        <h2 id="se-n">{w.notes}</h2>
        {vm.notes.length === 0 ? (
          <p className="soft">{w.noNotes}</p>
        ) : (
          <ol className="entries">
            {vm.notes.map((e) => (
              <li className={e.withdrawn ? 'entry entry--gone' : 'entry'} key={e.id}>
                <Head>
                  {e.withdrawn ? <span className="tag tag--off">{notes.withdrawn}</span> : null}
                  {e.heading === '' ? null : <span className="tag">{headingOf(e.heading)}</span>}
                  <b>{who(e.author)}</b>
                  <span>{s.when(e.at)}</span>
                  {e.edited ? <span>{notes.edited}</span> : null}
                </Head>
                <Text text={e.text} withdrawn={e.withdrawn} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="stack" aria-labelledby="se-m">
        <h2 id="se-m">{w.messages}</h2>
        {vm.messages.length === 0 ? (
          <p className="soft">{w.noMessages}</p>
        ) : (
          <ol className="entries">
            {vm.messages.map((m) => (
              <li
                className={
                  m.withdrawn ? 'entry entry--gone' : m.fromPatient ? 'entry' : 'entry entry--mine'
                }
                key={m.id}
              >
                <Head>
                  {m.withdrawn ? <span className="tag tag--off">{notes.withdrawn}</span> : null}
                  <b>
                    {who(m.author)} ({m.fromPatient ? notes.talk.patient : notes.talk.office})
                  </b>
                  <span>{s.when(m.at)}</span>
                  {m.edited ? <span>{notes.edited}</span> : null}
                </Head>
                <Text text={m.text} withdrawn={m.withdrawn} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="stack" aria-labelledby="se-s">
        <h2 id="se-s">{w.staff}</h2>
        {vm.staffMessages.length === 0 ? (
          <p className="soft">{w.noStaff}</p>
        ) : (
          <ol className="entries">
            {vm.staffMessages.map((m) => (
              <li className={m.withdrawn ? 'entry entry--gone' : 'entry'} key={m.id}>
                <Head>
                  {m.withdrawn ? <span className="tag tag--off">{notes.withdrawn}</span> : null}
                  <b>
                    <bdi>
                      {notes.messages.fromTo(
                        authorName(notes, m.author, me),
                        m.to === null
                          ? notes.messages.all
                          : m.to.name === me
                            ? notes.you
                            : m.to.name,
                      )}
                    </bdi>
                  </b>
                  <span>{s.when(m.at)}</span>
                  {m.edited ? <span>{notes.edited}</span> : null}
                </Head>
                <Text text={m.text} withdrawn={m.withdrawn} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="stack" aria-labelledby="se-p">
        <h2 id="se-p">{w.pathway}</h2>
        {vm.pathway.length === 0 ? (
          <p className="soft">{w.noPathway}</p>
        ) : (
          <ol className="entries">
            {vm.pathway.map((e, i) => (
              <li className="entry" key={`${e.at}-${String(i)}`}>
                <Head>
                  <b>{e.stage === 'none' ? path.notOn : s.t.patients.stages[e.stage]}</b>
                  <span>{s.when(e.at)}</span>
                  <span>{who(e.by)}</span>
                </Head>
                {e.surgeryDate === null && e.place === null && e.procedure === '' ? null : (
                  <p className="small">
                    <bdi>
                      {[
                        e.surgeryDate === null ? '' : s.dayWithYear(e.surgeryDate),
                        hospital(e.place),
                        e.procedure,
                      ]
                        .filter((x) => x !== '')
                        .join(sep)}
                    </bdi>
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        {/* (DS-194 c, contract Q11 g) with the doctor's words; none is due or can be booked */}
        {followUps.length === 0 ? null : (
          <>
            <h3>{w.followUps}</h3>
            <ol className="entries">
              {followUps.map((x, i) => (
                <li className="entry" key={`${x.dueOn}-${String(i)}`}>
                  <Head>
                    <b>{s.dayWithYear(x.dueOn)}</b>
                    <span>{checkupName(s, visitWords, x, false)}</span>
                  </Head>
                  {x.note === '' ? null : <Text text={x.note} withdrawn={false} />}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
      {vm.mayDelete ? (
        <section className="stack" aria-labelledby="se-d">
          <h2 id="se-d">{w.erase}</h2>
          <form
            className="form"
            method="post"
            action={`${portalPaths.admin.sealedRecord(s.lang, vm.person.id)}#done`}
            noValidate
            aria-labelledby="se-d"
          >
            <Csrf value={vm.chrome.csrf} />
            <Summary f={f} />
            <p>{w.eraseText}</p>
            <Tick f={f} field="sure" label={w.sure} />
            <TypedNumber f={f} w={words} />
            <div className="btn-row">
              <button
                className="btn btn--danger"
                type="submit"
                data-sending={s.t.sending}
                aria-describedby="se-undo"
              >
                {words.confirm}
              </button>
            </div>
            <p className="small" id="se-undo">
              {words.undo}
            </p>
          </form>
        </section>
      ) : null}
    </StaffFrame>
  )
}
