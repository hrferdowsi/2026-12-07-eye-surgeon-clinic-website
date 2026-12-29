// About the doctor, S7 (R11; cr-11-71 to cr-11-76; DS-176 to DS-184; mockups/about.*.html): one
// account of his life and work in five paragraphs, one heading with a paragraph on his interests,
// the profile line and the booking card. The words are configured (doctor.account), a paragraph
// that is null is left out, and a fact that is unset renders nothing (M5).
import { paths } from '@clinic/shared/core'
import { Fragment, type ReactElement } from 'react'
import { yearsInMedicine } from '../build/account.js'
import type { PageContext } from '../components/context.js'
import { ProfileLine } from '../components/footer.js'
import { Layout } from '../components/layout.js'
import { Picture } from '../components/picture.js'
import { Crumbs, VisitPanel } from '../components/reading.js'
import { digits } from '../format.js'
import { dict } from '../i18n/index.js'
import { keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { CLIFF } from '../images/manifest.js'

const PORTRAIT_SIZES = '(min-width: 60rem) 15rem, 6.5rem'
/** The photographs of the account are one size (DS-178, DS-180). */
const PLATE_SIZES = CLIFF.sizes

/** (DS-182, MK-99) His titles, the home page's line: one line with the dot between them, or each
 *  title on its own line with the dot clipped away. */
function Titles({ line }: { line: string }): ReactElement {
  return (
    <p className="phead__titles">
      <span className="phead__titles-in">
        {line.split(' · ').map((title, i) => (
          <Fragment key={title}>
            {i === 0 ? null : ' '}
            <span>
              {i === 0 ? null : <span className="phead__dot">· </span>}
              {title}
            </span>
          </Fragment>
        ))}
      </span>
    </p>
  )
}

function Head({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const name = config.doctor.name[lang]
  const portrait = ctx.images.get('portrait')
  const spellings = config.doctor.other_spellings
  const titles = config.doctor.fellowship_line
  return (
    <div className="phead on-dark">
      <div className="wrap phead__in phead__in--photo">
        <Crumbs ctx={ctx} crumbs={[{ label: t.nav.about }]} />
        <h1>{name}</h1>
        {portrait === undefined ? null : (
          <div className="phead__photo">
            <Picture image={portrait} alt={t.home.portraitAlt(name)} sizes={PORTRAIT_SIZES} eager />
          </div>
        )}
        {titles === null ? null : <Titles line={titles[lang]} />}
        {spellings.length === 0 ? null : (
          <p className="phead__also">
            {places(lang).about.alsoWritten}{' '}
            <span lang="en" dir="ltr">
              {spellings.join(', ')}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

/** A Persian name inside Arabic text («نگاه»): a word with a letter Arabic does not have. */
const PERSIAN_WORD = /([^\s،.]*[\u06AF\u067E\u0686\u0698][^\s،.]*)/

/** The paragraph's text; on the Arabic page a Persian name carries its own `lang` (BA-131). */
function Text({ ctx, text }: { ctx: PageContext; text: string }): ReactElement {
  if (ctx.lang !== 'ar') return <>{text}</>
  return (
    <>
      {text.split(PERSIAN_WORD).map((part, i) =>
        i % 2 === 0 ? (
          part
        ) : (
          <span key={i} lang="fa">
            {part}
          </span>
        ),
      )}
    </>
  )
}

export function AboutPage({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const a = places(lang).about
  const d = config.doctor
  const name = d.name[lang]
  const theatre = ctx.images.get('theatre')
  const cliff = ctx.images.get(CLIFF.name)
  const paragraph = (key: keyof typeof d.account, className: string) => {
    const text = d.account[key]?.[lang].replaceAll('{years}', yearsInMedicine(config, lang))
    return text === undefined ? null : (
      <p className={className}>
        <Text ctx={ctx} text={text} />
      </p>
    )
  }
  return (
    <Layout
      ctx={ctx}
      pageType="about"
      home={false}
      current="about"
      languages={keyAlternates(paths.about)}
      first={<Head ctx={ctx} />}
    >
      <div className="wrap life">
        {paragraph('lead', 'life__lead')}
        {paragraph('isfahan', 'life__p life__p--a')}
        {paragraph('tehran', 'life__p life__p--b')}
        {theatre === undefined ? null : (
          <figure className="plate plate--theatre">
            <Picture image={theatre} alt={t.home.theatreAlt(name)} sizes={PLATE_SIZES} />
          </figure>
        )}
        {paragraph('travel', 'life__p life__p--c')}
        {paragraph('view', 'life__p life__p--d')}
        <hr className="life__rule" />
        <section className="life__sec" aria-labelledby="h-outside">
          <h2 id="h-outside">{a.outside}</h2>
          <p>{d.personal_note[lang]}</p>
        </section>
        {cliff === undefined ? null : (
          <figure className="plate plate--cliff">
            <Picture image={cliff} alt={a.cliffAlt(name)} />
          </figure>
        )}
        <div className="life__end">
          {d.council_number === null ? null : (
            <p>{a.councilNumber(digits(d.council_number, lang))}</p>
          )}
          {d.publications === null ? null : (
            <p>{a.publications(d.publications.map((x) => x[lang]))}</p>
          )}
          <ProfileLine ctx={ctx} className="social" />
        </div>
        <VisitPanel ctx={ctx} wide />
      </div>
    </Layout>
  )
}
