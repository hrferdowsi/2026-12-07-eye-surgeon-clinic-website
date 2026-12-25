// (cr-8-T6) Every PortalRenderer function exists from the first cycle, so the backend can wire
// any route: a page that a later cr-8 task builds renders the chrome, its heading and an empty
// main region until that task replaces it (tasks.json cr-8-T6).
import type { PortalChromeVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { PortalFrame, type PortalCtx } from '../../components/portal-chrome.js'
import { portalDict, type PortalPage, type PortalSection } from '../../i18n/portal.js'

export function PlaceholderPage({
  ctx,
  chrome,
  page,
  section,
}: {
  ctx: PortalCtx
  chrome: PortalChromeVM
  page: PortalPage
  section: PortalSection | null
}): ReactElement {
  const t = portalDict(ctx.lang)
  return (
    <PortalFrame ctx={ctx} chrome={chrome} section={section}>
      <h1>{t.pages[page]}</h1>
      <p className="soft" data-placeholder="">
        {t.placeholder}
      </p>
    </PortalFrame>
  )
}
