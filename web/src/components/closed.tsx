// (cr-11-T148, cr-11-T123; BA-148, BA-159, MK-86, MK-87, MK-101, DS-190) What stands in place of a
// form while its service is off in the page's language: an information message, the office number
// large, the hours, and what the page adds under them.
import type { SwitchesVM } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { formatPhone, formatPhoneIntl, hoursLine, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import type { PageContext } from './context.js'
import { languagesLine } from './footer.js'
import { Icon } from './icons.js'
import { Notice } from './notice.js'
import { serviceOn } from './service.js'

export type ClosedContext = Pick<PageContext, 'config' | 'lang' | 'switches'>

/** The office number in the form the page writes it: with `international`, as people abroad dial. */
export function officeNumber(ctx: ClosedContext, international = false): string {
  const { phone } = ctx.config.office
  return international ? formatPhoneIntl(phone, ctx.lang) : formatPhone(phone, ctx.lang)
}

export function Closed({
  ctx,
  service,
  sentence,
  children,
}: {
  ctx: ClosedContext
  service: keyof SwitchesVM
  sentence: string
  children?: ReactNode
}): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const abroad = service === 'abroad'
  const hours = hoursLine(config, lang)
  // People abroad read the hours as Tehran time; the Persian line does not say it by itself.
  const zone = abroad && !hours.includes(t.tehranTime) ? ` ${t.tehranTime}` : ''
  // The office speaks Persian: said beside the number (R44) where the page has no other way.
  const spoken = abroad || !serviceOn(ctx, 'abroad') ? languagesLine(ctx) : null
  return (
    <>
      <Notice lang={lang} role="status" line>
        {sentence}
      </Notice>
      <a className="closed__tel" href={telHref(config.office.phone)}>
        <Icon name="phone" />
        <bdi dir="ltr">{officeNumber(ctx, abroad)}</bdi>
      </a>
      <p>{`${t.cant.hours} ${hours}${zone}`}</p>
      {spoken === null ? null : <p className="small soft">{spoken}</p>}
      {children}
    </>
  )
}
