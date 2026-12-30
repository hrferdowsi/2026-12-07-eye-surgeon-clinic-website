// The built page for patients abroad (design-spec S6, F7; R15, R15a): the text of
// pages/abroad.md, then the form of choices, or the office number while the form is off in the page's language, beside a panel
// with the office in short. Phone numbers are in international form in both languages (R15).
import { paths, type CoreLang } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { Block } from '../content/markdown.js'
import {
  DushanbeActions,
  DushanbeCall,
  DushanbePhone,
  DushanbePhoto,
  splitAtPhone,
} from '../components/dushanbe.js'
import { Closed } from '../components/closed.js'
import { LanguagesLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { BlockEl, InlineText, Prose, type ProseContext } from '../components/prose.js'
import { PageHead } from '../components/reading.js'
import { serviceOn } from '../components/service.js'
import { WhatsAppChip } from '../components/whatsapp.js'
import { requestPath } from '../components/whom.js'
import { cityLine, formatPhoneIntl, hoursLine, telHref } from '../format.js'
import { coreDict, dict, tellsOfDushanbe, type DushanbeLang } from '../i18n/index.js'
import { isCoreLang, keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { AbroadForm } from './abroad-form.js'
import type { ReadingContext } from './reading-context.js'
import { FormNotices } from './request.js'

function CallFromIran({ lang }: { lang: CoreLang }): ReactElement {
  const [before, link, after] = coreDict(lang).reading.callFromIran
  return (
    <p>
      {before}
      <a href={requestPath(lang)}>{link}</a>
      {after}
    </p>
  )
}

/** The phoning sentence: the section's paragraph that holds the place's number. */
const holdsPhone = (b: Block): boolean =>
  b.t === 'p' && b.c.some((n) => n.t === 'token' && n.name === 'dushanbe_phone')

/** (cr-4-T15, DS-39) The content file's `#dushanbe` section, in the panel's order: the heading,
 *  the paragraphs other than the phoning sentence, the actions (the office's form first), the
 *  phoning sentence as the call notice, the photograph. */
function DushanbeSection({
  ctx,
  lang,
  p,
  heading,
  blocks,
}: {
  ctx: ReadingContext
  lang: DushanbeLang
  p: ProseContext
  heading: Block
  blocks: readonly Block[]
}): ReactElement {
  const call = blocks.find(holdsPhone)
  const parts = call?.t === 'p' ? splitAtPhone(call.c) : null
  return (
    <section className="dush" aria-labelledby="dushanbe">
      <BlockEl b={heading} p={p} />
      {blocks
        .filter((b) => b !== call)
        .map((b, i) => (
          <BlockEl key={i} b={b} p={p} />
        ))}
      <DushanbeActions ctx={ctx} lang={lang} samePage />
      {call?.t === 'p' ? (
        <DushanbeCall config={ctx.config} lang={lang}>
          {parts === null ? (
            <InlineText c={call.c} p={p} />
          ) : (
            <>
              <InlineText c={parts.before} p={p} />
              <DushanbePhone config={ctx.config} lang={lang} paren={parts.paren} />
              <InlineText c={parts.after} p={p} />
            </>
          )}
        </DushanbeCall>
      ) : null}
      <DushanbePhoto ctx={ctx} lang={lang} />
    </section>
  )
}

/** (cr-11-T148; BA-159, MK-101, DS-190) In place of the form while it is off in this language: the
 *  heading, the message, the number as people abroad dial it, the hours in Tehran time and, where a
 *  number is configured, WhatsApp. The heading keeps the form's id, so a kept link still lands. */
function AbroadClosed({ ctx }: { ctx: ReadingContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang).abroadOff
  return (
    <section className="closed" aria-labelledby="h-form">
      <h2 id="h-form" tabIndex={-1}>
        {t.heading}
      </h2>
      <Closed ctx={ctx} service="abroad" sentence={t.text}>
        {config.links.whatsapp === null ? null : (
          <p>
            <WhatsAppChip config={config} lang={lang} />
          </p>
        )}
      </Closed>
    </section>
  )
}

export function AbroadPage({ ctx }: { ctx: ReadingContext }): ReactElement | null {
  const { lang, config } = ctx
  const t = dict(lang)
  const page = ctx.content.pages.abroad
  if (page === undefined) return null
  const form = serviceOn(ctx, 'abroad')
  const prose: ProseContext = { config, lang, international: true }
  const phone = (e164: string) => (
    <a href={telHref(e164)}>
      <bdi dir="ltr">{formatPhoneIntl(e164, lang)}</bdi>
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
          <Prose
            blocks={page.blocks}
            p={prose}
            section={
              // (cr-11-T85, BA-121) Not on the Persian page, whose content file may not hold it.
              tellsOfDushanbe(lang)
                ? {
                    id: 'dushanbe',
                    render: (heading, blocks) => (
                      <DushanbeSection
                        ctx={ctx}
                        lang={lang}
                        p={prose}
                        heading={heading}
                        blocks={blocks}
                      />
                    ),
                  }
                : undefined
            }
          />
          <section className="prose" aria-labelledby="reach">
            <h2 id="reach">{t.reading.abroadReach}</h2>
            <p>
              <a href={paths.office(lang)}>{places(lang).about.officeLink}</a>
            </p>
            {/* (cr-11-T19, R23, DS-105) Persian and English only */}
            {isCoreLang(lang) && serviceOn(ctx, 'call') ? <CallFromIran lang={lang} /> : null}
          </section>
          {form ? (
            <AbroadForm ctx={ctx} form={{ token: '', values: {}, errors: [], problem: null }} />
          ) : (
            <AbroadClosed ctx={ctx} />
          )}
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
      {form ? <FormNotices ctx={ctx} /> : null}
    </Layout>
  )
}
