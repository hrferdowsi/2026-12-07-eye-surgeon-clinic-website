// The ticket (design-spec S10, state 15; R21a, R22, R22a): the reference, weekday, date, time,
// office address and phone, and the R22 wording; never what the patient typed. The same ticket
// is the result of "check a booking" (state 11).
import { paths, type Lang, type TicketVM } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { LanguagesLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { LinkList } from '../components/reading.js'
import { persianDate, whenLabel } from '../format-time.js'
import { dict } from '../i18n/index.js'
import type { DynamicContext } from './dynamic-context.js'
import { DoneHead, OfficePhone, TicketTop } from './request.js'
import { Notice } from '../components/notice.js'

/** R21a, DS-24: under the Gregorian date, the Persian-calendar date; the Persian page's own date
 *  already is one. */
const JALALI_LINE: Record<Lang, boolean> = { fa: false, en: true, ar: true, tg: true }

export function Ticket({
  ctx,
  vm,
  status = false,
  children,
}: {
  ctx: DynamicContext
  vm: TicketVM
  /** Show "Status: booked/cancelled" (check a booking, R27). */
  status?: boolean
  children?: ReactNode
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.done
  return (
    <div className="ticket">
      <TicketTop refNo={vm.reference} lang={lang} />
      <div className="ticket__body">
        <p className="ticket__when">
          <b>{whenLabel(vm.startsAt, lang)}</b>
          {JALALI_LINE[lang] ? (
            <span>{t.persianCalendar(persianDate(vm.startsAt, lang))}</span>
          ) : null}
          {status ? (
            <span>
              {t.status}{' '}
              <b className="ticket__status">{vm.status === 'booked' ? t.booked : t.cancelled}</b>
            </span>
          ) : null}
        </p>
        <dl>
          <div>
            <Icon name="pin" />
            <dt>{t.address}</dt>
            <dd>{config.office.address[lang]}</dd>
          </div>
          <div>
            <Icon name="phone" />
            <dt>{t.officePhone}</dt>
            <dd>
              <OfficePhone ctx={ctx} />
              <LanguagesLine ctx={ctx} />
            </dd>
          </div>
        </dl>
        {children}
      </div>
    </div>
  )
}

/** R22: "nothing more is needed", then the sentence about phoning, or for a number that is not
 *  Iranian the configured variant that promises no call, then how to cancel. */
export function TicketWording({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.done
  const phoning = vm.abroad ? config.booking.abroad_ticket_line[lang] : t.phoneOnlyIfChanged
  return <p className="small">{`${t.nothingMore} ${phoning} ${t.toCancel}`}</p>
}

export function TicketPage({ ctx, vm }: { ctx: DynamicContext; vm: TicketVM }): ReactElement {
  const { lang } = ctx
  const t = dict(lang).forms.done
  const booked = vm.status === 'booked'
  return (
    <>
      <DoneHead heading={booked ? t.heading : t.cancelledHeading} />
      <Ticket ctx={ctx} vm={vm} status={!booked}>
        {booked ? <TicketWording ctx={ctx} vm={vm} /> : null}
      </Ticket>
      <div className="stack after-ticket">
        {booked ? (
          <>
            <Notice line lang={lang}>
              {t.noSms}
            </Notice>
            <div className="btn-row">
              <a
                className="btn btn--line"
                href={paths.visitIcs(lang, vm.viewKey)}
                download="visit.ics"
              >
                <Icon name="calendar" />
                {t.calendarFile}
              </a>
              <a className="btn btn--line" href={paths.office(lang)}>
                <Icon name="pin" />
                {t.directions}
              </a>
            </div>
          </>
        ) : null}
        <LinkList items={[{ href: paths.check(lang), label: t.checkLink }]} />
      </div>
    </>
  )
}

export function ticketTitle(vm: TicketVM, lang: Lang): string {
  const t = dict(lang).forms.done
  return vm.status === 'booked' ? t.heading : t.cancelledHeading
}
