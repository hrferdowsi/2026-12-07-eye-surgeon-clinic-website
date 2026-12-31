// What every staff page shares (W9; design-spec F8; mockups/staff.fa.html): the frame with the
// tabs and the sign-out form, the hidden CSRF field, the booking and request rows, and the
// fields of the staff forms. Nothing here reads the clock. (cr-8-T14a) Every part reads the
// page's language, dates, paths and role from the staff view (view.tsx): Persian or English,
// in the cr-7 frame or the portal chrome; a doctor gets no booking, cancel, edit, delete,
// closure or call-request control.
import {
  jalaliOf,
  nameFor,
  paths,
  portalPaths,
  type BookingRowVM,
  type FieldError,
  type FieldErrorCode,
  type FieldName,
  type FormValues,
  type Instant,
  type PatientRowVM,
  type PersonNames,
  type PersonRef,
  type Phone,
  type Reason,
  type RequestRowVM,
  type SiteConfig,
  type StaffChromeVM,
} from '@clinic/shared/core'
import type { Lang } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Icon } from '../../components/icons.js'
import { Notice as MessageBox, type NoticeProps } from '../../components/notice.js'
import { Code, Count, PatientNo, PortalFrame } from '../../components/portal-chrome.js'
import { portalDict, type PortalSection } from '../../i18n/portal.js'
import { foreignLandline } from '../../components/phone-field.js'
import { telHref } from '../../format.js'
import { dict } from '../../i18n/index.js'
import { timeLabel } from '../../format-time.js'
import type { StaffDict } from '../../i18n/staff.js'
import { switchesDict } from '../../i18n/switches.js'
import { useStaff, type AnyStaffChrome } from './view.js'

export interface StaffCtx {
  config: SiteConfig
  areas: readonly AreaSummary[]
}

/** (cr-8-T14b) `patients`: the search page in the portal chrome (the Patients section). */
export type StaffTab =
  | 'day'
  | 'requests'
  | 'change'
  | 'adminRequests'
  | 'closures'
  | 'week'
  | 'patients'
  | 'hours'
  | 'messages'
  | 'admin'
  | 'home'
  | 'switches'
  | null

/** Latin "HH:mm" in Tehran, for a form value. */
export const hhmm = (instant: Instant): string => timeLabel(instant, 'en')

/** The number keeps its digits in order (dir=ltr) and breaks between its groups only when it
 *  cannot fit, at 200% text on a phone (staff.css .tel; bug cr-8-sit1-accessibility-3). */
/** A phone as a tap-to-call link; nothing at all when no phone is recorded (bugs
 *  cr-8-sit5-regression-1, -functional-2: never an empty `tel:` link). */
export function Tel({ phone }: { phone: Phone }): ReactElement | null {
  const s = useStaff()
  if (phone.trim() === '') return null
  return (
    <a href={telHref(phone)}>
      <bdi dir="ltr" className="tel">
        {s.phone(phone)}
      </bdi>
    </a>
  )
}

/** (cr-11-T146, T133) A sentence with names and numbers in it: each stands in a part of its own, so
 *  a Latin name in a Persian sentence does not turn what follows it round. */
export function Filled({
  text,
  parts,
}: {
  text: string
  parts: Readonly<Record<string, ReactNode>>
}): ReactElement {
  return (
    <>{text.split(/\{(\w+)\}/).map((x, i) => (i % 2 === 0 ? x : <bdi key={x}>{parts[x]}</bdi>))}</>
  )
}

/** (cr-11-T176, Q25, BA-167) Whom a booking or a request is for, in the page's language: the record it
 *  is linked to, else the names of the row itself, whose `name` is always as typed. */
export function rowName(
  lang: Lang,
  r: {
    name: string
    person?: PersonNames | null | undefined
    patient?: PersonNames | null | undefined
  },
): string {
  const who = r.patient ?? r.person ?? null
  return who === null ? r.name : nameFor(lang, who) || r.name
}

/** The {name} and {number} of a record, for `Filled`. */
export function RecordIn({
  text,
  person: p,
}: {
  text: string
  person: Pick<PersonRef, 'first' | 'last' | 'firstEn' | 'lastEn' | 'number'>
}): ReactElement {
  const { lang } = useStaff()
  return (
    <Filled
      text={text}
      parts={{
        name: nameFor(lang, p),
        number: <PatientNo value={p.number} lang={lang} />,
      }}
    />
  )
}

/** (bug cr-8-sit3-functional-1; R60, P16) A patient's birth year: Jalali on a Persian page,
 *  Gregorian on an English one, from `birth` (openapi 1.10.0); `birthYear` only when the server
 *  sends no `birth`. */
export function birthYearOf(
  p: Pick<PatientRowVM, 'birth' | 'birthYear'>,
  lang: 'fa' | 'en',
): number | null {
  const birth = p.birth ?? null
  if (birth === null) return p.birthYear
  return lang === 'fa' ? jalaliOf(birth).year : Number(birth.slice(0, 4))
}

/** "Born 1367" / «متولد ۱۳۶۷» in the page's calendar and digits, or nothing. */
export function Born({ p }: { p: Pick<PatientRowVM, 'birth' | 'birthYear'> }): ReactElement | null {
  const s = useStaff()
  const year = birthYearOf(p, s.lang)
  return year === null ? null : <span>{s.t.patients.born(s.n(year))}</span>
}

/** A booking's reason as the office reads it: an area's name, the routine check or the check-up
 *  after an operation (cr-8, openapi Reason; bug cr-8-T29-regression-3), else "Something else". */
export function reasonName(ctx: StaffCtx, t: StaffDict, reason: Reason): string {
  if (reason === 'routine') return t.row.routine
  if (reason === 'post-op') return t.row.postOp
  return ctx.areas.find((a) => a.id === reason)?.name ?? t.row.other
}

/** The hidden CSRF field every staff form carries (architecture section 6). */
export function Csrf({ value }: { value: string }): ReactElement {
  return <input type="hidden" name="csrf" value={value} />
}

/** A one-button action form (confirm, mark, reopen): sent by forms.js with the 15 s rule (R32). */
export function ActionForm({
  action,
  csrf,
  label,
  className = 'btn btn--line btn--s',
  describedBy,
  hidden,
  plain = false,
}: {
  action: string
  csrf: string
  label: string
  className?: string
  describedBy?: string
  hidden?: Record<string, string>
  /** (bug cr-8-sit7-accessibility-1) The answer is a page of its own (the one-time password),
   *  not this page again: the browser sends it, as without script. */
  plain?: boolean
}): ReactElement {
  const { t } = useStaff()
  return (
    <form method="post" action={action} className="act" data-staff-action={plain ? undefined : ''}>
      <Csrf value={csrf} />
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        className={className}
        type="submit"
        data-sending={t.sending}
        aria-describedby={describedBy}
      >
        {label}
      </button>
    </form>
  )
}

/** The message box (components/notice.tsx) in the language of the staff page. `focus`: (bug
 *  cr-8-sit4-accessibility-2) a refusal the page comes back with takes focus, as an error
 *  summary does (design-spec "Accessibility"). */
export function Notice({
  focus = false,
  ...rest
}: Omit<NoticeProps, 'lang' | 'focus'> & { focus?: boolean }): ReactElement {
  const s = useStaff()
  return (
    <MessageBox
      {...rest}
      lang={s.lang}
      focus={focus ? 'summary' : undefined}
      // (bug cr-11-sit7-accessibility-2) without the script too; it comes before a summary there
      // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the refusal
      autoFocus={focus}
    />
  )
}

function Tabs({ chrome, tab }: { chrome: StaffChromeVM; tab: StaffTab }): ReactElement {
  const { t, n } = useStaff()
  const items: { key: Exclude<StaffTab, null>; href: string; label: string }[] = [
    { key: 'day', href: paths.staff.today(), label: t.tabs.day },
    { key: 'requests', href: paths.staff.requests(), label: t.tabs.requests },
    { key: 'closures', href: paths.staff.closures(), label: t.tabs.closures },
    { key: 'week', href: paths.staff.week(), label: t.tabs.week },
  ]
  return (
    <nav className="tabs" aria-label={t.tabsLabel}>
      {items.map((i) => (
        <a key={i.key} href={i.href} aria-current={i.key === tab ? 'page' : undefined}>
          {i.label}
          {i.key === 'requests' && chrome.newRequests > 0 ? (
            <span className="count">
              <span aria-hidden="true">{n(chrome.newRequests)}</span>
              <span className="vh">{t.newCount(n(chrome.newRequests))}</span>
            </span>
          ) : null}
        </a>
      ))}
    </nav>
  )
}

/** The portal section each cr-7 page belongs to (staff.fa.html: closures and the week count
 *  sit under Office hours, the call requests under Requests). */
const SECTION: Record<Exclude<StaffTab, null>, PortalSection> = {
  day: 'staffVisits',
  requests: 'requests',
  // (cr-8-T40 part 2) the patients' changes of details and the requests to the admin
  change: 'requests',
  adminRequests: 'requests',
  closures: 'hours',
  week: 'hours',
  patients: 'patients',
  hours: 'hours',
  messages: 'messages',
  admin: 'admin',
  home: 'home',
  // (cr-11-T128) the list of online services stands among the pages of the office's hours
  switches: 'hours',
}

interface SubLink {
  key: string
  href: string
  label: string
  count: number
}

/** The tabs inside the Requests and Office hours sections (staff.fa.html#requests, #hours). A
 *  doctor has no Office hours section and may not close times, so a doctor's week page has none. */
function SubTabs({ tab }: { tab: StaffTab }): ReactElement | null {
  const s = useStaff()
  const chrome = s.portal
  if (chrome === null) return null
  const { t, lang } = s
  const role = chrome.me.role
  const c = chrome.counts
  let label: string
  let links: SubLink[]
  if (tab === 'requests' || tab === 'change' || tab === 'adminRequests') {
    label = t.requestTabs.label
    links = [
      {
        key: 'requests',
        href: portalPaths.staff.requests(lang),
        label: t.requestTabs.call,
        count: c?.callRequests ?? 0,
      },
      {
        key: 'change',
        href: portalPaths.staff.changeRequests(lang),
        label: t.requestTabs.change,
        count: c?.changeRequests ?? 0,
      },
      {
        key: 'adminRequests',
        href: portalPaths.staff.adminRequests(lang),
        label: role === 'admin' ? t.requestTabs.admin : t.requestTabs.adminOwn,
        // (cr-9-T4, bug cr-8-audience-1-p1-6; contract 1.20.0) each sub-tab shows its own part
        // of the section's count, so the three add up to it (the server sends 0 here for every
        // role but the admin)
        count: c?.adminRequests ?? 0,
      },
    ]
  } else if (
    (tab === 'closures' || tab === 'week' || tab === 'hours' || tab === 'switches') &&
    role !== 'doctor'
  ) {
    label = t.hoursTabs.label
    links = [
      { key: 'hours', href: portalPaths.staff.doctors(lang), label: t.hoursTabs.hours, count: 0 },
      {
        key: 'closures',
        href: s.path(paths.staff.closures()),
        label: t.hoursTabs.closures,
        count: 0,
      },
      {
        key: 'switches',
        href: portalPaths.staff.switches(lang),
        label: switchesDict(lang).title,
        count: 0,
      },
      { key: 'week', href: s.path(paths.staff.week()), label: t.hoursTabs.week, count: 0 },
    ]
  } else return null
  return (
    <nav className="tabs tabs--sub" aria-label={label}>
      {links.map((l) => (
        <a key={l.key} href={l.href} aria-current={l.key === tab ? 'page' : undefined}>
          {l.label}
          {l.count > 0 ? <Count n={l.count} lang={lang} /> : null}
        </a>
      ))}
    </nav>
  )
}

/** The ceilings reached today (R26a). */
function Paused({ chrome }: { chrome: AnyStaffChrome }): ReactElement {
  const { t } = useStaff()
  return (
    <>
      {chrome.bookingsPaused ? <Notice>{<p>{t.bookingsPaused}</p>}</Notice> : null}
      {chrome.requestsPaused ? <Notice>{<p>{t.requestsPaused}</p>}</Notice> : null}
    </>
  )
}

/** The notices forms.js shows for an action with no answer (R32) and for a lost connection
 *  (design F8, "States"). */
function Templates(): ReactElement {
  const { t } = useStaff()
  return (
    <>
      <template data-notice="staff-failed">
        <Notice kind="error" role="alert">
          <p>
            <b>{t.failed}</b> {t.failedRest}
          </p>
        </Notice>
      </template>
      <template data-notice="staff-offline">
        <Notice kind="warning" role="status">
          <p>
            <b>{t.offline}</b> {t.offlineRest}
          </p>
        </Notice>
      </template>
    </>
  )
}

/** The frame of a signed-in staff page: the portal chrome when the server sends it (cr-8-T14a;
 *  cr-7's `done` sentence, W13, in its one-shot notice), else the cr-7 staff frame. */
export function StaffFrame({
  chrome,
  tab,
  notice = null,
  ownNotice = false,
  children,
}: {
  chrome: AnyStaffChrome
  tab: StaffTab
  /** The page's own sentence in place of the general word of the one-shot notice. */
  notice?: string | null
  /** (cr-11-T146) The page says the one-shot notice itself, with the names it speaks of. */
  ownNotice?: boolean
  children: ReactNode
}): ReactElement {
  const s = useStaff()
  const { t } = s
  // The Worker sends the cr-7 pages a chrome of both types (cr-8-T18), so `done` comes with the
  // portal chrome too: its W13 sentence takes the place of the portal's generic notice.
  const done = 'done' in chrome ? chrome.done : null
  const doneText =
    done === null
      ? null
      : done === 'corrected'
        ? t.done.corrected
        : tab === 'requests'
          ? t.done.requestDeleted
          : t.done.deleted
  if (s.portal !== null)
    return (
      <PortalFrame
        ctx={{ config: s.config, lang: s.lang }}
        chrome={ownNotice ? { ...s.portal, notice: null } : s.portal}
        section={tab === null ? null : SECTION[tab]}
        subnav={<SubTabs tab={tab} />}
        staffMain
        notice={doneText ?? notice}
      >
        <Paused chrome={s.portal} />
        {children}
        <Templates />
      </PortalFrame>
    )
  const cr7 = chrome as StaffChromeVM
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header className="staff-top on-dark">
        <div className="wrap">
          <b>{t.title}</b>
          <span className="staff-who">
            <span className="small">{cr7.username}</span>
            <form method="post" action={paths.staff.signOut()}>
              <Csrf value={cr7.csrf} />
              <button type="submit">{t.signOut}</button>
            </form>
          </span>
        </div>
      </header>
      <Tabs chrome={cr7} tab={tab} />
      <main id="main" className="wrap staff-main" tabIndex={-1} data-staff-main="">
        <Paused chrome={cr7} />
        {doneText === null ? null : (
          <Notice kind="success" role="status">
            <p>{doneText}</p>
          </Notice>
        )}
        {/* (cr-9-T4, bug cr-8-accessibility-p3-1; 1.20.0) the one-shot notice of a staff page
            in the cr-7 frame too (the portal frame draws it in its own place) */}
        {doneText === null && cr7.notice != null ? (
          <Notice kind={cr7.notice === 'act_ended' ? 'information' : 'success'} role="status">
            <p>{portalDict(s.lang).notices[cr7.notice]}</p>
          </Notice>
        ) : null}
        {children}
      </main>
      <Templates />
    </>
  )
}

/** The tags and details of a booking row (R31). */
export function BookingMain({
  ctx,
  b,
  withDay = false,
}: {
  ctx: StaffCtx
  b: BookingRowVM
  withDay?: boolean
}): ReactElement {
  const s = useStaff()
  const { t, n } = s
  const cancelled = b.status === 'cancelled'
  return (
    <div className="row__main">
      <p className="row__name">
        <bdi>{rowName(s.lang, b)}</bdi>
        {cancelled ? (
          <span className="tag tag--bad">
            {b.cancelledBy === 'patient' ? t.day.cancelledByPatient : t.day.cancelled}
          </span>
        ) : b.confirmed ? (
          <span className="tag">
            <Icon name="check" />
            {t.day.confirmed}
          </span>
        ) : (
          <span className="tag tag--new">{t.day.newTag}</span>
        )}
        {b.abroad && b.phone.trim() !== '' ? <span className="tag">{t.row.abroad}</span> : null}
        {/* (BA-93) Until the booking is saved; a cancelled one cannot be. */}
        {b.nameCheck === true && !cancelled ? (
          <span className="tag tag--off">{t.row.nameCheck}</span>
        ) : null}
      </p>
      <p className="row__meta">
        {withDay ? <span>{s.when(b.startsAt)}</span> : null}
        <Tel phone={b.phone} />
        <span>{reasonName(ctx, t, b.reason)}</span>
        <span>
          {b.child ? (b.age === null ? t.row.childNoAge : t.row.child(n(b.age))) : t.row.adult}
        </span>
        <span>
          <LangName lang={b.lang} />
        </span>
        {b.source === 'staff' ? <span>{t.row.byOffice}</span> : null}
        <span>
          {t.row.reference('')}
          <Code>{s.reference(b.reference)}</Code>
        </span>
      </p>
      {b.note === '' ? null : (
        <p className="row__note">
          {t.row.note} <bdi dir="auto">{b.note}</bdi>
        </p>
      )}
    </div>
  )
}

/** The actions on a booking row: confirm, cancel, correct (design F8). None for a doctor
 *  (change request cr7-staff-route-actions). */
export function BookingActions({
  b,
  csrf,
}: {
  b: BookingRowVM
  csrf: string
}): ReactElement | null {
  const s = useStaff()
  const { t } = s
  if (b.status === 'cancelled' || !s.acts) return null
  return (
    <div className="row__act">
      {b.confirmed ? null : (
        <ActionForm
          action={s.path(paths.staff.confirmBooking(b.id))}
          csrf={csrf}
          label={t.day.confirm}
          className="btn btn--s"
        />
      )}
      <a
        className="btn btn--line btn--s"
        href={s.path(paths.staff.cancelBooking(b.id))}
        data-dialog-link=""
      >
        {t.day.cancel}
      </a>
      <a className="btn btn--quiet btn--s" href={s.path(paths.staff.edit('bookings', b.id))}>
        {t.day.edit}
      </a>
    </div>
  )
}

/** A request row's details (R31): a request from abroad shows the country and the way to be
 *  reached in the page's language and never a "call by" day. */
export function RequestMain({ ctx, r }: { ctx: StaffCtx; r: RequestRowVM }): ReactElement {
  const s = useStaff()
  const { t } = s
  const country =
    r.country === null ? null : 'other' in r.country ? r.country.other : s.country(r.country.code)
  return (
    <div className="row__main">
      <p className="row__name">
        <bdi>{rowName(s.lang, r)}</bdi>
        {r.status === 'new' ? <span className="tag tag--new">{t.requests.newTag}</span> : null}
        {r.status === 'called' ? (
          <span className="tag">
            <Icon name="check" />
            {t.requests.called}
          </span>
        ) : null}
        {r.status === 'closed' ? (
          <span className="tag tag--off">
            {r.bookingId === null ? t.requests.closedTag : t.row.booked}
          </span>
        ) : null}
        {r.abroad ? <span className="tag">{t.row.abroad}</span> : null}
        {r.cause === 'none_free' ? (
          <span className="tag tag--held">{t.requests.noneFree}</span>
        ) : null}
        {r.cause === 'paused' ? <span className="tag tag--held">{t.requests.paused}</span> : null}
      </p>
      <p className="row__meta">
        {r.phone === null ? null : <Tel phone={r.phone} />}
        {r.email === null ? null : (
          <span>
            {t.row.email} <bdi dir="ltr">{r.email}</bdi>
          </span>
        )}
        <span>{reasonName(ctx, t, r.reason)}</span>
        <span>
          <LangName lang={r.lang} />
          {country === null ? null : (
            <>
              {t.sep}
              {country}
            </>
          )}
        </span>
        {r.abroad ? (
          <span>
            {t.requests.via} {t.requests.ways[r.via]}
          </span>
        ) : null}
        {r.preferredDays.length === 0 ? null : (
          <span>
            {t.requests.days} {r.preferredDays.map((d) => t.weekdays[d]).join(t.sep)}
          </span>
        )}
        {r.promiseDay === null || r.abroad ? null : (
          <span>
            {t.requests.callBy} {s.dayOf(r.promiseDay)}
          </span>
        )}
        <span>
          {t.row.reference('')}
          <Code>{s.reference(r.reference)}</Code>
        </span>
      </p>
      {r.note === '' ? null : (
        <p className="row__note">
          {t.row.note} <bdi dir="auto">{r.note}</bdi>
        </p>
      )}
    </div>
  )
}

/** Mark called, turn into a booking, close, correct. None for a doctor (change request
 *  cr7-staff-route-actions). */
export function RequestActions({
  r,
  csrf,
}: {
  r: RequestRowVM
  csrf: string
}): ReactElement | null {
  const s = useStaff()
  const { t } = s
  if (!s.acts) return null
  return (
    <div className="row__act">
      {r.status === 'new' ? (
        <ActionForm
          action={s.path(paths.staff.markRequest(r.id, 'called'))}
          csrf={csrf}
          label={t.requests.markCalled}
          className="btn btn--s"
        />
      ) : null}
      {r.status === 'closed' ? null : (
        <a className="btn btn--line btn--s" href={s.path(paths.staff.bookRequest(r.id))}>
          {t.requests.toBooking}
        </a>
      )}
      {r.status === 'called' ? (
        <ActionForm
          action={s.path(paths.staff.markRequest(r.id, 'closed'))}
          csrf={csrf}
          label={t.requests.close}
          className="btn btn--quiet btn--s"
        />
      ) : null}
      <a className="btn btn--quiet btn--s" href={s.path(paths.staff.edit('requests', r.id))}>
        {t.day.edit}
      </a>
    </div>
  )
}

export function RequestRow({
  ctx,
  r,
  csrf,
}: {
  ctx: StaffCtx
  r: RequestRowVM
  csrf: string
}): ReactElement {
  const s = useStaff()
  return (
    <li className="row">
      <span className="row__time small">
        {s.shortDay(r.createdAt)}
        <br />
        {s.time(r.createdAt)}
      </span>
      <RequestMain ctx={ctx} r={r} />
      <RequestActions r={r} csrf={csrf} />
    </li>
  )
}

// ---------- Staff form fields ----------

export interface StaffForm {
  prefix: string
  values: FormValues
  errors: readonly FieldError[]
  messages: Partial<Record<string, Partial<Record<FieldErrorCode, string>>>>
}

export const fid = (f: StaffForm, field: FieldName) => `${f.prefix}-${field}`
export const val = (f: StaffForm, field: FieldName, fallback = ''): string => {
  const v = f.values[field]
  return typeof v === 'string' ? v : fallback
}
const errorFor = (f: StaffForm, field: FieldName) => f.errors.find((e) => e.field === field)
export const message = (f: StaffForm, e: FieldError, t: StaffDict): string =>
  f.messages[e.field]?.[e.code] ?? t.required

export function FieldErr({ f, field }: { f: StaffForm; field: FieldName }): ReactElement | null {
  const { t } = useStaff()
  const e = errorFor(f, field)
  return e === undefined ? null : (
    <p className="error" id={`${fid(f, field)}-e`}>
      <Icon name="stop" />
      {message(f, e, t)}
    </p>
  )
}

/** The field a refused form without a summary gives the focus to (DS-169), with the script and
 *  without it (bug cr-11-sit7-accessibility-2). */
export const focusField = (on: boolean) =>
  on ? ({ 'data-focus': 'field', autoFocus: true } as const) : {}

export function invalid(f: StaffForm, field: FieldName) {
  const e = errorFor(f, field) !== undefined
  return {
    'aria-invalid': e ? true : undefined,
    'aria-describedby': e ? `${fid(f, field)}-e` : undefined,
  } as const
}

/** State 06's summary on a staff form: each problem a link to its field. */
export function Summary({ f }: { f: StaffForm }): ReactElement | null {
  const { t, n, lang } = useStaff()
  if (f.errors.length === 0) return null
  const whole = dict(lang).forms.phone.errors.tel?.invalid
  return (
    // (bug cr-11-sit7-accessibility-2) without the script too
    // eslint-disable-next-line jsx-a11y/no-autofocus -- the design moves focus to the summary
    <div className="errsum" role="alert" tabIndex={-1} data-focus="summary" autoFocus>
      <h2>{t.bookingForm.summary(n(f.errors.length))}</h2>
      <ul>
        {f.errors.map((e) => (
          <li key={e.field}>
            <a href={`#${fid(f, e.field)}`}>
              {foreignLandline(f.values, e) ? whole : message(f, e, t)}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Input({
  f,
  field,
  label,
  optional,
  kind = 'text',
  fallback,
  className = 'input',
  maxLength,
  required = true,
}: {
  f: StaffForm
  field: FieldName
  label: string
  optional?: string
  kind?: 'text' | 'tel' | 'numeric'
  fallback?: string
  className?: string
  maxLength?: number
  required?: boolean
}): ReactElement {
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, field)}>
        {label}
        {optional === undefined ? null : (
          <>
            {' '}
            <span className="optional">{optional}</span>
          </>
        )}
      </label>
      <input
        className={className}
        id={fid(f, field)}
        name={field}
        type={kind === 'tel' ? 'tel' : 'text'}
        inputMode={kind === 'text' ? undefined : kind}
        autoComplete="off"
        maxLength={maxLength}
        required={required && optional === undefined ? true : undefined}
        defaultValue={val(f, field, fallback)}
        {...invalid(f, field)}
      />
      <FieldErr f={f} field={field} />
    </div>
  )
}

export function YesNo({
  f,
  field,
  legend,
  chosen,
}: {
  f: StaffForm
  field: FieldName
  legend: string
  chosen: string
}): ReactElement {
  const { t } = useStaff()
  const e = errorFor(f, field) !== undefined
  return (
    <fieldset
      className="field"
      id={fid(f, field)}
      tabIndex={e ? -1 : undefined}
      aria-describedby={e ? `${fid(f, field)}-e` : undefined}
    >
      <legend className="label">{legend}</legend>
      <div className="choices choices--row">
        {(['yes', 'no'] as const).map((v) => (
          <label className="choice" key={v}>
            {/* aria-invalid on each radio, as on the public forms; axe accepts it */}
            {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
            <input
              type="radio"
              name={field}
              value={v}
              required
              defaultChecked={chosen === v}
              aria-invalid={e ? true : undefined}
            />
            {v === 'yes' ? t.bookingForm.yes : t.bookingForm.no}
          </label>
        ))}
      </div>
      <FieldErr f={f} field={field} />
    </fieldset>
  )
}

export function NoteInput({ f, fallback }: { f: StaffForm; fallback?: string }): ReactElement {
  const { t } = useStaff()
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, 'note')}>
        {t.bookingForm.note} <span className="optional">{t.bookingForm.optional}</span>
      </label>
      <textarea
        className="input"
        id={fid(f, 'note')}
        name="note"
        maxLength={300}
        defaultValue={val(f, 'note', fallback)}
        {...invalid(f, 'note')}
      />
      <FieldErr f={f} field="note" />
    </div>
  )
}

/** BA-5: the language of a booking or request; any language other than Persian in bold, so the
 *  office sees at a glance that the patient may not speak Persian. */
const BOLD: Record<Lang, boolean> = { fa: false, en: true, ar: true, tg: true }

export function LangName({ lang }: { lang: Lang }): ReactElement {
  const { t } = useStaff()
  const name = t.row.langs[lang]
  return BOLD[lang] ? <b>{name}</b> : <>{name}</>
}
