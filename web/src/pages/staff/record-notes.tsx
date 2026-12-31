// (cr-8-T35) The record's four writing sections (F15; S49 to S52; DS-73 to DS-75; R73 to R78;
// mockups/staff.fa.html #rec-care, #rec-private, #rec-msgs, #rec-talk): care team notes, private
// notes, messages to colleagues and the conversation with the patient with what the patient sees.
// Each section is separate, with its own "who sees this" line above its box, joined to it with
// aria-describedby (DS-73). Each entry has its author and time, "Edited", a withdrawn one struck
// through with the word, a shared one marked (DS-74); its controls are only those `can` allows
// (R75, R78). Every control is a POST form or a link and works without script; a refused form
// comes back with its summary (which takes focus) and its error beside the box.
import {
  jalaliOf,
  portalPaths,
  tehranDate,
  type AuthorVM,
  type FieldError,
  type RecordSection,
  type StaffRecordVM,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { messagesDict } from '../../i18n/messages.js'
import { notesDict, type NotesDict } from '../../i18n/notes.js'
import { ActionForm, Csrf, Notice, Summary, type StaffForm } from './parts.js'
import { useStaff, type StaffView } from './view.js'

type Care = Extract<RecordSection, { section: 'care' }>
type Private = Extract<RecordSection, { section: 'private' }>
type Messages = Extract<RecordSection, { section: 'messages' }>
type Talk = Extract<RecordSection, { section: 'talk' }>

const TEXT_MAX = 4000

/** An author as staff read them: "You", the name, or the acting admin for the name (R75). */
export function authorName(w: NotesDict, a: AuthorVM, me: string | null): string {
  const name = a.login.name
  if (a.actingAdmin !== null) return w.actingFor(a.actingAdmin.name, name)
  return me !== null && name === me ? w.you : name
}

/** The form state of a section as the staff form parts read it. */
export function formOf(
  w: NotesDict,
  prefix: string,
  form: { values: StaffForm['values']; errors: readonly FieldError[] },
): StaffForm {
  return {
    prefix,
    values: form.values,
    errors: form.errors,
    messages: {
      text: { required: w.text.required, too_long: w.text.too_long },
      to: { required: w.to.required, invalid: w.to.required },
      heading: { invalid: w.text.required },
    },
  }
}

/** (1.17.0, bug cr-8-sit9-accessibility-2) A refused edit comes back with `form.values.edit`, the
 *  entry's id: its errors and typed text belong to that entry's edit form, and the new-entry box
 *  stays clean. Returns the new box's form and, for the entry being edited, its own form. */
export function splitEdit(
  w: NotesDict,
  prefix: string,
  form: { values: StaffForm['values']; errors: readonly FieldError[] },
): { box: StaffForm; editOf: (id: number) => StaffForm | undefined } {
  // (change request field-names-booking-edit) `edit` is a FieldName since 1.18.0.
  const raw = form.values.edit
  const edit = typeof raw === 'string' && raw !== '' ? raw : null
  return {
    box: formOf(w, prefix, edit === null ? form : { values: {}, errors: [] }),
    editOf: (id) => (String(id) === edit ? formOf(w, `${prefix}-${String(id)}`, form) : undefined),
  }
}

/** The writing box with its "who sees this" line above it (DS-73) and its length. */
export function Box({
  f,
  label,
  sees,
  lock = false,
  extra,
  focus = false,
}: {
  f: StaffForm
  label: string
  sees: string
  lock?: boolean
  extra?: string
  /** (cr-11-T91) The first wrong field of a form without a summary takes focus. */
  focus?: boolean
}): ReactElement {
  const { n } = useStaff()
  const w = notesDict(useStaff().lang)
  const id = `${f.prefix}-text`
  const e = f.errors.find((x) => x.field === 'text')
  const typed = f.values.text
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <p className="sees" id={`${f.prefix}-sees`}>
        <Icon name={lock ? 'lock' : 'user'} />
        {sees}
      </p>
      <textarea
        className="input"
        id={id}
        name="text"
        maxLength={TEXT_MAX}
        required
        defaultValue={typeof typed === 'string' ? typed : ''}
        data-focus={focus ? 'field' : undefined}
        aria-invalid={e === undefined ? undefined : true}
        aria-describedby={[
          `${f.prefix}-sees`,
          `${f.prefix}-c`,
          extra,
          e === undefined ? undefined : `${id}-e`,
        ]
          .filter(Boolean)
          .join(' ')}
      />
      <p className="counter" id={`${f.prefix}-c`}>
        {w.max(n(TEXT_MAX))}
      </p>
      {e === undefined ? null : (
        <p className="error" id={`${id}-e`}>
          <Icon name="stop" />
          {f.messages.text?.[e.code] ?? w.text.required}
        </p>
      )}
    </div>
  )
}

/** An entry's controls (R75, R78): only those the session may use. */
export function Controls({
  id,
  text,
  can,
  edit,
  withdraw,
  share,
  versions,
  sees,
  f,
  from,
}: {
  id: string
  text: string
  can: { edit: boolean; withdraw: boolean; share?: boolean; versions: boolean }
  edit: string
  withdraw: string
  share?: { action: string; shared: boolean }
  versions: string
  sees: string
  /** The refused edit of this entry (bug cr-8-sit9-accessibility-2): opens with its error. */
  f?: StaffForm | undefined
  /** (1.27.7) Sent with the edit and the withdrawal: the answer goes back to that page. */
  from?: 'messages'
}): ReactElement | null {
  const s = useStaff()
  const w = notesDict(s.lang)
  const csrf = s.portal?.csrf ?? ''
  if (!can.edit && !can.withdraw && can.share !== true && !can.versions) return null
  const e = f?.errors.find((x) => x.field === 'text')
  const typed = f?.values.text
  const boxId = `${id}-text`
  return (
    <div className="entry__act">
      {can.edit ? (
        <details className="more" open={f === undefined ? undefined : true}>
          <summary className="btn btn--quiet btn--s">{w.edit}</summary>
          <form className="form" method="post" action={edit} noValidate>
            <Csrf value={csrf} />
            {from === undefined ? null : <input type="hidden" name="from" value={from} />}
            {f === undefined ? null : <Summary f={f} />}
            <div className="field">
              <label className="label" htmlFor={boxId}>
                {w.edit}
              </label>
              <textarea
                className="input"
                id={boxId}
                name="text"
                maxLength={TEXT_MAX}
                required
                defaultValue={typeof typed === 'string' ? typed : text}
                aria-invalid={e === undefined ? undefined : true}
                aria-describedby={e === undefined ? sees : `${sees} ${boxId}-e`}
              />
              {e === undefined || f === undefined ? null : (
                <p className="error" id={`${boxId}-e`}>
                  <Icon name="stop" />
                  {f.messages.text?.[e.code] ?? w.text.required}
                </p>
              )}
            </div>
            <div className="btn-row">
              <button className="btn btn--s" type="submit" data-sending={s.t.sending}>
                {w.editSave}
              </button>
            </div>
          </form>
        </details>
      ) : null}
      {can.withdraw ? (
        <ActionForm
          action={withdraw}
          csrf={csrf}
          label={w.withdraw}
          className="btn btn--quiet btn--s"
          {...(from === undefined ? {} : { hidden: { from } })}
        />
      ) : null}
      {can.share === true && share !== undefined ? (
        <ActionForm
          action={share.action}
          csrf={csrf}
          label={share.shared ? w.unshare : w.share}
          className="btn btn--quiet btn--s"
        />
      ) : null}
      {can.versions ? (
        <a className="btn btn--quiet btn--s" href={versions}>
          {w.versions}
        </a>
      ) : null}
    </div>
  )
}

/** One entry's text: a withdrawn one struck through, with the word in its head (DS-74). */
export function Text({ text, withdrawn }: { text: string; withdrawn: boolean }): ReactElement {
  return (
    <p>
      <bdi dir="auto">{withdrawn ? <s>{text}</s> : text}</bdi>
    </p>
  )
}

export function Head({ children }: { children: ReactNode }): ReactElement {
  return <p className="entry__head">{children}</p>
}

function problemOf(w: NotesDict, problem: 'withdrawn' | null): ReactElement | null {
  return problem === null ? null : (
    <Notice kind="error" role="alert">
      <p>{w.problems[problem]}</p>
    </Notice>
  )
}

/** S49, R73, DS-73, DS-74: care team notes, newest first, with a heading each. */
export function CareSection({ vm, body }: { vm: StaffRecordVM; body: Care }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const { box: f, editOf } = splitEdit(w, 'cn', body.form)
  const headingOf = (key: string) =>
    s.config.portal.note_headings.find((h) => h.key === key)?.[lang] ?? key
  const sent = typeof body.form.values.heading === 'string' ? body.form.values.heading : ''
  const me = s.portal?.me.name ?? null
  return (
    <>
      {problemOf(w, body.form.problem)}
      <form
        className="write"
        method="post"
        action={`${portalPaths.staff.section(lang, vm.patient.id, 'care')}#done`}
        noValidate
        aria-labelledby="cn-new"
      >
        <Csrf value={vm.chrome.csrf} />
        <h2 id="cn-new">{w.care.new}</h2>
        <Summary f={f} />
        <div className="field field--narrow">
          <label className="label" htmlFor="cn-heading">
            {w.heading}
          </label>
          <select className="input" id="cn-heading" name="heading" defaultValue={sent}>
            <option value="">{w.noHeading}</option>
            {body.headings.map((k) => (
              <option key={k} value={k}>
                {headingOf(k)}
              </option>
            ))}
          </select>
        </div>
        <Box f={f} label={w.care.label} sees={w.care.sees} />
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={s.t.sending}>
            {w.care.save}
          </button>
        </div>
      </form>
      <section className="stack" aria-labelledby="cn-h">
        <h2 id="cn-h">{w.care.list}</h2>
        {body.entries.length === 0 ? (
          <p className="soft">{w.care.none}</p>
        ) : (
          <ol className="entries">
            {body.entries.map((e) => (
              <li className={e.withdrawn ? 'entry entry--gone' : 'entry'} key={e.id}>
                <Head>
                  {e.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
                  {e.heading === '' ? null : (
                    <span className={e.heading === 'allergies' ? 'tag tag--bad' : 'tag'}>
                      {headingOf(e.heading)}
                    </span>
                  )}
                  <b>
                    <bdi>{authorName(w, e.author, me)}</bdi>
                  </b>
                  <span>{s.when(e.at)}</span>
                  {e.edited ? <span>{w.edited}</span> : null}
                  {e.shared && !e.withdrawn ? (
                    <span className="tag tag--held">{w.sharedTag}</span>
                  ) : null}
                </Head>
                <Text text={e.text} withdrawn={e.withdrawn} />
                {e.withdrawn ? null : (
                  <Controls
                    id={`cn-${String(e.id)}`}
                    text={e.text}
                    can={e.can}
                    edit={portalPaths.staff.note(lang, e.id, 'edit')}
                    withdraw={portalPaths.staff.note(lang, e.id, 'withdraw')}
                    share={{
                      action: portalPaths.staff.note(lang, e.id, e.shared ? 'unshare' : 'share'),
                      shared: e.shared,
                    }}
                    versions={portalPaths.staff.noteVersions(lang, e.id)}
                    sees="cn-sees"
                    f={editOf(e.id)}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  )
}

/** S50, R74, BA-67: the session's own private notes (every author's for the admin). */
export function PrivateSection({ vm, body }: { vm: StaffRecordVM; body: Private }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const { box: f, editOf } = splitEdit(w, 'pn', body.form)
  const admin = s.portal?.me.role === 'admin'
  const me = s.portal?.me.name ?? null
  return (
    <>
      {problemOf(w, body.form.problem)}
      <form
        className="write"
        method="post"
        action={`${portalPaths.staff.section(lang, vm.patient.id, 'private')}#done`}
        noValidate
      >
        <Csrf value={vm.chrome.csrf} />
        <Summary f={f} />
        <Box f={f} label={w.private.label} sees={w.private.sees} lock />
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={s.t.sending}>
            {w.private.save}
          </button>
        </div>
      </form>
      <section className="stack" aria-labelledby="pn-h">
        <h2 id="pn-h">{admin ? w.private.listAdmin : w.private.list}</h2>
        {body.entries.length === 0 ? (
          <p className="soft">{w.private.none}</p>
        ) : (
          <ol className="entries">
            {body.entries.map((e) => (
              <li className={e.withdrawn ? 'entry entry--gone' : 'entry'} key={e.id}>
                <Head>
                  {e.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
                  <b>
                    <bdi>{admin ? authorName(w, e.author, me) : w.you}</bdi>
                  </b>
                  <span>{s.when(e.at)}</span>
                  {e.edited ? <span>{w.edited}</span> : null}
                </Head>
                <Text text={e.text} withdrawn={e.withdrawn} />
                {e.withdrawn ? null : (
                  <Controls
                    id={`pn-${String(e.id)}`}
                    text={e.text}
                    can={{ ...e.can, share: false }}
                    edit={portalPaths.staff.note(lang, e.id, 'edit')}
                    withdraw={portalPaths.staff.note(lang, e.id, 'withdraw')}
                    versions={portalPaths.staff.noteVersions(lang, e.id)}
                    sees="pn-sees"
                    f={editOf(e.id)}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  )
}

/** The versions page of a staff message or a patient message (openapi: the same page). */
export const messageVersions = (lang: StaffRecordVM['chrome']['lang'], mid: number) =>
  `${portalPaths.staff.messages(lang)}${String(mid)}/versions/`
export const talkVersions = (lang: StaffRecordVM['chrome']['lang'], mid: number) =>
  portalPaths.staff.talk(lang, mid, 'edit').replace(/edit\/$/, 'versions/')

/** S51, R76: messages to a colleague about this record; one audience, a person or all staff. */
export function MessagesSection({ vm, body }: { vm: StaffRecordVM; body: Messages }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const { box: f, editOf } = splitEdit(w, 'sm', body.form)
  const me = s.portal?.me.name ?? null
  const sentTo = typeof body.form.values.to === 'string' ? body.form.values.to : ''
  const toErr = f.errors.find((e) => e.field === 'to')
  // (MK-43, bug cr-11-sit5-functional-3-03) The line of the message's kind, as on the page of a new
  // message: the colleague chosen, everyone, or both while nobody is. combo.js keeps it true.
  const words = messagesDict(lang)
  const colleague = body.staff.find((x) => String(x.id) === sentTo)
  const sees =
    sentTo === 'all'
      ? words.seesAll
      : colleague === undefined
        ? w.messages.sees
        : words.seesColleague(colleague.name)
  const to = (m: Messages['messages'][number]) =>
    m.to === null ? w.messages.all : me !== null && m.to.name === me ? w.you : m.to.name
  return (
    <>
      <form
        className="write"
        method="post"
        // (bug cr-11-sit5-accessibility-1) #done: the 303 keeps it, so this page opens at the answer.
        action={`${portalPaths.staff.messages(lang)}#done`}
        noValidate
        aria-labelledby="sm-new"
      >
        <Csrf value={vm.chrome.csrf} />
        <input type="hidden" name="patient" value={String(vm.patient.id)} />
        <h2 id="sm-new">{w.messages.new}</h2>
        <Summary f={f} />
        <div className="field field--narrow">
          <label className="label" htmlFor="sm-to">
            {w.messages.to}
          </label>
          <select
            className="input"
            id="sm-to"
            name="to"
            required
            defaultValue={sentTo}
            aria-invalid={toErr === undefined ? undefined : true}
            aria-describedby={toErr === undefined ? undefined : 'sm-to-e'}
          >
            <option value="" data-sees={w.messages.sees}>
              {w.messages.choose}
            </option>
            {body.staff.map((x) => (
              <option key={x.id} value={String(x.id)} data-sees={words.seesColleague(x.name)}>
                {x.name}
              </option>
            ))}
            <option value="all" data-sees={words.seesAll}>
              {w.messages.all}
            </option>
          </select>
          {toErr === undefined ? null : (
            <p className="error" id="sm-to-e">
              <Icon name="stop" />
              {w.to.required}
            </p>
          )}
        </div>
        <Box f={f} label={w.messages.label} sees={sees} />
        <div className="btn-row">
          <button className="btn" type="submit" data-sending={s.t.sending}>
            {w.messages.send}
          </button>
        </div>
      </form>
      <section className="stack" aria-labelledby="sm-h">
        <h2 id="sm-h">{w.messages.list}</h2>
        {/* What describes the edit box of a message already sent: not whom the new one is for. */}
        <p hidden id="sm-sent">
          {w.messages.sees}
        </p>
        {body.messages.length === 0 ? (
          <p className="soft">{w.messages.none}</p>
        ) : (
          <ol className="entries">
            {body.messages.map((m) => {
              const mine =
                me !== null && m.author.login.name === me && m.author.actingAdmin === null
              return (
                <li
                  key={m.id}
                  className={
                    m.withdrawn ? 'entry entry--gone' : mine ? 'entry entry--mine' : 'entry'
                  }
                >
                  <Head>
                    {m.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
                    {m.unread ? <span className="tag tag--new">{w.messages.unread}</span> : null}
                    <b>
                      <bdi>{w.messages.fromTo(authorName(w, m.author, me), to(m))}</bdi>
                    </b>
                    <span>{s.when(m.at)}</span>
                    {m.edited ? <span>{w.edited}</span> : null}
                  </Head>
                  <Text text={m.text} withdrawn={m.withdrawn} />
                  <div className="entry__act">
                    <a
                      className="btn btn--quiet btn--s"
                      href={portalPaths.staff.thread(lang, m.threadId)}
                    >
                      {w.messages.reply}
                    </a>
                  </div>
                  {m.withdrawn ? null : (
                    <Controls
                      id={`sm-${String(m.id)}`}
                      text={m.text}
                      can={m.can}
                      edit={portalPaths.staff.message(lang, m.id, 'edit')}
                      withdraw={portalPaths.staff.message(lang, m.id, 'withdraw')}
                      versions={messageVersions(lang, m.id)}
                      sees="sm-sent"
                      f={editOf(m.id)}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </>
  )
}

/** (cr-9-T4, DS-92; contract 1.20.0 GET .../talk/before/{mid}/) The earlier page before line
 *  `mid`. Web-local until the tech lead adds it to `shared/src/routes.ts`. */
export const talkBefore = (lang: StaffRecordVM['chrome']['lang'], pid: number, mid: number) =>
  `${portalPaths.staff.section(lang, pid, 'talk')}before/${String(mid)}/`

/** (DS-92, MK-50 string 8) The dates of an earlier page's first and last line: one date when
 *  they are of one day; the year once at the end, or on both when the years differ. */
function talkRange(s: StaffView, w: NotesDict, lines: Talk['messages']): string {
  const first = lines[0]
  const last = lines.at(-1)
  if (first === undefined || last === undefined) return ''
  const a = tehranDate(first.at)
  const b = tehranDate(last.at)
  if (a === b) return w.talk.oneDay(s.date(a))
  const yearOf = (d: string) => (s.lang === 'fa' ? jalaliOf(d).year : Number(d.slice(0, 4)))
  return yearOf(a) === yearOf(b)
    ? w.talk.range(s.shortDay(first.at), s.date(b))
    : w.talk.range(s.date(a), s.date(b))
}

/** S52, R77, R78: the conversation with the patient, its form, and what the patient sees. */
export function TalkSection({ vm, body }: { vm: StaffRecordVM; body: Talk }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const { box: f, editOf } = splitEdit(w, 'tk', body.form)
  const me = s.portal?.me.name ?? null
  const asked = body.form.values.question === 'yes'
  const headingOf = (key: string) =>
    s.config.portal.note_headings.find((h) => h.key === key)?.[lang] ?? key
  const who = (m: Talk['messages'][number]) =>
    m.fromPatient
      ? `${m.author.login.name} (${w.talk.patient})`
      : `${authorName(w, m.author, me)} (${w.talk.office})`
  // (cr-9-T4, DS-92, architecture D43) The 50 newest lines; an earlier page is a served page of
  // up to 50 older ones with no writing box. Both links end at the conversation heading, which
  // takes focus.
  const earlier = body.earlier ?? null
  const older = body.older === true
  const latestHref = `${portalPaths.staff.section(lang, vm.patient.id, 'talk')}#tk-h`
  const earlierHref = earlier === null ? null : `${talkBefore(lang, vm.patient.id, earlier)}#tk-h`
  const earlierLink = earlierHref === null ? null : <a href={earlierHref}>{w.talk.earlier}</a>
  const backLink = <a href={latestHref}>{w.talk.back}</a>
  return (
    <>
      <section className="stack" aria-labelledby="tk-h">
        <h2 id="tk-h" tabIndex={-1} data-focus={older ? 'heading' : undefined}>
          {older ? w.talk.olderHeading : w.talk.heading}
        </h2>
        {older ? (
          <p className="small talkpage">
            {talkRange(s, w, body.messages)}
            {earlierLink === null ? null : <> {earlierLink} ·</>} {backLink}
          </p>
        ) : earlierLink === null ? null : (
          <p className="small talkpage">
            {w.talk.latest} {earlierLink}
          </p>
        )}
        {body.messages.length === 0 ? (
          <p className="soft">{w.talk.none}</p>
        ) : (
          <ol className="entries">
            {body.messages.map((m) => (
              <li
                key={m.id}
                className={
                  m.withdrawn ? 'entry entry--gone' : m.fromPatient ? 'entry' : 'entry entry--mine'
                }
              >
                <Head>
                  {m.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
                  <b>
                    <bdi>{who(m)}</bdi>
                  </b>
                  <span>{s.when(m.at)}</span>
                  {m.isQuestion && !m.withdrawn ? (
                    <span className={m.answered ? 'tag' : 'tag tag--new'}>
                      {m.answered ? w.talk.answered : w.talk.waiting}
                    </span>
                  ) : null}
                  {m.edited ? <span>{w.edited}</span> : null}
                </Head>
                <Text text={m.text} withdrawn={m.withdrawn} />
                {m.withdrawn || m.fromPatient ? null : (
                  <Controls
                    id={`tk-${String(m.id)}`}
                    text={m.text}
                    can={{ edit: m.mine, withdraw: m.mine, versions: m.mine && m.edited }}
                    edit={portalPaths.staff.talk(lang, m.id, 'edit')}
                    withdraw={portalPaths.staff.talk(lang, m.id, 'withdraw')}
                    versions={talkVersions(lang, m.id)}
                    sees="tk-sees"
                    f={editOf(m.id)}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
        {older ? (
          <p className="talkpage">
            <a className="btn btn--line btn--s" href={latestHref}>
              {w.talk.back}
            </a>
          </p>
        ) : (
          <form
            className="write"
            method="post"
            action={`${portalPaths.staff.section(lang, vm.patient.id, 'talk')}#done`}
            noValidate
          >
            <Csrf value={vm.chrome.csrf} />
            <Summary f={f} />
            <Box f={f} label={w.talk.label} sees={w.talk.sees} extra="tk-n" />
            <label className="choice choice--plain">
              <input
                type="checkbox"
                name="question"
                value="yes"
                defaultChecked={asked}
                aria-describedby="tk-n"
              />
              <span>{w.talk.question}</span>
            </label>
            <p className="hint" id="tk-n">
              {w.talk.questionNote}
            </p>
            <div className="btn-row">
              <button className="btn" type="submit" data-sending={s.t.sending}>
                {w.talk.send}
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="stack" aria-labelledby="ts-h">
        <h2 id="ts-h">{w.talk.shared}</h2>
        {body.shared.length === 0 ? (
          <p className="soft">{w.talk.sharedNone}</p>
        ) : (
          <ul className="entries">
            {body.shared.map((n) => (
              <li className="entry" key={n.id}>
                <Head>
                  {n.heading === '' ? null : <span className="tag">{headingOf(n.heading)}</span>}
                  <b>
                    <bdi>{n.author.name}</bdi>
                  </b>
                  <span>{s.dayWithYear(tehranDate(n.sharedAt))}</span>
                </Head>
                <Text text={n.text} withdrawn={false} />
              </li>
            ))}
          </ul>
        )}
        <p className="small soft">{w.talk.sharedNote}</p>
      </section>
    </>
  )
}
