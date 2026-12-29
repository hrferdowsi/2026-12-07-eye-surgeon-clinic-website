// Check or cancel a booking (design-spec F6, state 11; R27; openapi.yaml /check/ and
// /check/cancel/): the reference and the phone number together, the ticket with its state, the
// cancel question asked once more, and the cancelled notice. Every answer is a POST's own page.
import {
  paths,
  type CheckVM,
  type FormState,
  type Lang,
  type PhoneOpensVM,
  type TicketVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { DangerNotice, ErrorSummary, TextField, type FormCtx } from '../components/form-parts.js'
import { HiddenPhone, PhoneField, officePhone } from '../components/phone-field.js'
import { LanguagesLine, Phone } from '../components/footer.js'
import { slotLabel } from '../format-time.js'
import { dict } from '../i18n/index.js'
import type { DynamicContext } from './dynamic-context.js'
import { serviceOn } from '../components/service.js'
import { DoneHead, OfficePhone } from './request.js'
import { Ticket } from './ticket.js'

function CheckForm({
  ctx,
  form,
  opens,
}: {
  ctx: DynamicContext
  form: FormState<'not_found' | 'limited'>
  opens: PhoneOpensVM | undefined
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms.check
  const f: FormCtx = {
    lang,
    form: 'check',
    prefix: 'c',
    values: form.values,
    errors: form.errors,
    phone: officePhone(config, lang),
  }
  return (
    <form className="form" method="post" action={paths.check(lang)} noValidate>
      <ErrorSummary f={f} />
      {form.problem === null ? null : (
        <DangerNotice lang={lang} focus="problem">
          <p>{form.problem === 'not_found' ? t.notFound : t.limited}</p>
        </DangerNotice>
      )}
      <TextField
        f={f}
        field="ref"
        label={t.ref}
        hint={t.refHint}
        kind="numeric"
        autoComplete="off"
        className="input input--tel input--ref"
      />
      <PhoneField f={f} config={config} opens={opens} legend={t.tel} />
      <div className="btn-row">
        <button className="btn" type="submit">
          {t.show}
        </button>
      </div>
    </form>
  )
}

/** The pair as hidden fields, for the cancel and keep forms. */
function Pair({ form }: { form: FormState<never> }): ReactElement {
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '')
  return (
    <>
      <input type="hidden" name="ref" value={one(form.values.ref)} />
      <HiddenPhone values={form.values} />
    </>
  )
}

function Result({
  ctx,
  ticket,
  canCancel,
  form,
  actions = true,
}: {
  ctx: DynamicContext
  ticket: TicketVM
  canCancel: boolean
  form: FormState<never>
  /** False on the confirm step: the question below holds the choices. */
  actions?: boolean
}): ReactElement {
  const { lang } = ctx
  const t = dict(lang).forms.check
  const booked = ticket.status === 'booked'
  return (
    <Ticket ctx={ctx} vm={ticket} status>
      {booked && canCancel && actions ? (
        <>
          <p className="small">{t.cancelInfo}</p>
          <form method="post" action={paths.checkCancel(lang)} className="btn-row">
            <Pair form={form} />
            <button className="btn btn--line" type="submit">
              {t.cancelButton}
            </button>
          </form>
        </>
      ) : null}
      {booked && !canCancel && actions ? (
        <p className="small">
          {t.tooLate} <OfficePhone ctx={ctx} />
        </p>
      ) : null}
    </Ticket>
  )
}

/** (cr-11-T26, DS-107) "Cancel the visit of Zainab Al-Harthy on Saturday 12 December, 16:30, with Dr
 *  Ferdousi?" */
function Question({ ctx, ticket }: { ctx: DynamicContext; ticket: TicketVM }): ReactElement {
  const t = dict(ctx.lang).forms.check
  const when = slotLabel(ticket.startsAt, ctx.lang)
  const name = ticket.details?.name
  if (name === undefined) return <h2 id="cx-h">{t.confirm(when)}</h2>
  const [before, after] = t.confirmWho(when, ticket.whom ?? 'doctor')
  return (
    <h2 id="cx-h">
      {before}
      <bdi>{`${name.first} ${name.last}`.trim()}</bdi>
      {after}
    </h2>
  )
}

/** (cr-11-T123) While online booking is off the words offer no time; the page behind them says to call. */
function BookAgain({ lang, on }: { lang: Lang; on: boolean }): ReactElement {
  return (
    <div className="btn-row">
      <a className="btn" href={paths.booking(lang)}>
        {on ? dict(lang).forms.check.bookAgain : dict(lang).book}
      </a>
    </div>
  )
}

export function CheckPage({ ctx, vm }: { ctx: DynamicContext; vm: CheckVM }): ReactElement {
  const { lang } = ctx
  const t = dict(lang).forms.check
  return (
    <>
      <h1 id="check-h" tabIndex={-1}>
        {t.heading}
      </h1>
      {/* BA-4, R4 (bug cr-2-sit2-mobile-2): the booking page's line, so that under 48rem, where
          the header hides its call link, the number is in the first screen. */}
      <p className="booking-phone">
        <span>{dict(lang).home.officePhone}</span> <Phone ctx={ctx} />
        <LanguagesLine ctx={ctx} />
      </p>
      <div className="stack-l check" data-form-region="check">
        {vm.step === 'form' ? <CheckForm ctx={ctx} form={vm.form} opens={vm.phoneCountry} /> : null}
        {vm.step === 'result' ? (
          <>
            <Result ctx={ctx} ticket={vm.ticket} canCancel={vm.canCancel} form={vm.form} />
            {vm.ticket.status === 'cancelled' ? (
              <BookAgain lang={lang} on={serviceOn(vm, 'booking')} />
            ) : null}
          </>
        ) : null}
        {vm.step === 'confirm' ? (
          <>
            <Result
              ctx={ctx}
              ticket={vm.ticket}
              canCancel={vm.canCancel}
              form={vm.form}
              actions={false}
            />
            <section className="dialog" aria-labelledby="cx-h" data-focus="confirm" tabIndex={-1}>
              <Question ctx={ctx} ticket={vm.ticket} />
              <p>{t.confirmLead}</p>
              <div className="btn-row">
                <form method="post" action={paths.checkCancel(lang)}>
                  <Pair form={vm.form} />
                  <input type="hidden" name="confirm" value="yes" />
                  <button className="btn" type="submit">
                    {t.confirmYes}
                  </button>
                </form>
                <form method="post" action={paths.check(lang)}>
                  <Pair form={vm.form} />
                  <button className="btn btn--line" type="submit">
                    {t.confirmNo}
                  </button>
                </form>
              </div>
            </section>
          </>
        ) : null}
        {vm.step === 'cancelled' ? (
          <>
            {/* State 18: the heading says it is done; focus moves to it, as the notice's did. */}
            <div role="status" data-focus="cancelled" tabIndex={-1}>
              <DoneHead heading={t.cancelledDone} level={2} />
            </div>
            <Ticket ctx={ctx} vm={vm.ticket} status />
            <BookAgain lang={lang} on={serviceOn(vm, 'booking')} />
          </>
        ) : null}
      </div>
    </>
  )
}
