// (cr-8-T35) The staff "Messages" section (S55, DS-76, R76, BA-69; staff.fa.html #messages): the
// patients' new replies and the colleagues' messages, each list with a count that matches the
// number on the section's name; a new message about no patient. And one thread (openapi
// /staff/messages/{tid}/): every message in it with its controls (R75) and the reply box with
// its "who sees this" line (DS-73). Every control is a POST form or a link and works without
// script; a refused form comes back with its summary, which takes focus.
import {
  portalPaths,
  type PersonRef,
  type StaffMessageVM,
  type StaffMessagesVM,
  type StaffThreadVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Count } from '../../components/portal-chrome.js'
import { Icon } from '../../components/icons.js'
import { notesDict } from '../../i18n/notes.js'
import { Csrf, StaffFrame, Summary, type StaffForm } from './parts.js'
import {
  Box,
  Controls,
  Head,
  Text,
  authorName,
  formOf,
  messageVersions,
  splitEdit,
} from './record-notes.js'
import { useStaff } from './view.js'

const fullName = (p: PersonRef) => `${p.first} ${p.last}`

/** One staff message in a list or a thread: author to addressee, time, marks, text, controls. */
function Message({
  m,
  open,
  sees,
  f,
}: {
  m: StaffMessageVM
  /** On the Messages page, a link to the thread; in the thread, none. */
  open: boolean
  sees: string
  /** (bug cr-8-sit10-functional-3) This message's refused edit: opens with its error. */
  f?: StaffForm | undefined
}): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const me = s.portal?.me.name ?? null
  const mine = me !== null && m.author.login.name === me && m.author.actingAdmin === null
  const to = m.to === null ? w.messages.all : me !== null && m.to.name === me ? w.you : m.to.name
  return (
    <li className={m.withdrawn ? 'entry entry--gone' : mine ? 'entry entry--mine' : 'entry'}>
      <Head>
        {m.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
        {m.unread ? <span className="tag tag--new">{w.messages.unread}</span> : null}
        <b>
          <bdi>{w.messages.fromTo(authorName(w, m.author, me), to)}</bdi>
        </b>
        <span>{s.when(m.at)}</span>
        {m.edited ? <span>{w.edited}</span> : null}
      </Head>
      <p className="small soft">
        {m.patient === null ? (
          w.inbox.noPatient
        ) : (
          <>
            {w.inbox.about}{' '}
            <a href={portalPaths.staff.section(lang, m.patient.id, 'messages')}>
              <bdi>{fullName(m.patient)}</bdi>
            </a>
          </>
        )}
      </p>
      <Text text={m.text} withdrawn={m.withdrawn} />
      {open ? (
        <div className="entry__act">
          <a className="btn btn--quiet btn--s" href={portalPaths.staff.thread(lang, m.threadId)}>
            {w.messages.reply}
          </a>
        </div>
      ) : null}
      {m.withdrawn ? null : (
        <Controls
          // In the thread, the id splitEdit gives the refused edit's summary links.
          id={`${open ? 'm' : 'th'}-${String(m.id)}`}
          text={m.text}
          can={m.can}
          edit={portalPaths.staff.message(lang, m.id, 'edit')}
          withdraw={portalPaths.staff.message(lang, m.id, 'withdraw')}
          versions={messageVersions(lang, m.id)}
          sees={sees}
          f={f}
        />
      )}
    </li>
  )
}

/** S55, DS-76: the patients' new replies, the colleagues' messages, a new message. */
export function StaffMessagesPage({ vm }: { vm: StaffMessagesVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const f = formOf(w, 'nm', vm.form)
  const sentTo = typeof vm.form.values.to === 'string' ? vm.form.values.to : ''
  const toErr = f.errors.find((e) => e.field === 'to')
  const unread = vm.threads.filter((m) => m.unread).length
  const typed = f.errors.length > 0 || sentTo !== ''
  return (
    <StaffFrame chrome={vm.chrome} tab="messages">
      <h1>{w.inbox.title}</h1>
      <section className="stack" aria-labelledby="m-pt">
        <h2 id="m-pt">
          {w.inbox.patients}
          {vm.patientReplies.length > 0 ? <Count n={vm.patientReplies.length} lang={lang} /> : null}
        </h2>
        {vm.patientReplies.length === 0 ? (
          <p className="soft">{w.inbox.none}</p>
        ) : (
          <ol className="entries">
            {vm.patientReplies.map((r) => (
              <li className="entry" key={r.id}>
                <Head>
                  <span className="tag tag--new">
                    {r.isQuestion || r.answered ? w.inbox.answer : w.messages.unread}
                  </span>
                  <b>
                    <a href={portalPaths.staff.section(lang, r.patient.id, 'talk')}>
                      <bdi>{fullName(r.patient)}</bdi>
                    </a>
                  </b>
                  <span>{s.when(r.at)}</span>
                  {r.edited ? <span>{w.edited}</span> : null}
                </Head>
                <p className="small soft">
                  {s.t.visit.number} <bdi dir="ltr">{s.digits(r.patient.number)}</bdi>
                </p>
                <Text text={r.text} withdrawn={r.withdrawn} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="stack" aria-labelledby="m-st">
        <h2 id="m-st">
          {w.inbox.colleagues}
          {unread > 0 ? <Count n={unread} lang={lang} /> : null}
        </h2>
        {vm.threads.length === 0 ? (
          <p className="soft">{w.inbox.none}</p>
        ) : (
          <ol className="entries">
            {vm.threads.map((m) => (
              <Message key={m.id} m={m} open sees="nm-sees" />
            ))}
          </ol>
        )}
        <details className="more" open={typed ? true : undefined}>
          <summary className="btn btn--line">
            <Icon name="plus" />
            {w.inbox.new}
          </summary>
          <form
            className="write"
            method="post"
            action={portalPaths.staff.messages(lang)}
            noValidate
            aria-labelledby="nm-h"
          >
            <Csrf value={vm.chrome.csrf} />
            <h2 id="nm-h" className="vh">
              {w.inbox.new}
            </h2>
            <Summary f={f} />
            <div className="field field--narrow">
              <label className="label" htmlFor="nm-to">
                {w.messages.to}
              </label>
              <select
                className="input"
                id="nm-to"
                name="to"
                required
                defaultValue={sentTo}
                aria-invalid={toErr === undefined ? undefined : true}
                aria-describedby={toErr === undefined ? undefined : 'nm-to-e'}
              >
                <option value="">{w.messages.choose}</option>
                {vm.staff.map((x) => (
                  <option key={x.id} value={String(x.id)}>
                    {x.name}
                  </option>
                ))}
                <option value="all">{w.messages.all}</option>
              </select>
              {toErr === undefined ? null : (
                <p className="error" id="nm-to-e">
                  <Icon name="alert" />
                  {w.to.required}
                </p>
              )}
            </div>
            <Box f={f} label={w.messages.label} sees={w.messages.sees} />
            <div className="btn-row">
              <button className="btn" type="submit" data-sending={s.t.sending}>
                {w.messages.send}
              </button>
            </div>
          </form>
        </details>
        <p className="small soft">{w.inbox.newNote}</p>
      </section>
    </StaffFrame>
  )
}

/** One thread (BA-69): its messages, oldest first as the server sends them, and the reply. */
export function StaffThreadPage({ vm }: { vm: StaffThreadVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  // (bug cr-8-sit10-functional-3, 1.18.0) A refused edit carries `form.values.edit`: its error
  // opens that message's edit form, and the reply box stays clean.
  const { box: f, editOf } = splitEdit(w, 'th', vm.form)
  const first = vm.messages[0]
  return (
    <StaffFrame chrome={vm.chrome} tab="messages">
      <p className="small">
        <a href={portalPaths.staff.messages(lang)}>{w.inbox.back}</a>
      </p>
      {/* (bug cr-8-sit10-accessibility-2) A new message opens its conversation: the page
          changed, so focus goes to its heading (design-spec "Keyboard order"). */}
      <h1 tabIndex={-1} data-focus={vm.chrome.notice === null ? undefined : 'heading'}>
        {w.inbox.thread}
      </h1>
      {vm.messages.length === 0 ? (
        <p className="soft">{w.inbox.none}</p>
      ) : (
        <ol className="entries">
          {vm.messages.map((m) => (
            <Message key={m.id} m={m} open={false} sees="th-sees" f={editOf(m.id)} />
          ))}
        </ol>
      )}
      {first === undefined ? null : (
        <form
          className="write"
          method="post"
          action={portalPaths.staff.messages(lang)}
          noValidate
          aria-labelledby="th-h"
          data-staff-action=""
          data-row="reply"
        >
          <Csrf value={vm.chrome.csrf} />
          <input type="hidden" name="thread" value={String(first.threadId)} />
          <h2 id="th-h">{w.inbox.replyHeading}</h2>
          <Summary f={f} />
          <Box f={f} label={w.messages.reply} sees={w.inbox.threadSees} />
          <div className="btn-row">
            <button className="btn" type="submit" data-sending={s.t.sending}>
              {w.inbox.send}
            </button>
          </div>
        </form>
      )}
    </StaffFrame>
  )
}
