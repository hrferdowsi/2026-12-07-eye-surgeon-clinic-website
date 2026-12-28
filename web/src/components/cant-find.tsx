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
import { requestPath } from './whom.js'

type Ctx = Pick<DynamicContext, 'config' | 'lang'>

/** The second action, or null where the page's language has none. */
export function secondAction(ctx: Ctx, whom: Whom = 'doctor'): string | null {
  const { config, lang } = ctx
  if (isCoreLang(lang)) return requestPath(lang, whom)
  return config.abroad.form_on ? `${paths.abroad(lang)}#h-form` : null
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
  const line = none ? t.optometrist : `${t.ask} ${to === null ? t.callOnly : t.ways}`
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
