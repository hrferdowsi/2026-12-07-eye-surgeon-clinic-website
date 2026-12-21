// About the doctor, S7 and S22 (design-spec "What is on each screen"; mockups/about.*.html; R11).
// Every fact is configured. A class 3 fact that is unset (fellowship title, council number,
// publications, experience line) renders nothing, heading included (M5).
import { paths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Approach } from '../components/approach.js'
import type { PageContext } from '../components/context.js'
import { Sketch, Strings } from '../components/drawings.js'
import { ProfileLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { Picture } from '../components/picture.js'
import { Crumbs, VisitPanel } from '../components/reading.js'
import { digits, hoursLine } from '../format.js'
import { dict } from '../i18n/index.js'
import { keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { EXAM } from '../images/manifest.js'

const PORTRAIT_SIZES = '(min-width: 60rem) 15rem, 6.5rem'

function Head({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const a = places(lang).about
  const name = config.doctor.name[lang]
  const portrait = ctx.images.get('portrait')
  const spellings = config.doctor.other_spellings
  return (
    <div className="phead on-dark">
      <div className="wrap phead__in phead__in--photo">
        <Crumbs ctx={ctx} crumbs={[{ label: t.nav.about }]} />
        <h1>
          {name}{' '}
          <small>
            {a.roleLine(config.doctor.role[lang])}
            {spellings.length === 0 ? null : (
              <>
                {` ${a.alsoWritten} `}
                <span lang="en" dir="ltr">
                  {spellings.join(', ')}
                </span>
              </>
            )}
          </small>
        </h1>
        {portrait === undefined ? null : (
          <div className="phead__photo">
            <Picture image={portrait} alt={t.home.portraitAlt(name)} sizes={PORTRAIT_SIZES} eager />
          </div>
        )}
      </div>
    </div>
  )
}

function List({ items }: { items: readonly string[] }): ReactElement {
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function AboutPage({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const a = places(lang).about
  const d = config.doctor
  const theatre = ctx.images.get('theatre')
  const exam = ctx.images.get(EXAM)
  // The fellowship line closes the list unless a training entry already names it (cr-1-3: the
  // training holds "Orbit & Plastic Fellowship, Shahid Beheshti …", so it is said once).
  const studied = d.training.map((x) => x[lang])
  const fellowship = d.fellowship_line?.[lang]
  const training =
    fellowship === undefined || studied.some((x) => x.startsWith(fellowship))
      ? studied
      : [...studied, fellowship]
  return (
    <Layout
      ctx={ctx}
      pageType="about"
      home={false}
      current="about"
      languages={keyAlternates(paths.about)}
      first={<Head ctx={ctx} />}
    >
      <div className="wrap article-grid">
        <div className="stack-l">
          <div className="prose">
            <h2>{a.posts}</h2>
            <List items={d.posts.map((x) => x[lang])} />
            {d.experience_line === null ? null : <p>{d.experience_line[lang]}</p>}
            <h2>{a.training}</h2>
            <List items={training} />
            <h2 id="h-note">{a.note}</h2>
          </div>
          <div className="note">
            {config.identity.strings ? <Strings /> : null}
            <p>{d.personal_note[lang]}</p>
          </div>
          {ctx.areas.length === 0 ? null : (
            <>
              <div className="prose">
                <h2>{a.operates}</h2>
                <Approach ctx={ctx} />
              </div>
              <ul className="areas areas--col">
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
            </>
          )}
          <div className="prose">
            <h2>{a.sees}</h2>
            <p>{a.seesLine(config.office.postal.locality[lang], hoursLine(config, lang))}</p>
            <p>
              <a href={paths.office(lang)}>{a.officeLink}</a>
            </p>
            {exam === undefined ? null : (
              <figure className="shot shot--exam">
                <Picture image={exam} alt={t.photo.exam.alt(d.name[lang])} />
                <figcaption>{t.photo.exam.caption}</figcaption>
              </figure>
            )}
            <ProfileLine ctx={ctx} className="social" />
            {d.council_number === null ? null : (
              <>
                <h2>{a.registration}</h2>
                <p>{a.councilNumber(digits(d.council_number, lang))}</p>
              </>
            )}
            {d.publications === null ? null : (
              <>
                <h2>{a.publications}</h2>
                <List items={d.publications.map((x) => x[lang])} />
              </>
            )}
          </div>
        </div>
        <aside className="aside stack-l" aria-label={t.reading.asideArea}>
          {theatre === undefined ? null : (
            <figure className="snap">
              <Picture image={theatre} alt={t.home.theatreAlt(d.name[lang])} />
              <figcaption>{t.home.theatreCaption}</figcaption>
            </figure>
          )}
          <VisitPanel ctx={ctx} />
        </aside>
      </div>
    </Layout>
  )
}
