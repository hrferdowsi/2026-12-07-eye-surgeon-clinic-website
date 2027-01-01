// Home page, S1 and S2 (design-spec "What is on each screen"; mockups home.fa.html, home.en.html).
// Every fact comes from SiteConfig or the content; an unset value renders nothing (M5).
import { paths, type CoreLang, type Lang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Approach } from '../components/approach.js'
import type { PageContext } from '../components/context.js'
import { Branch, Decor, Sketch } from '../components/drawings.js'
import { DushanbePanel } from '../components/dushanbe.js'
import { LanguagesLine, languagesLine, Phone } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { Picture } from '../components/picture.js'
import { serviceOn } from '../components/service.js'
import { BookByPhone, bookingOff, CallTheOffice, secondAction } from '../components/cant-find.js'
import {
  cityLine,
  formatPhone,
  hoursLine,
  officeDays,
  telHref,
  weekFromSaturday,
} from '../format.js'
import { coreDict, dict, tellsOfDushanbe } from '../i18n/index.js'
import { isCoreLang, keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'

/** The hero's office lines (S1, S2, S28, S29; cr-2): the Persian page names the city on a line
 *  of its own; the others, whose role line already ends with Tehran, Iran, give the hours only. */
const HERO_OFFICE: Record<Lang, 'city' | 'hours'> = {
  fa: 'city',
  en: 'hours',
  ar: 'hours',
  tg: 'hours',
}

/** (DS-17, S28, S29; M1, bug cr-11-sit2-regression-1) The English, Arabic and Tajik role line ends
 *  with the city and country, in the page's list separator ("…, Теҳрон, Эрон"; the Arabic comma on
 *  Arabic pages). */
const ROLE_CITY: Record<Lang, boolean> = { fa: false, en: true, ar: true, tg: true }

function Hero({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const portrait = ctx.images.get('portrait')
  const name = config.doctor.name[lang]
  return (
    <section className="hero on-dark" aria-labelledby="name">
      <div className="wrap hero__in">
        <div className="hero__photo">
          {portrait === undefined ? null : (
            <Picture image={portrait} alt={t.home.portraitAlt(name)} hero />
          )}
        </div>
        <div className="hero__body">
          <h1 className="hero__name" id="name">
            {name}
          </h1>
          <p className="hero__role">
            {ROLE_CITY[lang]
              ? `${config.doctor.role[lang]}${t.listSep}${cityLine(config, lang)}`
              : config.doctor.role[lang]}
          </p>
          <p className="hero__areas">{ctx.areas.map((a) => a.name).join(' · ')}</p>
          {config.doctor.fellowship_line === null ? null : (
            <p className="hero__fellow">{config.doctor.fellowship_line[lang]}</p>
          )}
          {/* DS-10: no street. Persian: the city, then the hours; English, Arabic and Tajik,
              whose role line already says Tehran, Iran: one hours line (HERO_OFFICE). */}
          <ul className="hero__office">
            {HERO_OFFICE[lang] === 'city' ? (
              <li>
                <Icon name="pin" />
                <span>
                  <b>{t.officeLabel}</b> {cityLine(config, lang)}
                </span>
              </li>
            ) : null}
            <li>
              <Icon name="clock" />
              <span>
                {HERO_OFFICE[lang] === 'city' ? null : <b>{`${t.officeLabel} `}</b>}
                {hoursLine(config, lang)}
              </span>
            </li>
          </ul>
          <div className="hero__actions">
            <a className="btn" href={paths.booking(lang)}>
              <Icon name="calendar" />
              {t.book}
            </a>
            <a className="btn btn--line" href={telHref(config.office.phone)}>
              <span>
                <Icon name="phone" />
              </span>
              <span>{t.call}</span>
              <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

function Areas({ ctx }: { ctx: PageContext }): ReactElement {
  const { lang } = ctx
  return (
    <section className="sec" aria-labelledby="h-areas">
      <div className="wrap">
        <h2 className="sec__h" id="h-areas">
          {dict(lang).home.areasHeading}
        </h2>
        <ul className="areas">
          {ctx.areas.map((area) => (
            <li key={area.id}>
              <a className="area" href={paths.area(lang, area.id)}>
                {area.drawing === null ? null : (
                  <Sketch drawing={area.drawing} id={`sk-${area.id}`} />
                )}
                <span>
                  <b>{area.name}</b>
                  <span>{area.line}</span>
                </span>
                <Icon name="chev" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Booking({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  if (bookingOff(ctx))
    return (
      <section className="sec" aria-labelledby="h-book">
        <div className="wrap">
          <div className="band band--one on-dark">
            {config.identity.sprig ? <Branch /> : null}
            <div className="stack">
              <h2 id="h-book">{t.bookingOff.heading}</h2>
              <BookByPhone ctx={ctx} lead />
            </div>
          </div>
        </div>
      </section>
    )
  const open = new Set(officeDays(config))
  return (
    <section className="sec" aria-labelledby="h-book">
      <div className="wrap">
        <div className="band on-dark">
          {config.identity.sprig ? <Branch /> : null}
          <div className="stack">
            <h2 id="h-book">{t.home.bookHeading}</h2>
            <p className="lead">{t.home.bookLead}</p>
            <ol className="week" aria-hidden="true">
              {weekFromSaturday().map((d) => (
                <li key={d} className={open.has(d) ? 'on' : undefined}>
                  {t.weekdayLetters[d]}
                </li>
              ))}
            </ol>
            <p>{`${t.home.bookHours} ${hoursLine(config, lang)}`}</p>
            <div className="btn-row">
              <a className="btn" href={paths.booking(lang)}>
                <Icon name="calendar" />
                {t.book}
                <Icon name="chev" />
              </a>
            </div>
          </div>
          <CantFindASide ctx={ctx} />
        </div>
      </div>
    </section>
  )
}

/** (cr-11-T84, cr-11-61; MK-85) The booking page's sentence, call link and second action, beside the
 *  card; the hours are in the first column. In Arabic and Tajik the office's language is said. */
function CantFindASide({ ctx }: { ctx: PageContext }): ReactElement {
  const t = dict(ctx.lang).cant
  const to = secondAction(ctx)
  const spoken = languagesLine(ctx)
  return (
    <div className="band__side stack">
      <p>{`${t.ask} ${to === null ? t.callOnly : t.ways}`}</p>
      <CallTheOffice ctx={ctx} />
      {spoken === null ? null : <p className="or__hours">{spoken}</p>}
      {to === null ? null : (
        <div className="btn-row">
          <a className="btn btn--line" href={to}>
            {t.go}
          </a>
        </div>
      )}
    </div>
  )
}

function About({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang).home
  const theatre = ctx.images.get('theatre')
  const also = t.alsoWritten(config.doctor.other_spellings.join(', '))
  return (
    <section className="sec" aria-labelledby="h-doc">
      <div className="wrap about">
        {theatre === undefined ? null : (
          <figure className="snap">
            <Picture image={theatre} alt={t.theatreAlt(config.doctor.name[lang])} />
          </figure>
        )}
        <div className="stack">
          <h2 className="sec__h" id="h-doc">
            {t.aboutHeading}
          </h2>
          <ul className="facts">
            {config.doctor.posts.map((post) => (
              <li key={post[lang]}>
                <Icon name="check" />
                <span>{post[lang]}</span>
              </li>
            ))}
          </ul>
          <Approach ctx={ctx} />
          {also === '' || config.doctor.other_spellings.length === 0 ? null : (
            <p className="small soft">{also}</p>
          )}
          <p>
            <a href={paths.about(lang)}>{t.aboutLink}</a>
          </p>
        </div>
      </div>
    </section>
  )
}

/** The office strip (DS-11, cr-2-4a, cr-2-2): days and hours, the number and one way to the
 *  office page; no address, no map chip, no photograph. */
function Office({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang).home
  return (
    <section className="sec sec--tint" aria-labelledby="h-office">
      <div className="wrap office-strip">
        <h2 className="sec__h" id="h-office">
          {t.officeHeading}
        </h2>
        <dl className="facts">
          <div>
            <dt>
              <Icon name="clock" />
              {t.daysAndHours}
            </dt>
            <dd>{hoursLine(config, lang)}</dd>
          </div>
          <div>
            <dt>
              <Icon name="phone" />
              {t.officePhone}
            </dt>
            <dd>
              <Phone ctx={ctx} />
            </dd>
            <LanguagesLine ctx={ctx} as="dd" />
          </div>
        </dl>
        <a className="btn btn--line" href={paths.office(lang)}>
          <Icon name="pin" />
          {places(lang).about.officeLink}
        </a>
      </div>
    </section>
  )
}

function Reading({ ctx, lang }: { ctx: PageContext; lang: CoreLang }): ReactElement | null {
  const t = coreDict(lang).home
  if (ctx.articles.length === 0) return null
  return (
    <section className="sec" aria-labelledby="h-read">
      <div className="wrap stack">
        <h2 className="sec__h" id="h-read">
          {t.readHeading}
        </h2>
        <ul className="linklist">
          {ctx.articles.slice(0, 4).map((a) => (
            <li key={a.slug}>
              <a href={paths.article(lang, a.slug)}>
                {a.heading}
                <Icon name="chev" />
              </a>
            </li>
          ))}
        </ul>
        <p>
          <a href={paths.articles(lang)}>{t.allArticles}</a>
        </p>
      </div>
    </section>
  )
}

function Abroad({ ctx, follow }: { ctx: PageContext; follow: boolean }): ReactElement {
  const { lang } = ctx
  const t = dict(lang).home
  const drawn = ctx.config.identity.sprig && lang === 'fa'
  return (
    // (cr-4-T15, DS-40) Directly under the Tajik Dushanbe panel it takes no space of its own above.
    <section className={follow ? 'sec sec--follow' : 'sec'} aria-labelledby="h-abroad">
      <div className="wrap">
        <div className={drawn ? 'abroad abroad--decor' : 'abroad'}>
          {/* (cr-11-T125, DS-154) On the Persian home no other drawing is in view beside it. */}
          {drawn ? <Decor name="bough" light /> : null}
          <div className="stack">
            <h2 id="h-abroad">{t.abroadHeading}</h2>
            <p className="lead">{serviceOn(ctx, 'abroad') ? t.abroadLead : t.abroadLeadNoForm}</p>
            <LanguagesLine ctx={ctx} as="p" />
          </div>
          <a className="btn" href={paths.abroad(lang)}>
            {t.abroadButton}
            <Icon name="chev" />
          </a>
        </div>
      </div>
    </section>
  )
}

type Section = 'dushanbe' | 'areas' | 'abroad' | 'booking' | 'about' | 'office' | 'reading'

/** The sheet's sections in each language's order (S1, S2, S28, S29; R10, DS-18): on the English
 *  page the abroad box follows the areas; on the Arabic and Tajik pages, whose readers almost all
 *  live abroad, it comes first, and there is no "read before you come" (no articles, R40). */
const SECTIONS: Record<Lang, readonly Section[]> = {
  fa: ['areas', 'booking', 'about', 'office', 'reading', 'abroad'],
  en: ['areas', 'abroad', 'booking', 'about', 'office', 'reading'],
  ar: ['abroad', 'areas', 'booking', 'about', 'office'],
  // (cr-4-T15, DS-40, DS-18 amended) The Dushanbe panel first, then the box for patients abroad.
  tg: ['dushanbe', 'abroad', 'areas', 'booking', 'about', 'office'],
}

function HomeSection({
  ctx,
  section,
}: {
  ctx: PageContext
  section: Section
}): ReactElement | null {
  switch (section) {
    case 'areas':
      return <Areas ctx={ctx} />
    case 'dushanbe':
      return tellsOfDushanbe(ctx.lang) ? <DushanbePanel ctx={ctx} lang={ctx.lang} /> : null
    case 'abroad':
      return <Abroad ctx={ctx} follow={SECTIONS[ctx.lang].indexOf('abroad') === 1} />
    case 'booking':
      return <Booking ctx={ctx} />
    case 'about':
      return <About ctx={ctx} />
    case 'office':
      return <Office ctx={ctx} />
    case 'reading':
      return isCoreLang(ctx.lang) ? <Reading ctx={ctx} lang={ctx.lang} /> : null
  }
}

/** The page body; the shell wraps it. */
export function HomePage({ ctx }: { ctx: PageContext }): ReactElement {
  return (
    <Layout
      ctx={ctx}
      pageType="home"
      home
      languages={keyAlternates(paths.home)}
      first={<Hero ctx={ctx} />}
    >
      {SECTIONS[ctx.lang].map((section) => (
        <HomeSection key={section} ctx={ctx} section={section} />
      ))}
    </Layout>
  )
}
