// Header of every public page (design-spec "What is on each screen", Header): skip link, the leaves mark
// (alone on the home page, else with the name and role; cr-11-T97, one switch), call and book, and the menu in a native `details`,
// which works without script. (cr-3, DS-28) The row of page links is retired: the menu is the
// header's one navigation, in every language at every width. (cr-10-1, DS-94) The languages are
// one control that opens a panel, and (cr-10-8, DS-97) the patients' sign-in link is always on
// screen: both in the header's row on the home page and in a strip above the header on every
// other page.
// (cr-4-4, DS-35) The menu's scrim is its button's own pseudo-element, so a tap outside the panel
// closes it without script; site.js adds Escape, focus leaving the panel and following a link.
// (cr-11-T86, DS-132 to DS-134) The panel lists the site's own pages first, then the areas as one
// group: each headed by its drawing and name with its topics under it (Persian and English). The
// group is in the page twice and the stylesheet shows one: closed in a native `details` below
// 64rem, open beside the pages from there. No script opens or chooses.
import { paths, portalPaths, type Lang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { formatPhone, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { isCoreLang, LANG_INFO, langsOf, type Alternates } from '../i18n/langs.js'
import { menu, type ClinicItem, type MenuArea, type PageContext } from './context.js'
import { Mark, Sketch } from './drawings.js'
import { Icon } from './icons.js'

export interface HeaderProps {
  ctx: PageContext
  home: boolean
  /** Key of the current page's item, marked `aria-current`. */
  current?: string
  /** (DS-31) On a topic page, the topic's slug: its link in the menu is the current page and its
   *  area's head (`current`) the current section. */
  topic?: string
  /** The same page in each language it exists in. */
  languages: Alternates
  /** (cr-3, BA-19, R29) On an area or topic page, its area id: the book button carries it as the
   *  booking page's fragment, so the reason is already chosen there, as in the visit panel. */
  reason?: string
}

/** The booking page, with the area as its fragment when the page belongs to one. */
export const bookHref = (lang: Lang, reason?: string): string =>
  reason === undefined ? paths.booking(lang) : `${paths.booking(lang)}#${reason}`

/** (DS-31) The current page has `aria-current="page"`; on a topic page its area's head is the
 *  current section, `aria-current="true"`. */
function AreaGroup({
  area,
  current,
  topic,
  id,
}: {
  area: MenuArea
  /** The drawing's id: the group is in the page twice, an id once. */
  id: string
  current?: string
  topic?: string
}): ReactElement {
  const here = area.key === current
  return (
    <li className="mgroup">
      <a
        className="mgroup__h"
        href={area.href}
        aria-current={here ? (topic === undefined ? 'page' : 'true') : undefined}
      >
        {area.drawing === null ? null : <Sketch drawing={area.drawing} id={id} />}
        <span>{area.label}</span>
      </a>
      {area.topics.length === 0 ? null : (
        <ul>
          {area.topics.map((x) => (
            <li key={x.key}>
              <a
                href={x.href}
                aria-current={here && x.key === `${area.key}/${topic ?? ''}` ? 'page' : undefined}
              >
                {x.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function ClinicLink({ item, current }: { item: ClinicItem; current?: string }): ReactElement {
  return (
    <li>
      <a
        href={item.href}
        hrefLang={item.hrefLang}
        aria-current={item.key === current ? 'page' : undefined}
      >
        <Icon name={item.icon} />
        <span>{item.label}</span>
      </a>
    </li>
  )
}

/** The names a page's own served fonts draw (BA-12, DS-8): Vazirmatn draws Arabic script, the
 *  Arabic page adds Atkinson for Latin, the Tajik page's Noto Sans draws Latin and Cyrillic. Any
 *  other name is set in the system font (`sys`, F9), so the panel never downloads another
 *  language's font file for one word (DS-8; section 10's font row). */
const DRAWN_BY_PAGE_FONT: Record<Lang, readonly Lang[]> = {
  fa: ['fa', 'ar'],
  en: ['en'],
  ar: ['fa', 'en', 'ar'],
  tg: ['en', 'tg'],
}

/** (cr-10-1, DS-94) The language control: a native `details` whose button is the globe and the
 *  current language's own name. Its panel lists every language the page exists in, in the fixed
 *  order fa, en, ar, tg (four on a key page, Persian and English on any other), each a plain link
 *  to the same page in that language. A tap outside closes it without script (the button's
 *  pseudo-element, as the menu's scrim); `name` keeps it and the menu from being open together. */
export function LangMenu({ lang, languages }: { lang: Lang; languages: Alternates }): ReactElement {
  const here = LANG_INFO[lang]
  return (
    <details className="lang" name="top">
      <summary>
        <Icon name="globe" />
        <span className="vh">{`${here.languageWord}: `}</span>
        <span>{here.name}</span>
        <Icon name="down" />
      </summary>
      <ul className="lang__panel on-light">
        {langsOf(languages).map((l) => (
          <li key={l}>
            <a
              href={languages[l]}
              lang={l}
              dir={LANG_INFO[l].dir}
              hrefLang={l}
              className={DRAWN_BY_PAGE_FONT[lang].includes(l) ? undefined : 'sys'}
              aria-current={l === lang ? 'true' : undefined}
            >
              {LANG_INFO[l].name}
              {l === lang ? <Icon name="check" /> : null}
            </a>
          </li>
        ))}
        {/* (cr-11-T121, DS-174) True only with the script, which shows it (site.js). */}
        <li className="lang__keep" hidden>
          {dict(lang).langKept}
        </li>
      </ul>
    </details>
  )
}

/** (cr-10-8, DS-97) "Sign in" in the header of every public page. Arabic and Tajik lead to
 *  the English page: the accessible name says so in the page's words, the "EN" tag to the eye. */
function SignIn({ lang }: { lang: Lang }): ReactElement {
  const label = dict(lang).nav.signIn
  const cut = label.indexOf(' (')
  const english = !isCoreLang(lang)
  return (
    <a
      className="top__signin"
      href={portalPaths.signIn(isCoreLang(lang) ? lang : 'en')}
      hrefLang={english ? 'en' : undefined}
    >
      <Icon name="signin" />
      <span className="top__signin-w">{cut < 0 ? label : label.slice(0, cut)}</span>
      {cut < 0 ? null : <span className="vh">{label.slice(cut)}</span>}
      {english ? (
        <span className="top__en" lang="en" dir="ltr" aria-hidden="true">
          EN
        </span>
      ) : null}
    </a>
  )
}

/** (cr-4-7, DS-33; cr-11-T118) The note on an English, Arabic or Tajik home page opened at `/`, whose
 *  language the server chose. Served in every such page, identical for every visitor (so a stored
 *  copy is too); the stylesheet hides it unless the `seen` script put `autolang` on <html> before
 *  paint, so without script it never shows and showing it moves nothing. */
function AutoNote({ lang }: { lang: Lang }): ReactElement | null {
  const note = dict(lang).autoNote
  if (note === null) return null
  return (
    <p className="langnote" id="langnote" role="status">
      <span>{note.text}</span>
      <button type="button" className="langnote__x" aria-label={note.keep}>
        <Icon name="close" />
      </button>
    </p>
  )
}

export function Header({
  ctx,
  home,
  current,
  topic,
  languages,
  reason,
}: HeaderProps): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const nav = menu(ctx)
  const mark = config.identity.mark ? <Mark /> : null
  const areas = (list: 'n' | 'w') => (
    <ul className="menu__groups" aria-labelledby={`mg-${list}`}>
      {nav.areas.map((area) => (
        <AreaGroup
          key={area.key}
          area={area}
          id={`m${list}-${area.key}`}
          {...(current === undefined ? {} : { current })}
          {...(topic === undefined ? {} : { topic })}
        />
      ))}
    </ul>
  )
  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      {/* DS-94, DS-97: on every page but the home page the language control and the sign-in link
          are a strip above the header, the first Tab stops after the skip link. */}
      {home ? null : (
        <nav
          className="langbar on-dark"
          aria-label={`${LANG_INFO[lang].languageWord}${t.listSep}${t.nav.signIn.split(' (')[0] ?? ''}`}
        >
          <div className="langbar__in">
            <LangMenu lang={lang} languages={languages} />
            <SignIn lang={lang} />
          </div>
        </nav>
      )}
      <header className={home ? 'top on-dark top--over' : 'top on-dark'}>
        <div className="wrap top__in">
          {home ? (
            // Alone there, as his name is the page's heading; nothing at all when it is off.
            mark === null ? null : (
              <a
                className="brand"
                href={paths.home(lang)}
                aria-current="page"
                aria-label={config.doctor.name[lang]}
              >
                {mark}
              </a>
            )
          ) : (
            <a className="brand" href={paths.home(lang)}>
              {mark}
              <span>
                <b>{config.doctor.name[lang]}</b>
                <span>{config.doctor.role[lang]}</span>
              </span>
            </a>
          )}
          {home ? <LangMenu lang={lang} languages={languages} /> : null}
          <a className="top__call" href={telHref(config.office.phone)}>
            <Icon name="phone" />
            <span className="vh">{`${t.call} `}</span>
            <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
          </a>
          {home ? <SignIn lang={lang} /> : null}
          <a className="btn btn--s top__book" href={bookHref(lang, reason)}>
            {t.book}
          </a>
          <details className="menu" name="top">
            <summary>
              <Icon name="menu" />
              <span>{t.menu}</span>
            </summary>
            <nav className="menu__panel on-light" aria-label={t.siteSections}>
              <ul className="msite" aria-label={t.footer.site}>
                {nav.clinic.map((item) => (
                  <ClinicLink
                    key={item.key}
                    item={item}
                    {...(current === undefined ? {} : { current })}
                  />
                ))}
              </ul>
              <details className="mareas mareas--narrow">
                <summary>
                  <Icon name="eye" />
                  <span id="mg-n">{t.home.areasHeading}</span>
                  <Icon name="down" />
                </summary>
                {areas('n')}
              </details>
              <div className="mareas mareas--wide">
                <p className="mlabel" id="mg-w">
                  {t.home.areasHeading}
                </p>
                {areas('w')}
              </div>
            </nav>
          </details>
          {home ? <AutoNote lang={lang} /> : null}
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
        <bdi dir="ltr" className="bar__num">
          {formatPhone(config.office.phone, lang)}
        </bdi>
      </a>
      <a className="btn" href={bookHref(lang, reason)}>
        <Icon name="calendar" />
        {t.book}
      </a>
    </nav>
  )
}
