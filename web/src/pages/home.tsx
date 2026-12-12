// Home page, S1 and S2 (design-spec "What is on each screen"; mockups home.fa.html, home.en.html).
// Every fact comes from SiteConfig or the content; an unset value renders nothing (M5).
import { paths } from '@clinic/shared'
import type { ReactElement } from 'react'
import { Approach } from '../components/approach.js'
import type { PageContext } from '../components/context.js'
import { Branch, Sketch, Strings } from '../components/drawings.js'
import { Phone } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { Picture } from '../components/picture.js'
import {
  cityLine,
  formatPhone,
  hoursLine,
  officeDays,
  telHref,
  weekFromSaturday,
} from '../format.js'
import { dict } from '../i18n/index.js'
import { places } from '../i18n/places.js'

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
          <p className="hero__role">{config.doctor.role[lang]}</p>
          <p className="hero__areas">{ctx.areas.map((a) => a.name).join(' · ')}</p>
          {config.doctor.fellowship_line === null ? null : (
            <p className="hero__fellow">{config.doctor.fellowship_line[lang]}</p>
          )}
          {/* DS-10: no street. Persian: the city, then the hours; English: one hours line. */}
          <ul className="hero__office">
            {lang === 'fa' ? (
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
                {lang === 'fa' ? null : <b>{`${t.officeLabel} `}</b>}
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
              <bdi>{formatPhone(config.office.phone, lang)}</bdi>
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
            <p>{hoursLine(config, lang)}</p>
            <div className="btn-row">
              <a className="btn" href={paths.booking(lang)}>
                <Icon name="calendar" />
                {t.book}
                <Icon name="chev" />
              </a>
            </div>
          </div>
          <div className="band__side stack">
            <p>{t.home.requestLine}</p>
            <div className="btn-row">
              <a className="btn btn--line" href={`${paths.booking(lang)}#request`}>
                {t.home.requestButton}
              </a>
            </div>
            <p className="small soft">{t.home.privacyLine}</p>
          </div>
        </div>
      </div>
    </section>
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
            <figcaption>{t.theatreCaption}</figcaption>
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
          <div className="note">
            {config.identity.strings ? <Strings /> : null}
            <p>{config.doctor.personal_note[lang]}</p>
          </div>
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

function Reading({ ctx }: { ctx: PageContext }): ReactElement | null {
  const { lang } = ctx
  const t = dict(lang).home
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

function Abroad({ ctx }: { ctx: PageContext }): ReactElement {
  const { lang } = ctx
  const t = dict(lang).home
  return (
    <section className="sec" aria-labelledby="h-abroad">
      <div className="wrap">
        <div className="abroad">
          <div className="stack">
            <h2 id="h-abroad">{t.abroadHeading}</h2>
            <p className="lead">{ctx.config.abroad.form_on ? t.abroadLead : t.abroadLeadNoForm}</p>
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

/** The page body; the shell wraps it. On the English page the abroad box follows the areas (R10). */
export function HomePage({ ctx }: { ctx: PageContext }): ReactElement {
  const { lang } = ctx
  const alternate = paths.home(lang === 'fa' ? 'en' : 'fa')
  return (
    <Layout ctx={ctx} pageType="home" home alternate={alternate} first={<Hero ctx={ctx} />}>
      <Areas ctx={ctx} />
      {lang === 'en' ? <Abroad ctx={ctx} /> : null}
      <Booking ctx={ctx} />
      <About ctx={ctx} />
      <Office ctx={ctx} />
      <Reading ctx={ctx} />
      {lang === 'fa' ? <Abroad ctx={ctx} /> : null}
    </Layout>
  )
}
