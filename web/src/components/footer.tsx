// Footer of every public page (design-spec, Footer), the map-app links and the office number.
// cr-2-4a (DS-1, DS-2; manager decision cr-2 1): the footer is the one place a page gives the
// address, with a link to the office page under it; no "own site" sentence and no map-app line.
// The office page's footer has neither; a ticket's footer (booking confirmation, check result)
// has the link only, because the ticket carries the address.
// cr-4 (DS-1 amended, DS-36, DS-37): the first column's lines are a list with icons (pin, clock,
// phone), and after the number the line for visitors outside Iran with a plane, linking to the
// abroad page of the same language (the contact page in Arabic and Tajik), which therefore leaves
// the "Site" list. The profile links are glyphs, each a 44 px target with its accessible name.
import { paths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits, formatPhone, hoursLine, mapLink, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { serviceOn } from './service.js'
import { footerLinks, type PageContext } from './context.js'
import { Icon } from './icons.js'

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
      <bdi dir="ltr">{formatPhone(number, ctx.lang)}</bdi>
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

/** (cr-9-1) "Postal code: 1948845615" in the page's language and digits, where the address is
 *  written out (footer, office page); null while the configuration has no postal code. */
export function postalCodeLine(ctx: Pick<PageContext, 'config' | 'lang'>): string | null {
  const code = ctx.config.office.postal.postal_code
  return code === undefined ? null : places(ctx.lang).office.postalCode(digits(code, ctx.lang))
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

/** (cr-4-3, DS-36) "Dr Ferdousi on:" and then the glyphs: Instagram, LinkedIn, each a 44 by 44 px
 *  link holding its drawing, named by marketing's accessible name, with the network's name as
 *  `title`; no visible word. Plain same-tab links to the configured addresses, nothing loaded
 *  from either site; no line when neither is set. */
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
      <span>{t.footer.profiles.lead}</span>{' '}
      {links.map((link) => (
        <a
          key={link.key}
          href={link.href}
          rel="noopener noreferrer"
          aria-label={link.name}
          title={link.text}
        >
          <Icon name={link.key} />
        </a>
      ))}
    </p>
  )
}

/** What the footer says about where the office is (DS-1, DS-2). `error`: the address, and no line for
 *  visitors outside Iran. An error page is one file for every state of the online services, and that
 *  line's words follow the abroad form's (BA-161), so there it could be untrue. */
export type FooterPlace = 'address' | 'link' | 'none' | 'error'

export function Footer({
  ctx,
  place = 'address',
}: {
  ctx: PageContext
  place?: FooterPlace
}): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const links = footerLinks(ctx)
  const officeLink = <a href={paths.office(lang)}>{places(lang).about.officeLink}</a>
  const postal = postalCodeLine(ctx)
  return (
    <footer className="foot on-dark">
      <div className="wrap">
        <div className="foot__grid">
          <div className="stack">
            <p className="foot__name">{config.doctor.name[lang]}</p>
            <ul className="foot__facts">
              {place === 'address' || place === 'error' ? (
                <li className="foot__addr">
                  <Icon name="pin" />
                  <span>
                    <b>{t.officeLabel}</b> {config.office.address[lang]}
                    {postal === null ? null : (
                      <>
                        <br />
                        <span className="foot__postal">{postal}</span>
                      </>
                    )}
                    <br />
                    {officeLink}
                  </span>
                </li>
              ) : null}
              {place === 'link' ? (
                <li>
                  <Icon name="pin" />
                  <span>{officeLink}</span>
                </li>
              ) : null}
              <li>
                <Icon name="clock" />
                <span>{hoursLine(config, lang)}</span>
              </li>
              <li>
                <Icon name="phone" />
                <span>
                  <Phone ctx={ctx} />
                  <LanguagesLine ctx={ctx} />
                </span>
              </li>
              {place === 'error' ? null : (
                <li className="foot__out">
                  <Icon name="plane" />
                  <span>
                    {`${t.footer.outside.question} `}
                    {/* (MK-101) names the form only while it is there; else the page */}
                    <a href={paths.abroad(lang)}>
                      {serviceOn(ctx, 'abroad') ? t.footer.outside.link : t.home.abroadButton}
                    </a>
                  </span>
                </li>
              )}
            </ul>
            <ProfileLine ctx={ctx} className="social small soft" />
          </div>
          <nav aria-label={t.footer.treatments}>
            <h2>{t.footer.treatments}</h2>
            <ul>
              {links.areas.map((item) => (
                <li key={item.key}>
                  <a href={item.href}>{item.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t.footer.site}>
            <h2>{t.footer.site}</h2>
            <ul>
              {links.site.map((item) => (
                <li key={item.key}>
                  <a href={item.href} hrefLang={item.hrefLang}>
                    {item.label}
                  </a>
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
