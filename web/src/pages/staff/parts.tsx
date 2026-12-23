// What every staff page shares (W9; design-spec F8; mockups/staff.fa.html): the frame with the
// tabs and the sign-out form, the hidden CSRF field, the booking and request rows, Persian dates
// and numbers, and the fields of the staff forms. Persian only; nothing here reads the clock.
import {
  paths,
  type BookingRowVM,
  type FieldError,
  type FieldErrorCode,
  type FieldName,
  type FormValues,
  type Instant,
  type Phone,
  type Reason,
  type RequestRowVM,
  type SiteConfig,
  type StaffChromeVM,
  type TehranDate,
} from '@clinic/shared/core'
import { instantOf, type Lang } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import type { AreaSummary } from '../../components/context.js'
import { Icon } from '../../components/icons.js'
import { digits, formatPhone, telHref } from '../../format.js'
import { dayLabel, referenceLabel, timeLabel } from '../../format-time.js'
import { staffFa as t, staffRequired, type StaffDict } from '../../i18n/staff.js'

export interface StaffCtx {
  config: SiteConfig
  areas: readonly AreaSummary[]
}

export type StaffTab = 'day' | 'requests' | 'closures' | 'week' | null

export const n = (value: number): string => digits(String(value), 'fa')

/** "شنبه ۲۱ آذر ۱۴۰۵" for a Tehran day. */
export function dayWithYear(date: TehranDate): string {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(new Date(instantOf(date)))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${get('day')} ${get('month')} ${get('year')}`
}

export const dayOf = (date: TehranDate): string => dayLabel(instantOf(date), 'fa')
const SHORT = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran',
  day: 'numeric',
  month: 'long',
})
/** "۲۰ آذر": the day a request arrived, short enough for the time column. */
export const shortDay = (instant: Instant): string => SHORT.format(new Date(instant))
export const time = (instant: Instant): string => timeLabel(instant, 'fa')
/** "شنبه ۲۱ آذر، ساعت ۱۶:۳۰". */
export const when = (instant: Instant): string =>
  `${dayLabel(instant, 'fa')}، ساعت ${time(instant)}`
/** Latin "HH:mm" in Tehran, for a form value. */
export const hhmm = (instant: Instant): string => timeLabel(instant, 'en')

/** An Iranian number in the national form with Persian digits; any other as dialled, so the
 *  country code stays readable. */
export function phoneText(phone: Phone): string {
  return phone.startsWith('+98') ? formatPhone(phone, 'fa') : phone
}

/** The number keeps its digits in order (dir=ltr) and breaks between its groups only when it
 *  cannot fit, at 200% text on a phone (staff.css .tel; bug cr-8-sit1-accessibility-3). */
export function Tel({ phone }: { phone: Phone }): ReactElement {
  return (
    <a href={telHref(phone)}>
      <bdi dir="ltr" className="tel">
        {phoneText(phone)}
      </bdi>
    </a>
  )
}

export function reasonName(ctx: StaffCtx, reason: Reason): string {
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
}: {
  action: string
  csrf: string
  label: string
  className?: string
  describedBy?: string
  hidden?: Record<string, string>
}): ReactElement {
  return (
    <form method="post" action={action} className="act" data-staff-action="">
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

export function Notice({
  danger = false,
  icon = danger ? 'alert' : 'info',
  role,
  children,
}: {
  danger?: boolean
  icon?: 'alert' | 'info' | 'lock' | 'check'
  role?: 'alert' | 'status'
  children: ReactNode
}): ReactElement {
  return (
    <div className={danger ? 'notice notice--danger' : 'notice'} role={role}>
      <Icon name={icon} />
      <div className="stack-s">{children}</div>
    </div>
  )
}

function Tabs({ chrome, tab }: { chrome: StaffChromeVM; tab: StaffTab }): ReactElement {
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

/** The frame of a signed-in staff page. The two templates are the notices forms.js shows for
 *  an action with no answer (R32) and for a lost connection (design F8, "States"). */
export function StaffFrame({
  chrome,
  tab,
  children,
}: {
  chrome: StaffChromeVM
  tab: StaffTab
  children: ReactNode
}): ReactElement {
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header className="staff-top on-dark">
        <div className="wrap">
          <b>{t.title}</b>
          <span className="staff-who">
            <span className="small">{chrome.username}</span>
            <form method="post" action={paths.staff.signOut()}>
              <Csrf value={chrome.csrf} />
              <button type="submit">{t.signOut}</button>
            </form>
          </span>
        </div>
      </header>
      <Tabs chrome={chrome} tab={tab} />
      <main id="main" className="wrap staff-main" tabIndex={-1} data-staff-main="">
        {chrome.bookingsPaused ? <Notice icon="info">{<p>{t.bookingsPaused}</p>}</Notice> : null}
        {chrome.requestsPaused ? <Notice icon="info">{<p>{t.requestsPaused}</p>}</Notice> : null}
        {chrome.done === null ? null : (
          <Notice icon="check" role="status">
            <p>
              {chrome.done === 'corrected'
                ? t.done.corrected
                : tab === 'requests'
                  ? t.done.requestDeleted
                  : t.done.deleted}
            </p>
          </Notice>
        )}
        {children}
      </main>
      <template data-notice="staff-failed">
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" />
          <p>
            <b>{t.failed}</b> {t.failedRest}
          </p>
        </div>
      </template>
      <template data-notice="staff-offline">
        <div className="notice notice--danger" role="status">
          <Icon name="alert" />
          <p>
            <b>{t.offline}</b> {t.offlineRest}
          </p>
        </div>
      </template>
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
  const cancelled = b.status === 'cancelled'
  return (
    <div className="row__main">
      <p className="row__name">
        <bdi>{b.name}</bdi>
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
        {b.abroad ? <span className="tag">{t.row.abroad}</span> : null}
      </p>
      <p className="row__meta">
        {withDay ? <span>{when(b.startsAt)}</span> : null}
        <Tel phone={b.phone} />
        <span>{reasonName(ctx, b.reason)}</span>
        <span>
          {b.child ? (b.age === null ? t.row.childNoAge : t.row.child(n(b.age))) : t.row.adult}
        </span>
        <span>
          <LangName lang={b.lang} />
        </span>
        {b.source === 'staff' ? <span>{t.row.byOffice}</span> : null}
        <span>
          {t.row.reference('')}
          <bdi>{referenceLabel(b.reference, 'fa')}</bdi>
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

/** The actions on a booking row: confirm, cancel, correct (design F8). */
export function BookingActions({
  b,
  csrf,
}: {
  b: BookingRowVM
  csrf: string
}): ReactElement | null {
  if (b.status === 'cancelled') return null
  return (
    <div className="row__act">
      {b.confirmed ? null : (
        <ActionForm
          action={paths.staff.confirmBooking(b.id)}
          csrf={csrf}
          label={t.day.confirm}
          className="btn btn--s"
        />
      )}
      <a
        className="btn btn--line btn--s"
        href={paths.staff.cancelBooking(b.id)}
        data-dialog-link=""
      >
        {t.day.cancel}
      </a>
      <a className="btn btn--quiet btn--s" href={paths.staff.edit('bookings', b.id)}>
        {t.day.edit}
      </a>
    </div>
  )
}

function countryName(country: RequestRowVM['country']): string | null {
  if (country === null) return null
  if ('other' in country) return country.other
  try {
    return new Intl.DisplayNames(['fa'], { type: 'region' }).of(country.code) ?? country.code
  } catch {
    return country.code
  }
}

/** A request row's details (R31): a request from abroad shows the country and the way to be
 *  reached in Persian and never a "call by" day. */
export function RequestMain({ ctx, r }: { ctx: StaffCtx; r: RequestRowVM }): ReactElement {
  const country = countryName(r.country)
  return (
    <div className="row__main">
      <p className="row__name">
        <bdi>{r.name}</bdi>
        {r.status === 'new' ? <span className="tag tag--new">{t.day.newTag}</span> : null}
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
        <span>{reasonName(ctx, r.reason)}</span>
        <span>
          <LangName lang={r.lang} />
          {country === null ? null : <>، {country}</>}
        </span>
        {r.abroad ? (
          <span>
            {t.requests.via} {t.requests.ways[r.via]}
          </span>
        ) : null}
        {r.preferredDays.length === 0 ? null : (
          <span>
            {t.requests.days} {r.preferredDays.map((d) => t.weekdays[d]).join('، ')}
          </span>
        )}
        {r.promiseDay === null || r.abroad ? null : (
          <span>
            {t.requests.callBy} {dayOf(r.promiseDay)}
          </span>
        )}
        <span>
          {t.row.reference('')}
          <bdi>{referenceLabel(r.reference, 'fa')}</bdi>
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

export function RequestActions({ r, csrf }: { r: RequestRowVM; csrf: string }): ReactElement {
  return (
    <div className="row__act">
      {r.status === 'new' ? (
        <ActionForm
          action={paths.staff.markRequest(r.id, 'called')}
          csrf={csrf}
          label={t.requests.markCalled}
          className="btn btn--s"
        />
      ) : null}
      {r.status === 'closed' ? null : (
        <a className="btn btn--line btn--s" href={paths.staff.bookRequest(r.id)}>
          {t.requests.toBooking}
        </a>
      )}
      {r.status === 'called' ? (
        <ActionForm
          action={paths.staff.markRequest(r.id, 'closed')}
          csrf={csrf}
          label={t.requests.close}
          className="btn btn--quiet btn--s"
        />
      ) : null}
      <a className="btn btn--quiet btn--s" href={paths.staff.edit('requests', r.id)}>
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
  return (
    <li className="row">
      <span className="row__time small">
        {shortDay(r.createdAt)}
        <br />
        {time(r.createdAt)}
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
export const message = (f: StaffForm, e: FieldError): string =>
  f.messages[e.field]?.[e.code] ?? staffRequired

export function FieldErr({ f, field }: { f: StaffForm; field: FieldName }): ReactElement | null {
  const e = errorFor(f, field)
  return e === undefined ? null : (
    <p className="error" id={`${fid(f, field)}-e`}>
      <Icon name="alert" />
      {message(f, e)}
    </p>
  )
}

export function invalid(f: StaffForm, field: FieldName) {
  const e = errorFor(f, field) !== undefined
  return {
    'aria-invalid': e ? true : undefined,
    'aria-describedby': e ? `${fid(f, field)}-e` : undefined,
  } as const
}

/** State 06's summary on a staff form: each problem a link to its field. */
export function Summary({ f, dict }: { f: StaffForm; dict: StaffDict }): ReactElement | null {
  if (f.errors.length === 0) return null
  return (
    <div className="errsum" role="alert" tabIndex={-1} data-focus="summary">
      <h2>{dict.bookingForm.summary(n(f.errors.length))}</h2>
      <ul>
        {f.errors.map((e) => (
          <li key={e.field}>
            <a href={`#${fid(f, e.field)}`}>{message(f, e)}</a>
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

function LangName({ lang }: { lang: Lang }): ReactElement {
  const name = t.row.langs[lang]
  return BOLD[lang] ? <b>{name}</b> : <>{name}</>
}
