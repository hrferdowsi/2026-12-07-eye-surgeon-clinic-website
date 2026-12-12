// The built page for patients abroad (design-spec S6, F7; R15, R15a): the text of
// pages/abroad.md, then the form of choices when the configuration switches it on, beside a panel
// with the office in short. Phone numbers are in international form in both languages (R15).
import { paths } from '@clinic/shared'
import type { ReactElement } from 'react'
import { LanguagesLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { Prose } from '../components/prose.js'
import { PageHead } from '../components/reading.js'
import { cityLine, formatPhoneIntl, hoursLine, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { isCoreLang, keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { AbroadForm } from './abroad-form.js'
import type { ReadingContext } from './reading-context.js'
import { FormNotices } from './request.js'

export function AbroadPage({ ctx }: { ctx: ReadingContext }): ReactElement | null {
  const { lang, config } = ctx
  const t = dict(lang)
  const page = ctx.content.pages.abroad
  if (page === undefined) return null
  const phone = (e164: string) => (
    <a href={telHref(e164)}>
      <bdi>{formatPhoneIntl(e164, lang)}</bdi>
    </a>
  )
  return (
    <Layout
      ctx={ctx}
      pageType="abroad"
      home={false}
      current="abroad"
      languages={keyAlternates(paths.abroad)}
      first={<PageHead ctx={ctx} crumbs={[{ label: page.heading }]} heading={page.heading} />}
    >
      {/* --abroad: the privacy link's 24 px target (DS-27) */}
      <div className="wrap article-grid article-grid--abroad">
        <div className="stack-l">
          <Prose blocks={page.blocks} p={{ config, lang, international: true }} />
          <section className="prose" aria-labelledby="reach">
            <h2 id="reach">{t.reading.abroadReach}</h2>
            <p>
              <a href={paths.office(lang)}>{places(lang).about.officeLink}</a>
            </p>
          </section>
          {config.abroad.form_on ? (
            <AbroadForm ctx={ctx} form={{ token: '', values: {}, errors: [], problem: null }} />
          ) : null}
        </div>
        <aside className="aside stack" aria-label={t.reading.abroadAside}>
          <div className="panel stack">
            <h2 className="h-list">{t.reading.abroadOffice}</h2>
            <ul className="facts">
              <li>
                <Icon name="pin" />
                <span>{cityLine(config, lang)}</span>
              </li>
              <li>
                <Icon name="clock" />
                <span>{`${hoursLine(config, lang)} ${t.reading.utcOffset}`}</span>
              </li>
              <li>
                <Icon name="phone" />
                <span>
                  {phone(config.office.phone)}
                  <LanguagesLine ctx={ctx} />
                </span>
              </li>
            </ul>
            {/* DS-21: on the Arabic and Tajik contact page the panel ends with the way to the
                office page (S33). */}
            {isCoreLang(lang) ? null : (
              <p>
                <a href={paths.office(lang)}>{places(lang).about.officeLink}</a>
              </p>
            )}
          </div>
        </aside>
      </div>
      {config.abroad.form_on ? <FormNotices ctx={ctx} /> : null}
    </Layout>
  )
}
