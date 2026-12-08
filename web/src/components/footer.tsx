// Footer of every public page (design-spec, Footer), the map-app links and the phone pair.
import { paths } from '@clinic/shared'
import { Fragment, type ReactElement } from 'react'
import { formatPhone, hoursLine, mapLink, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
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

export function Phone({
  ctx,
  which,
}: {
  ctx: PageContext
  which: 'phone' | 'phone_2'
}): ReactElement {
  const number = ctx.config.office[which]
  return (
    <a href={telHref(number)}>
      <bdi>{formatPhone(number, ctx.lang)}</bdi>
    </a>
  )
}

export function Footer({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const nav = navigation(ctx)
  const site = [
    ...nav.main.slice(ctx.areas.length),
    ...nav.more,
    { key: 'privacy', label: t.nav.privacy, href: paths.privacy(lang) },
  ]
  const apps = mapApps(ctx)
  return (
    <footer className="foot on-dark">
      <div className="wrap">
        <div className="foot__grid">
          <div className="stack">
            <p className="foot__name">{config.doctor.name[lang]}</p>
            <p className="small soft">{config.office.own_site_line[lang]}</p>
            <p>
              <b>{t.officeLabel}</b> {config.office.address[lang]}
            </p>
            <p>{hoursLine(config, lang)}</p>
            <p>
              <Phone ctx={ctx} which="phone" />
              {t.listSep}
              <Phone ctx={ctx} which="phone_2" />
            </p>
            {apps.length === 0 ? null : (
              <p className="small soft">
                {`${t.home.mapsIn}: `}
                {apps.map((app, i) => (
                  <Fragment key={app.key}>
                    {i > 0 ? t.listSep : null}
                    <a href={app.href} rel="noopener">
                      {app.label}
                    </a>
                  </Fragment>
                ))}
              </p>
            )}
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
