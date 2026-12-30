// The ticket (design-spec S10, state 15; R21a, R22, R22a): the reference, weekday, date, time,
// office address and phone, and the R22 wording. (cr-11-T25; DS-107 to DS-109, DS-165) The patient's
// name, number and email only when the server sends them (Q6), never the reason or the note; whom
// the visit is with; two calendar controls; the office map beside it all from 48rem. The same
// ticket is the result of "check a booking" (states 11 and 18).
import { paths, type Lang, type TicketVM } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { LanguagesLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { OfficeMap } from '../components/map.js'
import { Decor } from '../components/drawings.js'
import { PrintButton, VisitSlip } from '../components/slip.js'
import { LinkList } from '../components/reading.js'
import { formatPhoneWithCode } from '../format.js'
import { persianDate, whenLabel } from '../format-time.js'
import { googleCalendarUrl, visitIcsName } from '../ics.js'
import { dict } from '../i18n/index.js'
import type { DynamicContext } from './dynamic-context.js'
import { DoneHead, OfficePhone, TicketTop } from './request.js'
import { Notice } from '../components/notice.js'

/** R21a, DS-24: under the Gregorian date, the Persian-calendar date; the Persian page's own date
 *  already is one. */
const JALALI_LINE: Record<Lang, boolean> = { fa: false, en: true, ar: true, tg: true }

/** (cr-11-T25, DS-107) "With Dr Ahmadali Ferdousi", "With the optometrist"; null while the server
 *  does not say whom. */
function withWhom({ lang, config }: DynamicContext, vm: TicketVM): string | null {
  const t = dict(lang).forms.done
  if (vm.whom === undefined) return null
  if (vm.whom === 'doctor') return t.withDoctor(config.doctor.name[lang])
  if (t.withOptometrist === null) return null
  const name = vm.whomName ?? ''
  return name === '' ? t.withOptometrist : `${t.withOptometrist}${dict(lang).listSep}${name}`
}

/** (cr-11-T25, cr-11-T26; R22, R27, DS-107) The patient's own details, only when the server sends
 *  them. A long address wraps inside the ticket. */
function Details({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement | null {
  const t = dict(ctx.lang).forms
  const d = vm.details ?? null
  if (d === null) return null
  const at = d.email.indexOf('@') + 1
  return (
    <dl className="ticket__who" aria-label={t.booking.detailsHeading}>
      <div>
        <dt>{t.done.name}</dt>
        <dd>
          <bdi>{`${d.name.first} ${d.name.last}`.trim()}</bdi>
        </dd>
      </div>
      <div>
        <dt>{t.done.mobile}</dt>
        <dd>
          <bdi dir="ltr">{formatPhoneWithCode(d.phone)}</bdi>
        </dd>
      </div>
      {d.email === '' ? null : (
        <div>
          <dt>{t.booking.email}</dt>
          <dd>
            <bdi dir="ltr" className={d.emailMasked ? 'masked' : undefined}>
              {d.email.slice(0, at)}
              <wbr />
              {d.email.slice(at)}
            </bdi>
          </dd>
        </div>
      )}
    </dl>
  )
}

export function Ticket({
  ctx,
  vm,
  status = false,
  map = false,
  children,
}: {
  ctx: DynamicContext
  vm: TicketVM
  /** Show "Status: booked/cancelled" (check a booking, R27). */
  status?: boolean
  /** (cr-11-64, DS-165) The confirmation: the office map beside the details from 48rem. */
  map?: boolean
  children?: ReactNode
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.done
  const cancelled = vm.status === 'cancelled'
  const when = whenLabel(vm.startsAt, lang)
  const under = [
    withWhom(ctx, vm),
    JALALI_LINE[lang] ? t.persianCalendar(persianDate(vm.startsAt, lang)) : null,
  ].filter((x) => x !== null)
  const body = (
    <>
      <p className="ticket__when">
        <b>{cancelled ? <s>{when}</s> : when}</b>
        {under.length === 0 ? null : <span>{under.join(' · ')}</span>}
        {status ? (
          <span>
            {t.status} <b className="ticket__status">{cancelled ? t.cancelled : t.booked}</b>
          </span>
        ) : null}
      </p>
      <dl>
        {cancelled ? null : (
          <div>
            <Icon name="pin" />
            <dt>{t.address}</dt>
            <dd>{config.office.address[lang]}</dd>
          </div>
        )}
        <div>
          <Icon name="phone" />
          <dt>{t.officePhone}</dt>
          <dd>
            <OfficePhone ctx={ctx} />
            <LanguagesLine ctx={ctx} />
          </dd>
        </div>
      </dl>
      <Details ctx={ctx} vm={vm} />
      {/* (R22a, DS-107) The site cannot take the visit out of a calendar. */}
      {cancelled ? <p className="small">{t.calendarRemove}</p> : null}
      {children}
    </>
  )
  const sheet = (
    <div className={map ? 'ticket ticket--map' : 'ticket'}>
      <TicketTop refNo={vm.reference} lang={lang} />
      <div className="ticket__body">
        {map ? (
          <>
            <div className="ticket__main">{body}</div>
            <OfficeMap config={config} lang={lang} />
          </>
        ) : (
          body
        )}
      </div>
    </div>
  )
  // (cr-11-T131; R33b, BA-146, MK-93, off-states.fa.html#move) Above the details, on every page
  // that shows the visit.
  return cancelled || vm.mustChange !== true ? (
    sheet
  ) : (
    <div className="stack">
      <Notice line kind="warning" lang={lang} role="status" className="before-ticket">
        {t.mustChange} <OfficePhone ctx={ctx} />
      </Notice>
      {sheet}
    </div>
  )
}

/** (cr-11-T25; R22a, DS-108, BA-102) Two controls, each saying what it does and for which devices.
 *  Nothing says the visit was added: the page cannot know. */
function Calendars({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.done
  return (
    <div className="cal">
      {config.calendar.google_link ? (
        <a href={googleCalendarUrl(vm, lang, config)} rel="noopener noreferrer">
          <span>
            <Icon name="calendar" />
            {t.google}
          </span>
          <small>{t.googleHint}</small>
        </a>
      ) : null}
      <a href={paths.visitIcs(lang, vm.viewKey)} download={visitIcsName(vm)}>
        <span>
          <Icon name="calendar" />
          {t.calendarFile}
        </span>
        <small>{t.calendarFileHint}</small>
      </a>
    </div>
  )
}

/** R22: "nothing more is needed", then the sentence about phoning, or for a number that is not
 *  Iranian the configured variant that promises no call, then how to cancel. */
export function TicketWording({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.done
  const phoning = vm.abroad ? config.booking.abroad_ticket_line[lang] : t.phoneOnlyIfChanged
  // (cr-11-T131) Something is still to be done: the warning above says what.
  return (
    <p className="small">
      {vm.mustChange === true ? t.toCancel : `${t.nothingMore} ${phoning} ${t.toCancel}`}
    </p>
  )
}

export function TicketPage({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement {
  const { lang } = ctx
  const t = dict(lang).forms.done
  const booked = vm.status === 'booked'
  return (
    <>
      <DoneHead heading={booked ? t.heading : t.cancelledHeading} />
      <Ticket ctx={ctx} vm={vm} status={!booked} map={booked}>
        {booked ? (
          <>
            <TicketWording ctx={ctx} vm={vm} />
            <Calendars ctx={ctx} vm={vm} />
          </>
        ) : null}
      </Ticket>
      <div className="stack after-ticket">
        {booked ? (
          <>
            <Notice line lang={lang}>
              {/* (MK-89) forms.js shows the words with "print" where the browser can. */}
              <span data-print="" hidden>
                {t.noSmsPrint}
              </span>
              <span className="unprint">{t.noSms}</span>
            </Notice>
            <div className="btn-row">
              <PrintButton lang={lang} />
              {/* (D53) site.js asks the service worker to keep this page for a day without a
                  connection. */}
              <a className="btn btn--line" href={paths.office(lang)} data-keep="">
                <Icon name="pin" />
                {t.directions}
              </a>
            </div>
          </>
        ) : null}
        <LinkList items={[{ href: paths.check(lang), label: t.checkLink }]} />
        {booked && ctx.config.identity.sprig ? (
          <div className="done-leaves">
            <Decor name="leaves" light />
          </div>
        ) : null}
      </div>
      {booked ? (
        <VisitSlip
          config={ctx.config}
          lang={lang}
          visit={{
            reference: vm.reference,
            startsAt: vm.startsAt,
            whom: vm.whom ?? null,
            whomName: vm.whomName ?? '',
            mustChange: vm.mustChange === true,
            patient: vm.details ? `${vm.details.name.first} ${vm.details.name.last}`.trim() : null,
          }}
        />
      ) : null}
    </>
  )
}

export function ticketTitle(vm: TicketVM, lang: Lang): string {
  const t = dict(lang).forms.done
  return vm.status === 'booked' ? t.heading : t.cancelledHeading
}
