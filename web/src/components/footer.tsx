// Footer of every public page (design-spec, Footer), the map-app links and the office number.
// cr-2-4a (DS-1, DS-2; manager decision cr-2 1): the footer is the one place a page gives the
// address, with a link to the office page under it; no "own site" sentence and no map-app line.
// The office page's footer has neither; a ticket's footer (booking confirmation, check result)
// has the link only, because the ticket carries the address.
import { paths } from '@clinic/shared'
import { Fragment, type ReactElement } from 'react'
import { formatPhone, hoursLine, mapLink, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { navigation, type PageContext } from './context.js'

/** The three map apps in the page language's order; none when the configuration switches them off. */
export function mapApps(ctx: PageContext): { key: string; label: string; href: string }[] {
  const { config, lang } = ctx
  if (!config.office.map_links_on) return []
  const t = dict(lang).maps
  return t.order.map((key) => ({
    key,
    label: t[key],
    href: mapLink(config.office.map_links[key], config),
  }))
}

/** The office's one number (cr-1-8), as a call link. */
export function Phone({ ctx }: { ctx: PageContext }): ReactElement {
  const number = ctx.config.office.phone
  return (
    <a href={telHref(number)}>
      <bdi>{formatPhone(number, ctx.lang)}</bdi>
    </a>
  )
}

/** (cr-2, R44, BA-15, DS-9) The configured line saying which language the office speaks
 *  (`office.languages_line`): on Arabic and Tajik pages only, null on Persian and English ones. */
export function languagesLine(ctx: Pick<PageContext, 'config' | 'lang'>): string | null {
  return isCoreLang(ctx.lang) ? null : ctx.config.office.languages_line[ctx.lang]
}

/** DS-9: the languages line in small soft text, shown directly after the office number wherever
 *  the number is text (not in the header, the hero's call button or the bottom bar). `as` is the
 *  element the place needs: a `dd` after the number's `dd`, else a `span` after a line break. */
export function LanguagesLine({
  ctx,
  as = 'span',
}: {
  ctx: Pick<PageContext, 'config' | 'lang'>
  as?: 'span' | 'dd' | 'p'
}): ReactElement | null {
  const line = languagesLine(ctx)
  if (line === null) return null
  if (as === 'span')
    return (
      <>
        <br />
        <span className="small soft langs-line">{line}</span>
      </>
    )
  const Tag = as
  return <Tag className="small soft langs-line">{line}</Tag>
}

/** The configured profile links (cr-1-14, R6): each only when its address is set. */
export function profileLinks(
  ctx: PageContext,
): { key: 'instagram' | 'linkedin'; href: string; text: string; name: string }[] {
  const t = dict(ctx.lang).footer.profiles
  return (['instagram', 'linkedin'] as const).flatMap((key) => {
    const href = ctx.config.links[key]
    return href === null ? [] : [{ key, href, ...t[key] }]
  })
}

/** "Dr Ferdowsi on: Instagram, LinkedIn" (design-spec "Profile line"): plain same-tab links to
 *  the configured addresses, nothing loaded from either site; no line when neither is set. */
export function ProfileLine({
  ctx,
  className,
}: {
  ctx: PageContext
  className: string
}): ReactElement | null {
  const links = profileLinks(ctx)
  if (links.length === 0) return null
  const t = dict(ctx.lang)
  return (
    <p className={className}>
      {`${t.footer.profiles.lead} `}
      {links.map((link, i) => (
        <Fragment key={link.key}>
          {i > 0 ? t.listSep : null}
          <a href={link.href} rel="noopener noreferrer" aria-label={link.name}>
            {link.text}
          </a>
        </Fragment>
      ))}
    </p>
  )
}

/** What the footer says about where the office is (DS-1, DS-2). */
export type FooterPlace = 'address' | 'link' | 'none'

export function Footer({
  ctx,
  place = 'address',
}: {
  ctx: PageContext
  place?: FooterPlace
}): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const nav = navigation(ctx)
  const site = [
    ...nav.main.slice(ctx.areas.length),
    ...nav.more,
    { key: 'privacy', label: t.nav.privacy, href: paths.privacy(lang) },
  ]
  return (
    <footer className="foot on-dark">
      <div className="wrap">
        <div className="foot__grid">
          <div className="stack">
            <p className="foot__name">{config.doctor.name[lang]}</p>
            {place === 'address' ? (
              <p className="foot__addr">
                <b>{t.officeLabel}</b> {config.office.address[lang]}
              </p>
            ) : null}
            {place === 'none' ? null : (
              <p>
                <a href={paths.office(lang)}>{places(lang).about.officeLink}</a>
              </p>
            )}
            <p>{hoursLine(config, lang)}</p>
            <p>
              <Phone ctx={ctx} />
              <LanguagesLine ctx={ctx} />
            </p>
            <ProfileLine ctx={ctx} className="social small soft" />
          </div>
          <nav aria-label={t.footer.treatments}>
            <h2>{t.footer.treatments}</h2>
            <ul>
              {nav.main.slice(0, ctx.areas.length).map((item) => (
                <li key={item.key}>
                  <a href={item.href}>{item.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t.footer.site}>
            <h2>{t.footer.site}</h2>
            <ul>
              {site.map((item) => (
                <li key={item.key}>
                  <a href={item.href}>{item.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <p className="foot__base">{t.footer.general}</p>
      </div>
    </footer>
  )
}
