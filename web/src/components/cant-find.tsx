// (cr-11-T18, cr-11-61; MK-85, DS-164) "Can't find a time that suits you?": the sentence, the office
// number as a call link, the hours, and the second action, which is "Request a call" in Persian and
// English and the form for patients abroad in Arabic and Tajik (R43), while that form is on.
import { paths, type Whom } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { formatPhone, hoursLine, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import type { DynamicContext } from '../pages/dynamic-context.js'
import { languagesLine } from './footer.js'
import { Icon } from './icons.js'
import { serviceOn } from './service.js'
import { requestPath } from './whom.js'

type Ctx = Pick<DynamicContext, 'config' | 'lang' | 'switches'>

/** (cr-11-T122) Online booking is off in this page's language. */
export const bookingOff = (ctx: Pick<Ctx, 'switches'>): boolean => !serviceOn(ctx, 'booking')

/** The second action, or null where the page's language has none or it is switched off. */
export function secondAction(ctx: Ctx, whom: Whom = 'doctor'): string | null {
  const { lang } = ctx
  if (isCoreLang(lang)) return serviceOn(ctx, 'call') ? requestPath(lang, whom) : null
  return serviceOn(ctx, 'abroad') ? `${paths.abroad(lang)}#h-form` : null
}

export function CallTheOffice({ ctx }: { ctx: Ctx }): ReactElement {
  const { config, lang } = ctx
  return (
    <p className="or__call">
      <a className="or__tel" href={telHref(config.office.phone)}>
        <Icon name="phone" />
        <span>
          {dict(lang).cant.call} <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
        </span>
      </a>
    </p>
  )
}

export function OfficeHours({ ctx }: { ctx: Ctx }): ReactElement {
  const spoken = languagesLine(ctx)
  return (
    <p className="or__hours">
      {`${dict(ctx.lang).cant.hours} ${hoursLine(ctx.config, ctx.lang)}`}
      {spoken === null ? null : `. ${spoken}`}
    </p>
  )
}

export function CantFind({
  ctx,
  whom = 'doctor',
  none = false,
}: {
  ctx: Ctx
  whom?: Whom
  /** The optometrist has no free time: the panel stands where the times were (S8b). */
  none?: boolean
}): ReactElement {
  const t = dict(ctx.lang).cant
  const to = secondAction(ctx, whom)
  const line = none
    ? to === null
      ? t.optometristOnly
      : t.optometrist
    : bookingOff(ctx)
      ? `${dict(ctx.lang).bookingOff.text}.`
      : `${t.ask} ${to === null ? t.callOnly : t.ways}`
  return (
    <div className="or" role={none ? 'status' : undefined}>
      <p>{line}</p>
      <CallTheOffice ctx={ctx} />
      <OfficeHours ctx={ctx} />
      {to === null ? null : (
        <div className="btn-row">
          <a className="btn btn--line" href={to}>
            {t.go}
          </a>
        </div>
      )}
    </div>
  )
}

/** (cr-11-T122; MK-86, DS-190) What the home card and the visit panels say while online booking is
 *  off in the page's language: the sentence, the hours, the call as the main button and the second
 *  action; without one, the office's own language beside the number (Arabic, Tajik; R44). */
export function BookByPhone({ ctx, lead = false }: { ctx: Ctx; lead?: boolean }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const to = secondAction(ctx)
  const spoken = to === null ? languagesLine(ctx) : null
  return (
    <>
      <p className={lead ? 'lead' : undefined}>{`${t.bookingOff.text}.`}</p>
      <p>{`${t.cant.hours} ${hoursLine(config, lang)}`}</p>
      <div className="btn-row">
        <a className="btn btn--tel" href={telHref(config.office.phone)}>
          <Icon name="phone" />
          <span>
            {t.cant.call} <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
          </span>
        </a>
        {to === null ? null : (
          <a className="btn btn--line" href={to}>
            {t.cant.go}
          </a>
        )}
      </div>
      {spoken === null ? null : <p className="small">{spoken}</p>}
    </>
  )
}
