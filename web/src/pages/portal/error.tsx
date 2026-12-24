// (bug cr-8-sit4-accessibility-1, DS-59, R58; openapi 1.13.0 ErrorVM.chrome) A 403 or 404 answered
// to a signed-in session on a portal path keeps the portal chrome: the acting banner with "Stop",
// the sections and "Sign out". Without `chrome` the public error page is used (pages/error.tsx).
import type { ErrorVM, PortalChromeVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { PortalFrame, sectionsOf, type PortalCtx } from '../../components/portal-chrome.js'
import { dict } from '../../i18n/index.js'
import { portalDict } from '../../i18n/portal.js'

export function portalErrorHeading(vm: ErrorVM, lang: PortalCtx['lang']): string {
  const e = dict(lang).forms.errorPage
  if (vm.status === 403) return portalDict(lang).refused.heading
  return vm.status === 404 ? e.notFound : e.fault
}

export function PortalErrorPage({
  ctx,
  vm,
  chrome,
}: {
  ctx: PortalCtx
  vm: ErrorVM
  chrome: PortalChromeVM
}): ReactElement {
  const { lang } = ctx
  const t = portalDict(lang)
  const e = dict(lang).forms.errorPage
  const first = sectionsOf(chrome)[0]
  const lead = vm.status === 403 ? t.refused.lead : vm.status === 404 ? e.notFoundLead : e.faultLead
  return (
    <PortalFrame ctx={ctx} chrome={chrome} section={null}>
      <h1>{portalErrorHeading(vm, lang)}</h1>
      <p>{lead}</p>
      {first === undefined ? null : (
        <p>
          <a className="btn btn--line" href={first.href}>
            {t.refused.back(t.sections[first.key])}
          </a>
        </p>
      )}
    </PortalFrame>
  )
}
