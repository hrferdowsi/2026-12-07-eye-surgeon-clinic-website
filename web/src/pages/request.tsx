// The request to be called (design-spec S11, S12, F5; states 05, 06, 08, 14): the form on the
// booking page, the page that holds only that form (a refused send), the request-received page,
// and the notices forms.js takes from the page's templates (openapi.yaml rule 11).
import {
  paths,
  type FormState,
  type Lang,
  type PhoneOpensVM,
  type RequestDoneVM,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Sketch } from '../components/drawings.js'
import {
  ChoiceGroup,
  Consent,
  DangerNotice,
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
import { PhoneField, officePhone } from '../components/phone-field.js'
import { formatPhone, hoursLine, officeDays, telHref } from '../format.js'
import { referenceLabel } from '../format-time.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreLang } from '../i18n/langs.js'
import type { DynamicContext } from './dynamic-context.js'
import { Notice } from '../components/notice.js'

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
    // (cr-8-T20, R91, DS-84) the routine and check-up reasons, before "other"; Persian and
    // English only until the Arabic and Tajik strings exist. Not areas (BA-82).
    ...(cr8 === undefined
      ? []
      : [
          { value: 'routine', label: cr8.reasonRoutine },
          { value: 'post-op', label: cr8.reasonPostOp },
        ]),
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

export function RequestForm({
  ctx,
  form,
  back,
  opens,
}: {
  ctx: DynamicContext
  form: FormState<'failed' | 'switched_off'>
  back: boolean
  opens?: PhoneOpensVM | undefined
}): ReactElement {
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
      aria-labelledby="request-h"
    >
      <Token token={form.token} />
      <ErrorSummary f={f} />
      {form.problem === 'failed' ? <FailedNotice ctx={ctx} /> : null}
      <NamePair f={f} />
      <EnglishName f={f} />
      <PhoneField f={f} config={config} opens={opens} />
      <ChoiceGroup
        f={f}
        field="reason"
        legend={t.booking.reason}
        choices={reasonChoices(ctx, 'r')}
      />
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
      <Consent f={f} months={config.booking.retention_months} kind="request" />
      <Trap />
      <div className="btn-row">
        <button className="btn btn--wide" type="submit" data-sending={t.request.sending}>
          {t.request.send}
        </button>
      </div>
      {back ? (
        <p>
          <a href="#time">{t.request.back}</a>
        </p>
      ) : null}
    </form>
  )
}

/** The request section of the booking page (S11). */
export function RequestSection({
  ctx,
  form,
  back = true,
  opens,
}: {
  ctx: DynamicContext
  form: FormState<'failed' | 'switched_off'>
  back?: boolean
  opens?: PhoneOpensVM | undefined
}): ReactElement {
  const { config } = ctx
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang).forms.request
  return (
    <section id="request" className="request stack" aria-labelledby="request-h">
      <h2 id="request-h" tabIndex={-1}>
        {t.heading}
      </h2>
      <p className="lead">{`${t.lead} ${config.booking.request_promise[lang]}`}</p>
      {config.abroad.form_on ? (
        <p>
          <a href={paths.abroad(lang)}>{config.booking.abroad_pointer[lang]}</a>
        </p>
      ) : null}
      <RequestForm ctx={ctx} form={form} back={back} opens={opens} />
    </section>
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

/** A refused request: a page holding only the request form (openapi.yaml /request/ 422, 429). */
export function RequestFormPage({
  ctx,
  form,
  opens,
}: {
  ctx: DynamicContext
  form: FormState<'failed' | 'switched_off'>
  opens?: PhoneOpensVM | undefined
}): ReactElement {
  return (
    <>
      <RequestSection ctx={ctx} form={form} back={false} opens={opens} />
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
  return (
    <div className="ticket__top">
      <span>{dict(lang).forms.done.reference}</span>
      <b className="ref">{referenceLabel(refNo, lang)}</b>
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
  return (
    <>
      <DoneHead
        heading={
          vm.kind === 'call' && !abroad
            ? coreDict(coreLang(lang)).forms.requestDone.heading
            : t.requestDone.headingAbroad
        }
      />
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
        </div>
      </div>
      <p className="after-ticket">
        <a href={paths.home(lang)}>{t.requestDone.home}</a>
      </p>
    </>
  )
}
