// "Request a call" (design-spec S11a, S12a, F5; states 05, 06, 08, 14): the page with its form, the
// request-received page, and the notices forms.js takes from the page's templates (openapi.yaml
// rule 11).
import { paths, type Lang, type RequestDoneVM, type RequestFormVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Closed, Refused, sentBack } from '../components/closed.js'
import { Sketch } from '../components/drawings.js'
import {
  ChoiceGroup,
  Consent,
  DangerNotice,
  EmailField,
  ErrorSummary,
  NoteField,
  Token,
  Trap,
  type Choice,
  type FormCtx,
} from '../components/form-parts.js'
import { languagesLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { EnglishName, NamePair } from '../components/name-pair.js'
import { OptionalGroup } from '../components/optional-group.js'
import { PhoneField, officePhone } from '../components/phone-field.js'
import { formatPhone, hoursLine, officeDays, telHref } from '../format.js'
import { referenceLabel } from '../format-time.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreLang, isCoreLang } from '../i18n/langs.js'
import type { DynamicContext } from './dynamic-context.js'
import { Notice } from '../components/notice.js'
import { serviceOn, withSwitches } from '../components/service.js'
import { WhomRadios } from '../components/whom.js'

/** The areas from the configuration and content, then "other" (contract: `name` is the reason). */
export function reasonChoices(ctx: DynamicContext, prefix = 'b'): Choice[] {
  const cr8 = dict(ctx.lang).forms.cr8
  return [
    ...ctx.areas.map((a) => ({
      value: a.id,
      label: a.name,
      after:
        a.drawing === null ? undefined : <Sketch drawing={a.drawing} id={`${prefix}-${a.id}-`} />,
    })),
    // (cr-8-T20, R91, DS-84) The check-up after an operation, before "other"; Persian and English
    // only until the Arabic and Tajik strings exist. Not an area (BA-82). (cr-11-T18, DS-106) The
    // routine eye check is no reason: whoever wants one chooses the optometrist.
    ...(cr8 === undefined ? [] : [{ value: 'post-op', label: cr8.reasonPostOp }]),
    { value: 'other', label: dict(ctx.lang).forms.booking.reasonOther },
  ]
}

export function OfficePhone({ ctx }: { ctx: DynamicContext }): ReactElement {
  const phone = ctx.config.office.phone
  return (
    <a href={telHref(phone)}>
      <bdi dir="ltr">{formatPhone(phone, ctx.lang)}</bdi>
    </a>
  )
}

export function CallLine({ ctx }: { ctx: DynamicContext }): ReactElement {
  const t = dict(ctx.lang)
  // DS-9, DS-23: on Arabic and Tajik pages the line ends with the office's language.
  const spoken = languagesLine(ctx)
  return (
    <p className="small soft call-line">
      {`${t.forms.booking.callLine} `}
      <OfficePhone ctx={ctx} />
      {`${t.listSep}${hoursLine(ctx.config, ctx.lang)}`}
      {spoken === null ? null : `. ${spoken}`}
    </p>
  )
}

function FailedNotice({ ctx }: { ctx: DynamicContext }): ReactElement {
  return (
    <DangerNotice lang={ctx.lang} focus="problem">
      <p>
        {dict(ctx.lang).forms.notice.failedRequest} <OfficePhone ctx={ctx} />
      </p>
    </DangerNotice>
  )
}

function RequestForm({
  ctx,
  vm,
  closed = false,
}: {
  ctx: DynamicContext
  vm: RequestFormVM
  /** Call requests went off, or their state could not be read, before this form was sent. */
  closed?: boolean
}): ReactElement {
  const { form } = vm
  // The call request: Persian and English only (R43, manager decision 5; routes, cr-2-T9).
  const { config } = ctx
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang).forms
  const f: FormCtx = {
    lang,
    form: 'request',
    prefix: 'r',
    values: form.values,
    errors: form.errors,
    phone: officePhone(config, lang),
  }
  return (
    <form
      className="form"
      method="post"
      action={paths.request(lang)}
      noValidate
      data-form-region="request"
      data-closed={closed ? '' : undefined}
      aria-labelledby="request-h"
    >
      {closed ? <Refused ctx={ctx} sentence={t.request.off.refused} /> : null}
      <Token token={form.token} />
      <ErrorSummary f={f} />
      {form.problem === 'failed' ? <FailedNotice ctx={ctx} /> : null}
      <NamePair f={f} />
      <PhoneField f={f} config={config} opens={vm.phoneCountry} keep />
      <WhomRadios f={f} lang={lang} whom={vm.whom} />
      <ChoiceGroup
        f={f}
        field="reason"
        legend={t.booking.reason}
        choices={reasonChoices(ctx, 'r')}
        mark={t.request.forDoctor}
        className="for-doctor"
      />
      <OptionalGroup
        f={f}
        fields={['email', 'first_en', 'last_en', 'days', 'note']}
        words={t.request.group}
      >
        <EmailField f={f} />
        <EnglishName f={f} grouped />
        <ChoiceGroup
          f={f}
          field="days"
          legend={t.request.days}
          multiple
          row
          optional
          choices={officeDays(config).map((d) => ({ value: d, label: dict(lang).weekdays[d] }))}
        />
        <NoteField f={f} />
      </OptionalGroup>
      <Consent f={f} months={config.booking.retention_months} kind="request" />
      <Trap />
      {closed ? null : (
        <div className="btn-row">
          <button className="btn btn--wide" type="submit" data-sending={t.request.sending}>
            {t.request.send}
          </button>
        </div>
      )}
    </form>
  )
}

/** The notices forms.js shows without an answer it can use (states 05 and 08; rule 11). The
 *  script holds no sentence: it copies these. */
export function FormNotices({ ctx }: { ctx: DynamicContext }): ReactElement {
  const t = dict(ctx.lang).forms.notice
  return (
    <>
      <template data-notice="uncertain-booking">
        <DangerNotice lang={ctx.lang} focus="notice">
          <p>
            <b>{t.uncertain}</b>
          </p>
        </DangerNotice>
      </template>
      <template data-notice="uncertain-request">
        <DangerNotice lang={ctx.lang} focus="notice">
          <p>
            <b>{t.uncertainRequest}</b>
          </p>
        </DangerNotice>
      </template>
      <template data-notice="offline">
        <Notice lang={ctx.lang} kind="warning" role="status" focus="notice" className="enter">
          <p>
            <b>{t.offline}</b>
          </p>
        </Notice>
      </template>
      <template data-notice="choose">
        <Notice lang={ctx.lang} kind="warning" role="status" focus="notice" className="enter">
          <p>{dict(ctx.lang).forms.booking.chooseFirst}</p>
        </Notice>
      </template>
      <template data-notice="failed">
        <DangerNotice lang={ctx.lang} focus="notice">
          <p>
            {t.failed} <OfficePhone ctx={ctx} />
          </p>
        </DangerNotice>
      </template>
    </>
  )
}

/** (cr-11-T19; R23, S11a, DS-105) "Request a call": a page of its own, in Persian and English. The
 *  server answers GET with an empty form and a refused send with what was typed (openapi.yaml
 *  /request/). */
export function RequestFormPage({
  ctx: page,
  vm,
}: {
  ctx: DynamicContext
  vm: RequestFormVM
}): ReactElement {
  const ctx = withSwitches(page, vm.switches)
  const { config } = ctx
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang).forms.request
  const book = serviceOn(ctx, 'booking')
  // (cr-11-T123; BA-148, MK-87, DS-190) Off, or nobody can say whether it is on.
  if (vm.form.problem === 'switched_off' || !serviceOn(ctx, 'call'))
    return (
      <>
        <h1 id="request-h">{t.heading}</h1>
        {sentBack(vm.form.values) ? (
          <RequestForm ctx={ctx} vm={vm} closed />
        ) : (
          <div className="closed closed--page">
            <Closed ctx={ctx} service="call" sentence={book ? t.off.orBook : t.off.callOnly}>
              {book ? (
                <div className="btn-row">
                  <a className="btn" href={paths.booking(lang)}>
                    <Icon name="calendar" />
                    {coreDict(lang).book}
                  </a>
                </div>
              ) : null}
            </Closed>
          </div>
        )}
      </>
    )
  const [before, link, after] = serviceOn(ctx, 'abroad')
    ? ([`${t.abroad[0]} `, t.abroad[1], ''] as const)
    : t.abroadOff
  return (
    <>
      <h1 id="request-h">{t.heading}</h1>
      {/* data-offer: what tail.css takes away when a send is refused because requests went off */}
      <p className="lead" data-offer="">{`${t.lead} ${config.booking.request_promise[lang]}`}</p>
      <p className="ways">
        {book ? (
          <>
            <span>
              {t.book[0]} <a href={paths.booking(lang)}>{t.book[1]}</a>
            </span>{' '}
          </>
        ) : null}
        <span className={after === '' ? undefined : 'ways__line'}>
          {before}
          <a href={paths.abroad(lang)}>{link}</a>
          {after}
        </span>
      </p>
      <RequestForm ctx={ctx} vm={vm} />
      <CallLine ctx={ctx} />
      <FormNotices ctx={ctx} />
    </>
  )
}

/** The confirmation's heading. On the booking and request confirmations (pages of their own,
 *  level 1) focus moves to it as the page loads, with or without script (design-spec
 *  "Accessibility"; bug cr-8-sit1-accessibility-6). */
export function DoneHead({ heading, level = 1 }: { heading: string; level?: 1 | 2 }): ReactElement {
  return (
    <div className="done-head">
      <Icon name="check" />
      {level === 1 ? (
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the design spec moves focus here
        <h1 tabIndex={-1} autoFocus>
          {heading}
        </h1>
      ) : (
        <h2 tabIndex={-1}>{heading}</h2>
      )}
    </div>
  )
}

export function TicketTop({ refNo, lang }: { refNo: string; lang: Lang }): ReactElement {
  const code = referenceLabel(refNo, lang)
  return (
    <div className="ticket__top">
      <span>{dict(lang).forms.done.reference}</span>
      {/* One run of text (cr-11-4); where eight digits do not fit it breaks between the fours. */}
      <b className="ref">
        {code.slice(0, 4)}
        <wbr />
        {code.slice(4)}
      </b>
    </div>
  )
}

/** S12 and state 14: a reference and one promise, never what was typed (R23). */
export function RequestDonePage({
  ctx,
  vm,
}: {
  ctx: DynamicContext
  vm: RequestDoneVM
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms
  const abroad = vm.promise === 'abroad_answer'
  // (cr-11-T19, S12a) What follows a call request; the other answers keep their page.
  const call = vm.kind === 'call' && !abroad ? coreDict(coreLang(lang)).forms.requestDone : null
  return (
    <>
      <DoneHead heading={call === null ? t.requestDone.headingAbroad : call.heading} />
      <div className="ticket">
        <TicketTop refNo={vm.reference} lang={lang} />
        <div className="ticket__body">
          <p className="ticket__when">
            <b>
              {abroad
                ? config.booking.abroad_answer[lang]
                : config.booking.request_promise[coreLang(lang)]}
            </b>
            <span>{t.requestDone.workingDays(hoursLine(config, lang))}</span>
          </p>
          <dl>
            <div>
              <Icon name="phone" />
              <dt>{t.done.officePhone}</dt>
              <dd>
                <OfficePhone ctx={ctx} />
              </dd>
            </div>
          </dl>
          {abroad ? <p className="small">{t.requestDone.tehran}</p> : null}
          {call === null ? null : <p className="small">{call.noCall}</p>}
        </div>
      </div>
      {call === null || !isCoreLang(lang) ? null : (
        <div className="stack after-ticket">
          <Notice lang={lang}>
            <p>{t.done.noSms}</p>
          </Notice>
          {/* (cr-11-T123) "at a time you choose": only while online booking is on */}
          {serviceOn(vm, 'booking') ? (
            <ul className="linklist">
              <li>
                <a href={paths.booking(lang)}>
                  {call.book}
                  <Icon name="chev" />
                </a>
              </li>
            </ul>
          ) : null}
        </div>
      )}
      <p className="after-ticket">
        <a href={paths.home(lang)}>{t.requestDone.home}</a>
      </p>
    </>
  )
}
