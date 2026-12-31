// (cr-11-T39, T72; R100, BA-108, BA-117, DS-115, MK-58; mockups/staff.*.html#day) A booking of the
// visits list. It is drawn twice inside one <li>, and the stylesheet shows one at a time
// (display:none takes the other out of the Tab order, the reading order and find-in-page):
//   .v--wide (from 64rem, and on paper): one plain line; the name is the link to the record;
//   .v--narrow (below 64rem): a native <details> whose <summary> is the compact row.
// Both are made of the parts below. `pre` ("w" or "n") begins every id of a drawing, so no id is
// on the page twice. One status tag says where the visit stands; the marks appear only while
// someone must act. (cr-8-T19, DS-60) At most one filled button, the next step for the status;
// admin and assistant check in, mark a no-show, confirm, cancel, correct and move to another
// doctor; a doctor only sends a patient in and marks them seen. Every control is a link or a POST
// form that works without script.
import {
  paths,
  portalPaths,
  type BookingRowPortalFields,
  type BookingRowVM,
  type MatchRowVM,
  type StaffRef,
} from '@clinic/shared/core'
import { Fragment, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../components/icons.js'
import { Code, PatientNo } from '../../components/portal-chrome.js'
import { ActionForm, Born, Csrf, LangName, Tel, reasonName, type StaffCtx } from './parts.js'
import { visitsDict } from '../../i18n/visits.js'
import { useStaff, type StaffView } from './view.js'

export type PortalBooking = BookingRowVM & BookingRowPortalFields

/** A row the cr-8 backend fills (openapi 1.9.0): it carries the visit status. */
export const isPortalBooking = (b: BookingRowVM): b is PortalBooking => 'visitStatus' in b

export interface VisitRowProps {
  ctx: StaffCtx
  b: PortalBooking
  csrf: string
  /** The day path the POSTs return to. */
  back: string
  doctors: readonly StaffRef[]
}
type Drawing = 'w' | 'n'

/** DS-115: exactly one tag, one of six words. When the patient came is under the time. */
export function StatusTag({ b }: { b: PortalBooking }): ReactElement {
  const { t } = useStaff()
  const v = t.visit.status
  switch (b.visitStatus) {
    case 'cancelled':
      return (
        <span className="tag tag--bad">
          {b.cancelledBy === 'patient' ? t.day.cancelledByPatient : t.day.cancelled}
        </span>
      )
    case 'arrived':
      return <span className="tag tag--held">{v.arrived}</span>
    case 'in_exam':
      return <span className="tag tag--on">{v.in_exam}</span>
    case 'seen':
      return (
        <span className="tag">
          <Icon name="check" />
          {v.seen}
        </span>
      )
    case 'no_show':
      return <span className="tag tag--bad">{v.no_show}</span>
    default:
      return <span className="tag">{v.booked}</span>
  }
}

/** What a button on the row is described with, beside a record: the visit's time. */
const timeId = (pre: Drawing, b: PortalBooking): string => `${pre}-t-${String(b.id)}`

function Time({ b, pre }: { b: PortalBooking; pre: Drawing }): ReactElement {
  const s = useStaff()
  return (
    <span id={timeId(pre, b)} className="v__time">
      {s.time(b.startsAt)}
      {b.arrivedAt === null ? null : <small>{s.t.visit.arrivedAt(s.time(b.arrivedAt))}</small>}
    </span>
  )
}

export const nameOf = (b: PortalBooking): string =>
  b.patient === null ? b.name : `${b.patient.first} ${b.patient.last}`

const unconfirmed = (b: PortalBooking): boolean => b.visitStatus === 'booked' && !b.confirmed

function Unconfirmed(): ReactElement {
  return <span className="tag tag--new">{useStaff().t.day.newTag}</span>
}

/** The marks that need action, only where they apply. In the compact drawing "not confirmed" is
 *  already on the closed row. */
function Marks({ b, pre }: { b: PortalBooking; pre: Drawing }): ReactElement | null {
  const { t } = useStaff()
  const marks: ReactElement[] = []
  // (cr-11-T131, BA-146) Its day was closed over it: first, for someone must phone.
  if (b.mustChange === true && b.visitStatus !== 'cancelled')
    marks.push(
      <span key="m" className="tag tag--move">
        <Icon name="warn" />
        {t.visit.mustChange}
      </span>,
    )
  if (pre === 'w' && unconfirmed(b)) marks.push(<Unconfirmed key="u" />)
  if (b.patient === null && b.visitStatus !== 'cancelled') marks.push(<RecordMark key="r" b={b} />)
  // (bug cr-11-sit2-functional-2-04, BA-93) A name the migration split. A linked visit is listed
  // under its record's name, which has a mark of its own on the record.
  if (b.nameCheck === true && b.patient === null && b.visitStatus !== 'cancelled')
    marks.push(
      <span key="n" className="tag tag--off">
        {t.row.nameCheck}
      </span>,
    )
  if (b.surgeryHint === 'yes' || b.surgeryHint === 'unsure')
    marks.push(
      <span key="s" className="tag">
        <Icon name="info" />
        {t.visit.possibleSurgery}
      </span>,
    )
  if (b.abroad && b.phone.trim() !== '')
    marks.push(
      <span key="a" className="tag tag--off">
        {t.row.abroad}
      </span>,
    )
  return marks.length === 0 ? null : <p className="v__marks">{marks}</p>
}

/** (cr-11-T129, R70a) What the list says of the record of an unlinked visit. The server sends a
 *  doctor no match; what it sends is not drawn for one either. */
const matchOf = (s: StaffView, b: PortalBooking) => (s.acts ? (b.match ?? null) : null)

/** (cr-11-T129, DS-161, BA-143) One of three marks, all of them "not linked": the likely record,
 *  how many records are possible, none found. Without a match, "not linked" as before. */
function RecordMark({ b }: { b: PortalBooking }): ReactElement {
  const s = useStaff()
  const v = s.t.visit
  const m = matchOf(s, b)
  return (
    <span className={m?.kind === 'likely' ? 'tag tag--likely' : 'tag tag--off'}>
      {m === null
        ? v.notLinked
        : m.kind === 'possible'
          ? v.match.possible(s.n(m.count), m.count === 1)
          : v.match[m.kind]}
    </span>
  )
}

const MARKS = {
  unverified: 'tag tag--off',
  duplicate: 'tag tag--new',
  archived: 'tag tag--off',
} as const

/** One record of the match: only what R70a lists, so never a phone or an email. (bug
 *  cr-11-sit3-accessibility-2-1) A group named by its record; its button and link, whose words are
 *  the same for every record, are described by the record and the visit's time. */
function MatchRecord({
  b,
  pre,
  m,
  csrf,
  back,
  tag,
  other,
}: {
  b: PortalBooking
  pre: Drawing
  m: MatchRowVM
  csrf: string
  back: string
  tag: ReactNode
  other: ReactNode
}): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const v = t.visit
  const p = t.patients
  const id = `${pre}-m-${String(b.id)}-${String(m.id)}`
  const who = `${id} ${id}-n`
  return (
    <div className="match__rec" role="group" aria-labelledby={who}>
      <p className="match__head">
        {tag}
        <b id={id}>
          <bdi className="name-wrap">
            {m.first} {m.last}
          </bdi>
        </b>
        <span id={`${id}-n`}>
          {v.number} <PatientNo value={m.number} lang={lang} />
        </span>
        <Born p={m} />
        {m.mark === null ? (
          <span className="tag tag--held">
            <Icon name="check" />
            {p.verified}
          </span>
        ) : (
          <span className={MARKS[m.mark]}>{p[m.mark]}</span>
        )}
      </p>
      <p className="match__same">
        <b>{v.match.same}</b> {m.same.map((k) => v.match.what[k]).join(t.sep)}
        {m.conflict ? `. ${v.match.conflict}` : null}
      </p>
      <div className="btn-row">
        {m.mark === 'archived' ? null : (
          <ActionForm
            action={portalPaths.staff.link(lang, b.id)}
            csrf={csrf}
            label={v.match.link}
            describedBy={`${who} ${timeId(pre, b)}`}
            // (bug cr-11-sit10-functional-2) the same list again, with its doctor
            hidden={{ patient: String(m.id), only: 'link', back }}
          />
        )}
        <a
          className="btn btn--quiet btn--s"
          href={portalPaths.staff.patient(lang, m.id)}
          aria-describedby={who}
        >
          {v.openVisitRecord}
        </a>
        {other}
      </div>
    </div>
  )
}

/** (cr-11-T129, DS-161, R70a) The records an unlinked visit may belong to, at the head of the opened
 *  visit. Nothing is linked until a button is pressed, and the button only links. The button is
 *  outlined: the row's one filled button stays "Check in" (DS-67). */
function Match({
  b,
  csrf,
  back,
  pre,
}: {
  b: PortalBooking
  csrf: string
  back: string
  pre: Drawing
}): ReactElement | null {
  const s = useStaff()
  const m = matchOf(s, b)
  if (m === null || b.patient !== null) return null
  const [first, ...more] = m.rows
  const other = (
    <a
      className="btn btn--quiet btn--s"
      href={portalPaths.staff.link(s.lang, b.id)}
      aria-describedby={timeId(pre, b)}
    >
      {s.t.visit.match.other}
    </a>
  )
  if (first !== undefined && more.length === 0)
    return (
      <div className="match">
        <MatchRecord
          b={b}
          pre={pre}
          m={first}
          csrf={csrf}
          back={back}
          tag={<RecordMark b={b} />}
          other={other}
        />
      </div>
    )
  return (
    <div className="match">
      <p className="match__head">
        <RecordMark b={b} />
      </p>
      {m.rows.map((r) => (
        <MatchRecord
          key={r.id}
          b={b}
          pre={pre}
          m={r}
          csrf={csrf}
          back={back}
          tag={null}
          other={null}
        />
      ))}
      <div className="btn-row">{other}</div>
    </div>
  )
}

/** (cr-11-T146, R70a, BA-143, DS-161) Whose record the visit is linked to, for whoever may correct
 *  it, until it is seen. */
const linkedOf = (s: StaffView, b: PortalBooking) =>
  s.acts && b.visitStatus !== 'seen' && b.visitStatus !== 'cancelled' ? b.patient : null

function Linked({ b, pre }: { b: PortalBooking; pre: Drawing }): ReactElement | null {
  const s = useStaff()
  const p = linkedOf(s, b)
  if (p === null) return null
  const { visit: v } = s.t
  const id = `${pre}-l-${String(b.id)}`
  const about = `${id} ${id}-n ${timeId(pre, b)}`
  return (
    <div className="match match--linked">
      <p className="match__head">
        <b className="noprint" id={id}>
          <bdi className="name-wrap">
            {p.first} {p.last}
          </bdi>
        </b>
        <span id={`${id}-n`}>
          {v.number} <PatientNo value={p.number} lang={s.lang} />
        </span>
      </p>
      <div className="btn-row noprint">
        <a
          className="btn btn--line btn--s"
          href={portalPaths.staff.link(s.lang, b.id)}
          aria-describedby={about}
        >
          {v.wrong.another}
        </a>
        <a
          className="btn btn--quiet btn--s"
          href={portalPaths.staff.unlink(s.lang, b.id)}
          aria-describedby={about}
        >
          {v.wrong.remove}
        </a>
      </div>
    </div>
  )
}

function WithAndPhone({ b }: { b: PortalBooking }): ReactElement {
  return (
    <>
      <p className="v__with">
        <bdi>{b.doctor.name}</bdi>
      </p>
      <p className="v__tel">
        <Tel phone={b.phone} />
      </p>
    </>
  )
}

/** An amount in tomans with grouped digits (٬ in Persian). */
const money = (s: StaffView, x: number): string => {
  const g = s.digits(Math.round(x).toLocaleString('en-US'))
  return s.lang === 'fa' ? g.replace(/,/g, '٬') : g
}

/** The payment and the doctor's change of the fee (R79, R80); null when there is nothing to say. */
function paymentOf(s: StaffView, b: PortalBooking): ReactNode {
  const v = s.t.visit
  if (b.visitStatus === 'cancelled') return null
  const paid =
    b.payment !== null ? (
      b.payment.amount === null || b.payment.state === 'unpaid' ? (
        v.payment[b.payment.state]
      ) : (
        <>
          {v.payment[b.payment.state]}: <bdi>{v.fee.amount(money(s, b.payment.amount))}</bdi>
        </>
      )
    ) : ['arrived', 'in_exam', 'seen'].includes(b.visitStatus) ? (
      v.notRecorded
    ) : null
  if (b.fee === null) return paid
  const change =
    b.fee.kind === 'adjust' && b.fee.percent !== null
      ? v.fee.percent(s.n(b.fee.percent))
      : b.fee.kind === 'adjust' && b.fee.amount !== null
        ? v.fee.amount(money(s, b.fee.amount))
        : null
  return (
    <>
      {paid}
      {paid === null ? null : ' · '}
      {b.fee.kind === 'free' ? v.fee.free : v.fee.adjust}{' '}
      <bdi>{v.fee.by(b.fee.by?.login.name ?? b.doctor.name, b.fee.why)}</bdi>
      {change === null ? null : (
        <>
          {': '}
          <bdi>{change}</bdi>
        </>
      )}
    </>
  )
}

/** The rest of the booking: behind "More" on the line, standing open in the compact row. */
function Facts({ ctx, b, cls }: { ctx: StaffCtx; b: PortalBooking; cls: string }): ReactElement {
  const s = useStaff()
  const { t, lang } = s
  const v = t.visit
  const p = b.patient
  const pay = paymentOf(s, b)
  const facts: [string, ReactNode][] = []
  // The number is in the block above when the link can be corrected.
  if (p !== null && linkedOf(s, b) === null)
    facts.push([v.number, <PatientNo key="n" value={p.number} lang={lang} />])
  else if (p === null && b.patientNumberHint !== null)
    facts.push([v.facts.typed, `${s.digits(b.patientNumberHint)} ${v.notChecked}`])
  facts.push([
    v.facts.reason,
    <>
      {reasonName(ctx, t, b.reason)} ·{' '}
      {b.child ? (b.age === null ? t.row.childNoAge : t.row.child(s.n(b.age))) : t.row.adult} ·{' '}
      <LangName lang={b.lang} />
    </>,
  ])
  if (p !== null && p.stage !== 'none') facts.push([v.stage, t.patients.stages[p.stage]])
  if (pay !== null) facts.push([v.facts.payment, pay])
  facts.push([v.facts.reference, <Code key="c">{s.reference(b.reference)}</Code>])
  if (b.source === 'staff') facts.push([v.facts.source, t.row.byOffice])
  if (b.referralName !== '') facts.push([v.facts.referral, <bdi key="f">{b.referralName}</bdi>])
  if ((b.email ?? '') !== '')
    facts.push([
      v.facts.email,
      <bdi key="e" dir="ltr">
        {b.email}
      </bdi>,
    ])
  if (b.note !== '')
    facts.push([
      v.facts.note,
      <bdi key="t" dir="auto">
        {b.note}
      </bdi>,
    ])
  return (
    <dl className={cls}>
      {facts.map(([dt, dd]) => (
        <Fragment key={dt}>
          <dt>{dt}</dt>
          <dd>{dd}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** The one main button and the menu of the rest. */
function Actions({
  b,
  csrf,
  back,
  doctors,
  pre,
}: Omit<VisitRowProps, 'ctx'> & { pre: Drawing }): ReactElement | null {
  const s = useStaff()
  const { t, lang } = s
  const v = t.visit
  const p = b.patient
  const status = b.visitStatus
  const here = status === 'arrived' || status === 'in_exam' || status === 'seen'
  const state = (to: 'in_exam' | 'seen' | 'no_show' | 'booked', label: string, cls = '') => (
    <ActionForm
      key={to}
      action={portalPaths.staff.visitState(lang, b.id)}
      csrf={csrf}
      label={label}
      className={cls}
      hidden={{ state: to, back }}
    />
  )
  const pay = (cls?: string) =>
    // (cr-9-T4, bug cr-8-audience-1-p1-2) a checked-in visit's payment form on its record
    p === null ? null : (
      <a
        key="pay"
        className={cls}
        href={`${portalPaths.staff.section(lang, p.id, 'visits')}#pay-${String(b.id)}`}
      >
        {b.payment === null ? visitsDict(lang).payment.record : visitsDict(lang).payment.correct}
      </a>
    )
  const main =
    status === 'booked' && s.acts ? (
      <ActionForm
        action={portalPaths.staff.checkIn(lang, b.id)}
        csrf={csrf}
        label={v.checkIn}
        className="btn btn--s"
        hidden={{ back }}
      />
    ) : status === 'arrived' ? (
      state('in_exam', v.toExam, 'btn btn--s')
    ) : status === 'in_exam' ? (
      state('seen', v.seenDo, 'btn btn--s')
    ) : status === 'seen' && s.acts ? (
      pay('btn btn--line btn--s')
    ) : status === 'no_show' && s.acts ? (
      state('booked', v.backToBooked, 'btn btn--line btn--s')
    ) : null

  const rest: ReactElement[] = []
  if (status === 'booked' && s.acts) {
    if (!b.confirmed)
      rest.push(
        <ActionForm
          key="ok"
          action={s.path(paths.staff.confirmBooking(b.id))}
          csrf={csrf}
          label={t.day.confirm}
          className=""
        />,
      )
    rest.push(state('no_show', v.noShow))
    rest.push(
      <a key="x" href={s.path(paths.staff.cancelBooking(b.id))} data-dialog-link="">
        {t.day.cancel}
      </a>,
    )
  }
  // (cr-11-T133, BA-158, DS-185) Another day, time or doctor: only while the server says it may.
  if (b.canMove === true && s.acts)
    rest.push(
      <a key="tm" href={portalPaths.staff.time(lang, b.id)}>
        {v.time.title}
      </a>,
    )
  if (s.acts && here && status !== 'seen') {
    const link = pay()
    if (link !== null) rest.push(link)
  }
  if (s.acts && status !== 'cancelled' && status !== 'no_show')
    rest.push(
      <a key="ed" href={s.path(paths.staff.edit('bookings', b.id))}>
        {t.day.edit}
      </a>,
    )
  const others = doctors.filter((d) => d.id !== b.doctor.id && d.role === 'doctor')
  if (status === 'booked' && s.acts && others.length > 0) {
    const id = `${pre}-mv-${String(b.id)}`
    rest.push(
      <details key="mv" className="move">
        <summary>{v.move}</summary>
        <form method="post" action={portalPaths.staff.move(lang, b.id)} className="move__form">
          <Csrf value={csrf} />
          <input type="hidden" name="back" value={back} />
          <label className="label small" htmlFor={id}>
            {v.moveTo}
          </label>
          <select className="input" id={id} name="doctor" required>
            {others.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.name}
              </option>
            ))}
          </select>
          <button className="btn btn--line btn--s" type="submit" data-sending={t.sending}>
            {v.moveDo}
          </button>
        </form>
      </details>,
    )
  }
  const record = (cls?: string) =>
    p === null ? null : (
      <a key="rec" className={cls} href={portalPaths.staff.patient(lang, p.id)}>
        {v.openVisitRecord}
      </a>
    )
  const inMenu = pre === 'w' ? record() : null
  if (inMenu !== null) rest.push(inMenu)
  const first = pre === 'n' ? record('btn btn--quiet btn--s') : null
  if (main === null && first === null && rest.length === 0) return null
  return (
    <div className="v__act">
      {first}
      {main}
      {rest.length === 0 ? null : (
        <details className="vmenu" data-menu="">
          <summary aria-label={v.menuFor(nameOf(b))}>
            <Icon name="dots" />
          </summary>
          <div className="me__panel">{rest}</div>
        </details>
      )}
    </div>
  )
}

const tone = (b: PortalBooking): string =>
  b.visitStatus === 'cancelled'
    ? ' v--cancelled v--done'
    : b.visitStatus === 'in_exam'
      ? ' v--now'
      : b.visitStatus === 'seen' || b.visitStatus === 'no_show'
        ? ' v--done'
        : ''

/** (change request c10-backend-developer-sealed-row; openapi 1.27.11, Q11 c) The visit of a deleted
 *  record, which stays for the day's totals. No live booking has an empty name, an empty phone and no
 *  record at once. */
const isClosed = (b: PortalBooking): boolean =>
  b.name === '' && b.phone === '' && b.patient === null

/** Such a visit: time, doctor, state, fee and payment. Nothing opens it and nothing acts on it. */
function ClosedVisit({ b }: { b: PortalBooking }): ReactElement {
  const s = useStaff()
  const pay = paymentOf(s, b)
  const parts = (pre: Drawing) => (
    <>
      <Time b={{ ...b, arrivedAt: null }} pre={pre} />
      <p className="v__status">
        <StatusTag b={b} />
      </p>
      <p className="v__with">
        <bdi>{b.doctor.name}</bdi>
      </p>
      {pay === null ? null : (
        <p className="v__pay">
          {s.t.visit.facts.payment}: {pay}
        </p>
      )}
    </>
  )
  return (
    <li className="visit" data-row={`b${String(b.id)}`}>
      <div className={`v v--wide v--closed${tone(b)}`}>{parts('w')}</div>
      <div className={`v v--narrow v--closed${tone(b)}`}>
        <div className="v__closed">{parts('n')}</div>
      </div>
    </li>
  )
}

export function VisitRow(props: VisitRowProps): ReactElement {
  return isClosed(props.b) ? <ClosedVisit b={props.b} /> : <OpenVisit {...props} />
}

function OpenVisit(props: VisitRowProps): ReactElement {
  const { ctx, b } = props
  const { t, lang } = useStaff()
  const name = <bdi className="name-wrap">{nameOf(b)}</bdi>
  return (
    <li className="visit" data-row={`b${String(b.id)}`}>
      <div className={`v v--wide${tone(b)}`}>
        <Time b={b} pre="w" />
        <p className="v__name">
          {b.patient === null ? (
            <span>{name}</span>
          ) : (
            <a href={portalPaths.staff.patient(lang, b.patient.id)}>{name}</a>
          )}
        </p>
        <p className="v__status">
          <StatusTag b={b} />
        </p>
        <WithAndPhone b={b} />
        <Actions {...props} pre="w" />
        <Marks b={b} pre="w" />
        <details className="more">
          <summary>{t.visit.more}</summary>
          <Match b={b} csrf={props.csrf} back={props.back} pre="w" />
          <Linked b={b} pre="w" />
          <Facts ctx={ctx} b={b} cls="kv v__more" />
        </details>
      </div>
      <details
        className={`v v--narrow${tone(b)}`}
        open={b.visitStatus === 'in_exam' ? true : undefined}
      >
        <summary className="v__sum">
          <Time b={b} pre="n" />
          <span className="v__head">
            <span className="v__name">
              <span>{name}</span>
            </span>
            <StatusTag b={b} />
            {unconfirmed(b) ? <Unconfirmed /> : null}
          </span>
          <span className="v__chev">
            <Icon name="down" />
          </span>
        </summary>
        <div className="v__body">
          <WithAndPhone b={b} />
          <Marks b={b} pre="n" />
          <Match b={b} csrf={props.csrf} back={props.back} pre="n" />
          <Linked b={b} pre="n" />
          <Facts ctx={ctx} b={b} cls="kv v__more" />
          <Actions {...props} pre="n" />
        </div>
      </details>
    </li>
  )
}
