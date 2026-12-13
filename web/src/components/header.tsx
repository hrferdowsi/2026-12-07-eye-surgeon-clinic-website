// Header of every public page (design-spec "What is on each screen", Header): skip link, mark
// (with the name and role off the home page), the language control, call and book, and the menu
// in a native `details`, which works without script. (cr-3, DS-28) The row of page links is
// retired: the menu is the header's one navigation, in every language at every width.
// (cr-2, DS-3, DS-4) The language control: on a page in four languages a `details` disclosure
// with the globe and the four names; on a page in Persian and English the single word.
import { paths, type CoreLang, type Lang } from '@clinic/shared'
import type { ReactElement } from 'react'
import { formatPhone, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import {
  coreLang,
  LANG_INFO,
  langsOf,
  OTHER_CORE,
  SWITCH_ORDER,
  type Alternates,
} from '../i18n/langs.js'
import { navigation, type NavItem, type PageContext } from './context.js'
import { Mark } from './drawings.js'
import { Icon } from './icons.js'

export interface HeaderProps {
  ctx: PageContext
  home: boolean
  /** Key of the current page's item, marked `aria-current`. */
  current?: string
  /** The same page in each language it exists in. */
  languages: Alternates
  /** (cr-3, BA-19, R29) On an area or topic page, its area id: the book button carries it as the
   *  booking page's fragment, so the reason is already chosen there, as in the visit panel. */
  reason?: string
}

/** The booking page, with the area as its fragment when the page belongs to one. */
export const bookHref = (lang: Lang, reason?: string): string =>
  reason === undefined ? paths.booking(lang) : `${paths.booking(lang)}#${reason}`

function Item({ item, current, sep = false }: { item: NavItem; current?: string; sep?: boolean }) {
  return (
    <li className={sep ? 'menu__sep' : undefined}>
      <a href={item.href} aria-current={item.key === current ? 'page' : undefined}>
        {item.label}
      </a>
    </li>
  )
}

/** The single word of a two-language page (F9, DS-4): the other language's name. English is set
 *  in the system font on a Persian page, so the page never loads the Latin font for one word. */
const WORD_CLASS: Record<CoreLang, string> = { fa: 'lang', en: 'lang sys' }

function LangWord({ lang, languages }: { lang: Lang; languages: Alternates }): ReactElement {
  const other = OTHER_CORE[coreLang(lang)]
  return (
    <a className={WORD_CLASS[other]} href={languages[other]} lang={other} hrefLang={other}>
      {LANG_INFO[other].name}
    </a>
  )
}

/** DS-3: the four-language switch, a native disclosure (works without script). Each name is in
 *  its own language (`lang`, `dir`, `hreflang`); a name other than the page's own is set in the
 *  system font (`sys`), so opening the panel never downloads another language's font file. */
export function LangSwitch({
  lang,
  languages,
}: {
  lang: Lang
  languages: Alternates
}): ReactElement {
  const self = LANG_INFO[lang]
  return (
    <details className="langs">
      <summary>
        <Icon name="globe" />
        <span className="vh">{`${self.languageWord}: `}</span>
        <span className="langs__name">{self.name}</span>
      </summary>
      <ul className="langs__panel">
        {SWITCH_ORDER.map((l) => (
          <li key={l}>
            <a
              href={languages[l]}
              lang={l}
              dir={LANG_INFO[l].dir}
              hrefLang={l}
              className={l === lang ? undefined : 'sys'}
              aria-current={l === lang ? 'true' : undefined}
            >
              {LANG_INFO[l].name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function Header({ ctx, home, current, languages, reason }: HeaderProps): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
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
          {langsOf(languages).length === SWITCH_ORDER.length ? (
            <LangSwitch lang={lang} languages={languages} />
          ) : (
            <LangWord lang={lang} languages={languages} />
          )}
          <a className="top__call" href={telHref(config.office.phone)}>
            <Icon name="phone" />
            <span className="vh">{`${t.call} `}</span>
            <bdi>{formatPhone(config.office.phone, lang)}</bdi>
          </a>
          <a className="btn btn--s top__book" href={bookHref(lang, reason)}>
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
export function ActionBar({
  ctx,
  late,
  reason,
}: {
  ctx: PageContext
  late: boolean
  reason?: string
}): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  return (
    <nav className={late ? 'bar bar--late' : 'bar'} aria-label={t.callAndBook}>
      <a className="btn btn--line bar__call" href={telHref(config.office.phone)}>
        <span className="bar__lbl">{t.call}</span>
        <bdi className="bar__num">{formatPhone(config.office.phone, lang)}</bdi>
      </a>
      <a className="btn" href={bookHref(lang, reason)}>
        <Icon name="calendar" />
        {t.book}
      </a>
    </nav>
  )
}
