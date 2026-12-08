// Header of every public page (design-spec "What is on each screen", Header): skip link, mark
// (with the name and role off the home page), the menu row, the language word, call and book,
// and the menu in a native `details`, which works without script.
import { paths } from '@clinic/shared'
import type { ReactElement } from 'react'
import { formatPhone, telHref } from '../format.js'
import { dict, otherLang } from '../i18n/index.js'
import { navigation, type NavItem, type PageContext } from './context.js'
import { Mark } from './drawings.js'
import { Icon } from './icons.js'

export interface HeaderProps {
  ctx: PageContext
  home: boolean
  /** Key of the current page's item, marked `aria-current`. */
  current?: string
  /** The same page in the other language. */
  alternate: string
}

function Item({ item, current, sep = false }: { item: NavItem; current?: string; sep?: boolean }) {
  return (
    <li className={sep ? 'menu__sep' : undefined}>
      <a href={item.href} aria-current={item.key === current ? 'page' : undefined}>
        {item.label}
      </a>
    </li>
  )
}

export function Header({ ctx, home, current, alternate }: HeaderProps): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const other = otherLang(lang)
  const nav = navigation(ctx)
  const mark = config.identity.eye_mark ? <Mark /> : null
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header className={home ? 'top on-dark top--over' : 'top on-dark'}>
        <div className="wrap top__in">
          {home ? (
            <span className="brand">{mark}</span>
          ) : (
            <a className="brand" href={paths.home(lang)}>
              {mark}
              <span>
                <b>{config.doctor.name[lang]}</b>
                <span>{config.doctor.role[lang]}</span>
              </span>
            </a>
          )}
          <nav className="nav" aria-label={t.siteSections}>
            <ul>
              {nav.main.map((item) => (
                <Item key={item.key} item={item} {...(current === undefined ? {} : { current })} />
              ))}
            </ul>
          </nav>
          <a
            className={other === 'en' ? 'lang sys' : 'lang'}
            href={alternate}
            lang={other}
            hrefLang={other}
          >
            {t.otherLanguage}
          </a>
          <a className="top__call" href={telHref(config.office.phone)}>
            <Icon name="phone" />
            <span className="vh">{`${t.call} `}</span>
            <bdi>{formatPhone(config.office.phone, lang)}</bdi>
          </a>
          <a className="btn btn--s top__book" href={paths.booking(lang)}>
            {t.book}
          </a>
          <details className="menu">
            <summary>
              <Icon name="menu" />
              <span>{t.menu}</span>
            </summary>
            <nav className="menu__panel" aria-label={t.siteSections}>
              <ul>
                {nav.main.map((item) => (
                  <Item
                    key={item.key}
                    item={item}
                    {...(current === undefined ? {} : { current })}
                  />
                ))}
                {nav.more.map((item, i) => (
                  <Item
                    key={item.key}
                    item={item}
                    sep={i === 0}
                    {...(current === undefined ? {} : { current })}
                  />
                ))}
              </ul>
            </nav>
          </details>
        </div>
      </header>
    </>
  )
}

/** The phone action bar (under 48rem): call in two lines, and book. On the home page it arrives late. */
export function ActionBar({ ctx, late }: { ctx: PageContext; late: boolean }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  return (
    <nav className={late ? 'bar bar--late' : 'bar'} aria-label={t.callAndBook}>
      <a className="btn btn--line bar__call" href={telHref(config.office.phone)}>
        <span className="bar__lbl">{t.call}</span>
        <bdi className="bar__num">{formatPhone(config.office.phone, lang)}</bdi>
      </a>
      <a className="btn" href={paths.booking(lang)}>
        <Icon name="calendar" />
        {t.book}
      </a>
    </nav>
  )
}
