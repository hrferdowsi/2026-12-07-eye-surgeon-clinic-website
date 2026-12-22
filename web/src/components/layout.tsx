// The shared layout of a public page: header, action bar, the first screen, the cream sheet with
// the licence box slot (R7), and the footer.
import type { ReactElement, ReactNode } from 'react'
import type { PAGE_TYPES } from '@clinic/shared/core'
import { dict } from '../i18n/index.js'
import type { Alternates } from '../i18n/langs.js'
import type { PageContext } from './context.js'
import { Footer, type FooterPlace } from './footer.js'
import { ActionBar, Header } from './header.js'
import { Picture } from './picture.js'

export type PageType = (typeof PAGE_TYPES)[number]

/** R7: the configured licence box, in its configured position, on the configured page types.
 *  Unset, nothing is rendered and no gap is left. */
export function LicenceBox({
  ctx,
  pageType,
  position,
}: {
  ctx: PageContext
  pageType: PageType
  position: 'above_footer' | 'after_first_screen'
}): ReactElement | null {
  const box = ctx.config.licence.box
  if (box?.position !== position || !box.page_types.includes(pageType)) return null
  const t = dict(ctx.lang).licence
  const qr = ctx.images.get('licence-qr')
  const side = ctx.images.get('licence-side')
  const inner = (
    <div
      className={
        position === 'above_footer' ? 'panel licence licence--side' : 'licence licence--side'
      }
    >
      {qr === undefined ? null : <Picture image={qr} alt={t.qrAlt} />}
      <p className="small">{box.text[ctx.lang]}</p>
      {side === undefined ? null : <Picture image={side} alt={t.sideAlt} />}
    </div>
  )
  return (
    <aside className="wrap licence-slot" aria-label={t.label}>
      {position === 'after_first_screen' ? <div className="licence-band">{inner}</div> : inner}
    </aside>
  )
}

export interface LayoutProps {
  ctx: PageContext
  pageType: PageType
  home: boolean
  /** The same page in each language it exists in (DS-3, DS-4). */
  languages: Alternates
  current?: string
  /** (DS-31) On a topic page, the topic's slug (`current` is then its area). */
  topic?: string
  first: ReactNode
  children: ReactNode
  /** The reading progress line (Motion 13), decorative. */
  progress?: boolean
  /** (cr-3, BA-19) The area id of an area or topic page, for the book buttons' fragment. */
  reason?: string
}

export function Layout(p: LayoutProps): ReactElement {
  const box = p.ctx.config.licence.box
  const licenceFirst = box?.position === 'after_first_screen' && box.page_types.includes(p.pageType)
  return (
    <>
      <Header
        ctx={p.ctx}
        home={p.home}
        languages={p.languages}
        {...(p.current === undefined ? {} : { current: p.current })}
        {...(p.topic === undefined ? {} : { topic: p.topic })}
        {...(p.reason === undefined ? {} : { reason: p.reason })}
      />
      <ActionBar
        ctx={p.ctx}
        late={p.home}
        {...(p.reason === undefined ? {} : { reason: p.reason })}
      />
      {p.progress === true ? <div className="progress" aria-hidden="true" /> : null}
      <main id="main" className={licenceFirst ? 'licence-first' : undefined}>
        {p.first}
        <div className="sheet">
          <LicenceBox ctx={p.ctx} pageType={p.pageType} position="after_first_screen" />
          {p.children}
          <LicenceBox ctx={p.ctx} pageType={p.pageType} position="above_footer" />
        </div>
      </main>
      {/* DS-2: the office page is the address, so its footer gives neither address nor link. */}
      <Footer ctx={p.ctx} place={p.pageType === 'office' ? 'none' : 'address'} />
    </>
  )
}

/** The layout of a task page (booking, ticket, request, check, error; booking.fa.html): header,
 *  a narrow `main` with no first-screen band and no action bar, the footer. The licence box, when
 *  these page types carry it, sits at the end of `main`, outside the first screen in either
 *  configured position. `pageType` null: the box is never shown (the error pages). */
export function TaskLayout(p: {
  ctx: PageContext
  pageType: PageType | null
  languages: Alternates
  /** DS-2, DS-22: 'link' where the page shows a ticket, which carries the address. */
  footer?: FooterPlace
  /** (DS-31) The menu's item for this page (booking, check), marked `aria-current`. */
  current?: string
  children: ReactNode
}): ReactElement {
  const box = p.ctx.config.licence.box
  return (
    <>
      <Header
        ctx={p.ctx}
        home={false}
        languages={p.languages}
        {...(p.current === undefined ? {} : { current: p.current })}
      />
      <main id="main" className="wrap task">
        {p.children}
        {box === null || p.pageType === null ? null : (
          <LicenceBox ctx={p.ctx} pageType={p.pageType} position={box.position} />
        )}
      </main>
      <Footer ctx={p.ctx} place={p.footer ?? 'address'} />
    </>
  )
}
