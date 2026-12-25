// The error page (design-spec state 13; R19): not found, or a fault, with the ways on.
import { paths, type ErrorVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Icon } from '../components/icons.js'
import { formatPhone, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import type { DynamicContext } from './dynamic-context.js'

export function errorHeading(vm: ErrorVM, lang: DynamicContext['lang']): string {
  const t = dict(lang).forms.errorPage
  return vm.status === 404 ? t.notFound : t.fault
}

export function ErrorPage({ ctx, vm }: { ctx: DynamicContext; vm: ErrorVM }): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang)
  const e = t.forms.errorPage
  return (
    <div className="stack">
      <h1>{errorHeading(vm, lang)}</h1>
      <p>{vm.status === 404 ? e.notFoundLead : e.faultLead}</p>
      <div className="btn-row">
        <a className="btn" href={paths.home(lang)}>
          {e.home}
        </a>
        <a className="btn btn--line" href={paths.booking(lang)}>
          {t.book}
        </a>
        <a className="btn btn--line btn--wrap" href={telHref(config.office.phone)}>
          <Icon name="phone" />
          <span>{t.call}</span>
          <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
        </a>
      </div>
    </div>
  )
}
