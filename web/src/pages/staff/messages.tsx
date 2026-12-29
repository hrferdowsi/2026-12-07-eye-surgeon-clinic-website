// (cr-8-T35; cr-11-T47) The staff's messages as a messaging app (DS-117, DS-118; BA-109, BA-69,
// R102, R76; mockups staff.*.html#messages and #thread): one list of the conversations with
// colleagues and patients, latest first, and beside it the open one with its reply box in view.
// One HTML for every width: on a phone the list and the conversation are two screens, and the
// styles hide the other one's part. Every control is a link, a native details or a POST form and
// works without script; a refused form comes back with its summary, which takes focus.
import {
  jalaliOf,
  portalPaths,
  tehranDate,
  type ConversationListVM,
  type ConversationVM,
  type PatientMessageVM,
  type PersonRef,
  type StaffMessageVM,
  type StaffMessagesVM,
  type StaffThreadVM,
  type TehranDate,
} from '@clinic/shared/core'
import { Fragment, type ReactElement, type ReactNode } from 'react'
import { Count, OfficeTel, PatientNo, initialOf } from '../../components/portal-chrome.js'
import { Icon } from '../../components/icons.js'
import { messagesDict } from '../../i18n/messages.js'
import { notesDict } from '../../i18n/notes.js'
import { patientDict } from '../../i18n/patient.js'
import { Csrf, StaffFrame, Summary, type StaffForm } from './parts.js'
import {
  Box,
  Controls,
  Text,
  authorName,
  formOf,
  messageVersions,
  splitEdit,
  talkVersions,
} from './record-notes.js'
import { useStaff, type StaffView } from './view.js'

/** The newest message's fragment: a conversation opened from the list opens at its end. */
const LAST = 'last'

const nameOf = (s: StaffView, p: PersonRef): string => {
  const en = s.lang === 'en' ? [p.firstEn, p.lastEn].filter(Boolean).join(' ') : ''
  return en === '' ? `${p.first} ${p.last}` : en
}

/** Who a conversation is with, as its row and its heading name it. */
function rowName(s: StaffView, c: ConversationVM): string {
  if (!Array.isArray(c.with)) return nameOf(s, c.with)
  const w = notesDict(s.lang)
  const names = c.with.map((x) => x.name)
  if (c.everyone) return w.messages.fromTo(names[0] ?? w.you, w.messages.all)
  return messagesDict(s.lang).names(names)
}

function Row({ c, open }: { c: ConversationVM; open: boolean }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = messagesDict(lang)
  const patient = c.kind === 'patient'
  const name = rowName(s, c)
  const href = patient
    ? portalPaths.staff.patientThread(lang, c.id)
    : portalPaths.staff.thread(lang, c.id)
  return (
    <li>
      <a
        className={c.unread ? 'conv conv--unread' : 'conv'}
        href={`${href}#${LAST}`}
        aria-current={open ? 'true' : undefined}
      >
        <span className={patient ? 'me__av me__av--p' : 'me__av'} aria-hidden="true">
          {initialOf(name, lang)}
        </span>
        <span className="conv__top">
          <b>
            <bdi>{name}</bdi>
          </b>
          <time dateTime={c.at}>{s.shortDay(c.at)}</time>
        </span>
        <span className="conv__last">
          <span className="conv__kind">{patient ? w.patient : w.colleague} ·&nbsp;</span>
          {c.withdrawn ? notesDict(lang).withdrawn : <bdi dir="auto">{c.preview}</bdi>}
          {c.unread ? <span className="dot" aria-hidden="true" /> : null}
        </span>
        {c.unread ? <span className="vh">{w.unread}</span> : null}
      </a>
    </li>
  )
}

/** The list's side: which conversations, and the rows. */
function Conversations({
  vm,
  open,
}: {
  vm: ConversationListVM | undefined
  open?: { kind: ConversationVM['kind']; id: number } | undefined
}): ReactElement {
  const { lang } = useStaff()
  const w = messagesDict(lang)
  const list = vm?.list ?? 'all'
  const items = vm?.items ?? []
  const filters = [
    { key: 'all', name: w.all, href: portalPaths.staff.messages(lang), n: 0 },
    {
      key: 'patients',
      name: w.patients,
      href: portalPaths.staff.messageList(lang, 'patients'),
      n: vm?.unread.patients ?? 0,
    },
    {
      key: 'colleagues',
      name: w.colleagues,
      href: portalPaths.staff.messageList(lang, 'colleagues'),
      n: vm?.unread.colleagues ?? 0,
    },
  ]
  return (
    <div className="msgs__side">
      <nav className="msgs__filter" aria-label={w.filter}>
        {filters.map((f) => (
          <a key={f.key} href={f.href} aria-current={f.key === list ? 'true' : undefined}>
            {f.name}
            {f.n > 0 ? <Count n={f.n} lang={lang} /> : null}
          </a>
        ))}
      </nav>
      {items.length === 0 ? (
        <p className="soft">{w.none}</p>
      ) : (
        <ul className="msgs__list">
          {items.map((c) => (
            <Row
              key={`${c.kind}-${String(c.id)}`}
              c={c}
              open={c.kind === open?.kind && c.id === open.id}
            />
          ))}
        </ul>
      )}
      {typeof vm?.earlier !== 'string' ? null : (
        <p className="msgs__more">
          <a href={vm.earlier}>{notesDict(lang).talk.earlier}</a>
        </p>
      )}
    </div>
  )
}

/** A new message to a colleague, about no patient (its own page is cr-11-T91's). */
function NewMessage({ vm }: { vm: StaffMessagesVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const f = formOf(w, 'nm', vm.form)
  const sentTo = typeof vm.form.values.to === 'string' ? vm.form.values.to : ''
  const toErr = f.errors.find((e) => e.field === 'to')
  const typed = f.errors.length > 0 || sentTo !== ''
  return (
    <details className="more msgs-new" open={typed ? true : undefined}>
      <summary className="btn btn--line btn--s">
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
              <Icon name="stop" />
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
        <p className="small soft">{w.inbox.newNote}</p>
      </form>
    </details>
  )
}

/** S55, DS-117: the conversations. No conversation is open here, so from 60rem the other side is
 *  an empty pane; on a phone the list is the screen. */
export function StaffMessagesPage({ vm }: { vm: StaffMessagesVM }): ReactElement {
  const { lang } = useStaff()
  return (
    <StaffFrame chrome={vm.chrome} tab="messages">
      <div className="phead-p">
        <h1>{notesDict(lang).inbox.title}</h1>
        <NewMessage vm={vm} />
      </div>
      <div className="msgs msgs--list">
        <Conversations vm={vm.conversations} />
        <div className="thread thread--none" aria-hidden="true">
          <Icon name="message" />
        </div>
      </div>
    </StaffFrame>
  )
}

/** What a message of either kind of conversation shows. */
interface Bubble {
  id: number
  at: string
  who: string
  mine: boolean
  ask: boolean
  text: string
  withdrawn: boolean
  marks: ReactNode
  /** Its menu: only what the session may do to it (R75). */
  menu: {
    can: Parameters<typeof Controls>[0]['can']
    edit: string
    withdraw: string
    versions: string
  }
}

function BubbleItem({
  m,
  last,
  f,
}: {
  m: Bubble
  last: boolean
  /** (bug cr-8-sit10-functional-3) This message's refused edit: its menu opens with the error. */
  f: StaffForm | undefined
}): ReactElement {
  const s = useStaff()
  const w = notesDict(s.lang)
  const { can } = m.menu
  const kind = [
    'bubble',
    m.mine ? 'bubble--mine' : '',
    m.ask ? 'bubble--ask' : '',
    m.withdrawn ? 'bubble--gone' : '',
  ]
  return (
    <li
      className={kind.filter(Boolean).join(' ')}
      id={last ? LAST : undefined}
      data-row={`m${String(m.id)}`}
    >
      <p className="bubble__head">
        <b>
          <bdi>{m.who}</bdi>
        </b>
        <time dateTime={m.at}>{s.time(m.at)}</time>
        {m.withdrawn ? <span className="tag tag--off">{w.withdrawn}</span> : null}
        {m.marks}
      </p>
      <Text text={m.text} withdrawn={m.withdrawn} />
      {m.withdrawn || !(can.edit || can.withdraw || can.versions) ? null : (
        <details
          className="vmenu bubble__menu"
          data-menu=""
          open={f === undefined ? undefined : true}
        >
          <summary aria-label={messagesDict(s.lang).menu}>
            <Icon name="dots" />
          </summary>
          <Controls
            id={`th-${String(m.id)}`}
            text={m.text}
            can={can}
            edit={m.menu.edit}
            withdraw={m.menu.withdraw}
            versions={m.menu.versions}
            sees="th-sees"
            f={f}
          />
        </details>
      )}
    </li>
  )
}

/** The messages, oldest first, under the day each was written (Tehran time). */
function Messages({
  items,
  editOf,
  label,
  children,
}: {
  items: readonly Bubble[]
  editOf: (id: number) => StaffForm | undefined
  label: string
  children?: ReactNode
}): ReactElement {
  const s = useStaff()
  const days = new Map<TehranDate, Bubble[]>()
  for (const m of items) {
    const day = tehranDate(m.at)
    days.set(day, [...(days.get(day) ?? []), m])
  }
  const lastId = items.at(-1)?.id
  // The year stands beside a day only when it is not the newest message's.
  const yearOf = (day: string) => (s.lang === 'fa' ? jalaliOf(day).year : day.slice(0, 4))
  const newest = [...days.keys()].at(-1) ?? ''
  return (
    // The region scrolls from 60rem, so a keyboard has to reach it (WCAG 2.1.1).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="thread__body" role="group" aria-labelledby={label} tabIndex={0}>
      <div className="thread__lines">
        {children}
        {items.length === 0 ? <p className="soft">{notesDict(s.lang).talk.none}</p> : null}
        {[...days].map(([day, list]) => (
          <Fragment key={day}>
            <h3 className="dayhead">
              {yearOf(day) === yearOf(newest) ? s.shortDay(list[0]?.at ?? '') : s.date(day)}
            </h3>
            <ol className="bubbles">
              {list.map((m) => (
                <BubbleItem key={m.id} m={m} last={m.id === lastId} f={editOf(m.id)} />
              ))}
            </ol>
          </Fragment>
        ))}
      </div>
    </div>
  )
}

/** The reply at the conversation's foot, with who will read it above the box (DS-73). */
function Reply({
  f,
  action,
  hidden,
  sees,
  placeholder,
  children,
}: {
  f: StaffForm
  action: string
  hidden: { name: string; value: string }
  sees: string
  placeholder: string
  children?: ReactNode
}): ReactElement {
  const s = useStaff()
  const w = notesDict(s.lang)
  const e = f.errors.find((x) => x.field === 'text')
  const typed = f.values.text
  return (
    <form
      className="thread__reply"
      method="post"
      action={action}
      noValidate
      aria-label={w.inbox.replyHeading}
      data-staff-action=""
      data-row="reply"
    >
      <Csrf value={s.portal?.csrf ?? ''} />
      <input type="hidden" name={hidden.name} value={hidden.value} />
      <Summary f={f} />
      <p className="sees" id="th-sees">
        <Icon name="user" />
        <span>{sees}</span>
      </p>
      <div className="row2">
        <label className="vh" htmlFor="th-text">
          {w.messages.reply}
        </label>
        <textarea
          className="input"
          id="th-text"
          name="text"
          rows={2}
          maxLength={4000}
          required
          placeholder={placeholder}
          defaultValue={typeof typed === 'string' ? typed : ''}
          aria-invalid={e === undefined ? undefined : true}
          aria-describedby={e === undefined ? 'th-sees th-c' : 'th-sees th-c th-text-e'}
        />
        <button className="btn" type="submit" data-sending={s.t.sending}>
          {messagesDict(s.lang).send}
        </button>
      </div>
      <p className="vh" id="th-c">
        {w.max(s.n(4000))}
      </p>
      {e === undefined ? null : (
        <p className="error" id="th-text-e">
          <Icon name="stop" />
          {f.messages.text?.[e.code] ?? w.text.required}
        </p>
      )}
      {children}
    </form>
  )
}

/** One conversation (BA-69, BA-109): the list beside it, its messages and the reply. */
export function StaffThreadPage({ vm }: { vm: StaffThreadVM }): ReactElement {
  const s = useStaff()
  const { lang } = s
  const patient = vm.patient ?? null
  const first = vm.messages[0]
  return (
    <StaffFrame chrome={vm.chrome} tab="messages">
      <div className="phead-p msgs-h1">
        <h1>{notesDict(lang).inbox.title}</h1>
      </div>
      <div className="msgs msgs--thread">
        <Conversations
          vm={vm.conversations}
          open={
            patient !== null
              ? { kind: 'patient', id: patient.person.id }
              : first === undefined
                ? undefined
                : { kind: 'colleague', id: first.threadId }
          }
        />
        <section className="thread" aria-labelledby="th-h">
          {patient !== null ? (
            <PatientThread vm={vm} patient={patient} />
          ) : first === undefined ? (
            <p className="soft">{notesDict(lang).talk.none}</p>
          ) : (
            <ColleagueThread vm={vm} first={first} />
          )}
        </section>
      </div>
    </StaffFrame>
  )
}

function ThreadHead({
  vm,
  name,
  patient,
  children,
}: {
  vm: StaffThreadVM
  name: string
  patient: boolean
  children?: ReactNode
}): ReactElement {
  const { lang } = useStaff()
  const w = messagesDict(lang)
  return (
    <div className="thread__head">
      <a className="back" href={portalPaths.staff.messages(lang)} aria-label={w.back}>
        <Icon name="back" />
      </a>
      <span className={patient ? 'me__av me__av--p' : 'me__av'} aria-hidden="true">
        {initialOf(name, lang)}
      </span>
      {/* (bug cr-8-sit10-accessibility-2) A sent message opens its conversation: the page changed,
          so focus goes to the conversation's heading (design-spec "Keyboard order"). */}
      <h2 id="th-h" tabIndex={-1} data-focus={vm.chrome.notice === null ? undefined : 'heading'}>
        <bdi>{name}</bdi>
      </h2>
      <span className={patient ? 'tag' : 'tag tag--held'}>{patient ? w.patient : w.colleague}</span>
      {children}
    </div>
  )
}

function ColleagueThread({
  vm,
  first,
}: {
  vm: StaffThreadVM
  first: StaffMessageVM
}): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const words = messagesDict(lang)
  // (bug cr-8-sit10-functional-3, 1.18.0) A refused edit carries `form.values.edit`: its error
  // opens that message's menu, and the reply box stays clean.
  const { box, editOf } = splitEdit(w, 'th', vm.form)
  const me = s.portal?.me.name ?? null
  // The other people of the conversation, from its first message: the list holds the newest only.
  const others = [first.author.login.name, first.to?.name ?? null].filter(
    (x): x is string => x !== null && x !== me,
  )
  const everyone = first.to === null
  const name = everyone
    ? w.messages.fromTo(others[0] ?? w.you, w.messages.all)
    : words.names(others)
  const about = first.patient
  return (
    <>
      <ThreadHead vm={vm} name={name} patient={false}>
        {about === null ? null : (
          <p className="small soft">
            {w.inbox.about}{' '}
            <a href={portalPaths.staff.section(lang, about.id, 'messages')}>
              <bdi>{nameOf(s, about)}</bdi>
            </a>{' '}
            · {s.t.visit.number} <PatientNo value={about.number} lang={lang} />
          </p>
        )}
      </ThreadHead>
      <Messages
        label="th-h"
        editOf={editOf}
        items={vm.messages.map((m) => ({
          id: m.id,
          at: m.at,
          who: authorName(w, m.author, me),
          mine: m.author.login.name === me && m.author.actingAdmin === null,
          ask: false,
          text: m.text,
          withdrawn: m.withdrawn,
          marks: (
            <>
              {m.unread ? <span className="tag tag--new">{words.unread}</span> : null}
              {m.edited ? <span>{w.edited}</span> : null}
            </>
          ),
          menu: {
            can: m.can,
            edit: portalPaths.staff.message(lang, m.id, 'edit'),
            withdraw: portalPaths.staff.message(lang, m.id, 'withdraw'),
            versions: messageVersions(lang, m.id),
          },
        }))}
      />
      <Reply
        f={box}
        action={portalPaths.staff.messages(lang)}
        hidden={{ name: 'thread', value: String(first.threadId) }}
        sees={everyone ? words.seesAll : words.seesColleague(words.names(others))}
        placeholder={words.placeholder}
      />
    </>
  )
}

/** R102: the same record's conversation with the patient (R77), read and answered here. */
function PatientThread({
  vm,
  patient,
}: {
  vm: StaffThreadVM
  patient: NonNullable<StaffThreadVM['patient']>
}): ReactElement {
  const s = useStaff()
  const { lang } = s
  const w = notesDict(lang)
  const words = messagesDict(lang)
  const { box, editOf } = splitEdit(w, 'th', vm.form)
  const me = s.portal?.me.name ?? null
  const name = nameOf(s, patient.person)
  const who = (m: PatientMessageVM) =>
    m.fromPatient ? m.author.login.name : authorName(w, m.author, me)
  return (
    <>
      <ThreadHead vm={vm} name={name} patient>
        <p className="small soft">
          {s.t.visit.number} <PatientNo value={patient.person.number} lang={lang} /> ·{' '}
          <a href={portalPaths.staff.section(lang, patient.person.id, 'talk')}>
            {s.t.visit.openRecord}
          </a>
        </p>
      </ThreadHead>
      <Messages
        label="th-h"
        editOf={editOf}
        items={patient.messages.map((m) => ({
          id: m.id,
          at: m.at,
          who: who(m),
          // The office's side of the conversation, whoever wrote it.
          mine: !m.fromPatient,
          ask: m.isQuestion && !m.answered && !m.withdrawn,
          text: m.text,
          withdrawn: m.withdrawn,
          marks: (
            <>
              {m.isQuestion && !m.withdrawn ? (
                <span className={m.answered ? 'tag' : 'tag tag--new'}>
                  {m.answered ? w.talk.answered : w.talk.waiting}
                </span>
              ) : null}
              {m.edited ? <span>{w.edited}</span> : null}
            </>
          ),
          menu: {
            can: {
              edit: m.mine && !m.fromPatient,
              withdraw: m.mine && !m.fromPatient,
              versions: m.mine && !m.fromPatient && m.edited,
            },
            edit: portalPaths.staff.talk(lang, m.id, 'edit'),
            withdraw: portalPaths.staff.talk(lang, m.id, 'withdraw'),
            versions: talkVersions(lang, m.id),
          },
        }))}
      >
        {patient.earlier === null ? null : (
          <p className="small talkpage">
            {w.talk.latest} <a href={patient.earlier}>{w.talk.earlier}</a>
          </p>
        )}
      </Messages>
      <Reply
        f={box}
        action={portalPaths.staff.section(lang, patient.person.id, 'talk')}
        hidden={{ name: 'from', value: 'messages' }}
        sees={words.seesPatient}
        placeholder={words.placeholderTo(name)}
      >
        <p className="safety">
          {patientDict(lang).safety} <OfficeTel ctx={{ config: s.config, lang }} />
        </p>
      </Reply>
    </>
  )
}
