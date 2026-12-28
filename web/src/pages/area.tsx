// The area page (design-spec S21, F2) and the simple reading pages built from the same parts:
// the articles index, practical questions and the privacy notice ("Screens that reuse a template").
import { paths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Layout } from '../components/layout.js'
import { Notice } from '../components/notice.js'
import { InlineText, Prose } from '../components/prose.js'
import { LinkSection, PageHead, VisitPanel, type LinkItem } from '../components/reading.js'
import { resolveLink } from '../content/links.js'
import type { Area, PageKind } from '../content/loader.js'
import type { Block, Inline } from '../content/markdown.js'
import { prune } from '../content/prune.js'
import { formatDay } from '../format.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreAlternates, coreLang, isCoreLang, keyAlternates } from '../i18n/langs.js'
import type { ReadingContext } from './reading-context.js'

/** The plain text of a content inline run. */
const plain = (c: readonly Inline[]): string =>
  c.map((n) => (n.t === 'text' ? n.v : 'c' in n ? plain(n.c) : '')).join('')

/** (cr-2, S32, DS-20) On Arabic and Tajik area pages the content file ends with its list of topic
 *  links; it is shown as the topics list under the heading that names the language. A list
 *  whose every item is one link is taken; otherwise nothing is (the body renders as written). */
function topicLinks(
  blocks: readonly Block[],
  ctx: ReadingContext,
): { body: readonly Block[]; items: LinkItem[] } {
  const last = blocks[blocks.length - 1]
  if (last?.t !== 'ul') return { body: blocks, items: [] }
  const items: LinkItem[] = []
  for (const item of last.items) {
    const only = item.length === 1 ? item[0] : undefined
    if (only?.t !== 'link') return { body: blocks, items: [] }
    const to = resolveLink(only.href, ctx.lang, ctx.config)
    items.push({
      href: to.href,
      label: plain(only.c),
      hrefLang: to.lang === ctx.lang ? undefined : to.lang,
    })
  }
  return { body: blocks.slice(0, -1), items }
}

export function AreaPage({ ctx, area }: { ctx: ReadingContext; area: Area }): ReactElement {
  const { lang, content } = ctx
  const t = dict(lang)
  const p = { config: ctx.config, lang }
  const topics = content.topics.filter((x) => x.area === area.id)
  const inArea = (path: string) => path.startsWith(`/${area.id}/`)
  const topicRelated = new Set(topics.flatMap((x) => x.related))
  const articles = content.articles.filter(
    (a) => a.related.some(inArea) || topicRelated.has(`/articles/${a.slug}/`),
  )
  const pruned = prune(area.blocks, ctx.config, lang)
  const listed = isCoreLang(lang) ? { body: pruned, items: [] } : topicLinks(pruned, ctx)
  const [lead, ...rest] = listed.body
  return (
    <Layout
      ctx={ctx}
      pageType="area"
      home={false}
      current={area.id}
      reason={area.id}
      languages={keyAlternates((l) => paths.area(l, area.id))}
      first={
        <PageHead
          ctx={ctx}
          crumbs={[{ label: area.name }]}
          heading={area.heading}
          secondLine={area.secondLine}
          drawing={area.drawing}
        />
      }
    >
      <div className="wrap article-grid">
        <div className="stack-l">
          {lead?.t === 'p' ? (
            <p className="lead">
              <InlineText c={lead.c} p={p} />
            </p>
          ) : null}
          {rest.length > 0 || (lead !== undefined && lead.t !== 'p') ? (
            <Prose blocks={lead?.t === 'p' ? rest : listed.body} p={p} />
          ) : null}
          {/* cr-2 (D18, contract "Content files"): on Arabic and Tajik area pages the body lists
              the topics; the generated topic index and the related-articles list are not added. */}
          {isCoreLang(lang) ? (
            <>
              <LinkSection
                id="h-topics"
                heading={t.reading.areaTopics(area.name)}
                items={topics.map((x) => ({
                  href: paths.topic(lang, x.area, x.slug),
                  label: x.heading,
                  line: x.forWhom ?? '',
                }))}
              />
              <LinkSection
                id="h-more"
                heading={coreDict(lang).reading.relatedArticles}
                items={articles.map((a) => ({
                  href: paths.article(lang, a.slug),
                  label: a.heading,
                }))}
              />
            </>
          ) : (
            <LinkSection
              id="h-topics"
              heading={t.reading.areaTopics(area.name)}
              items={listed.items}
            />
          )}
          <Notice line lang={ctx.lang}>
            {t.footer.general}
          </Notice>
        </div>
        <aside className="aside stack-l" aria-label={t.reading.asideArea}>
          <VisitPanel ctx={ctx} reason={area.id} />
        </aside>
      </div>
    </Layout>
  )
}

export function ArticlesIndex({ ctx }: { ctx: ReadingContext }): ReactElement {
  const { content } = ctx
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang)
  const questions = content.pages.questions
  return (
    <Layout
      ctx={ctx}
      pageType="articles"
      home={false}
      current="articles"
      languages={coreAlternates(paths.articles)}
      first={<PageHead ctx={ctx} crumbs={[{ label: t.nav.articles }]} heading={t.nav.articles} />}
    >
      <div className="wrap article-grid">
        <div className="stack-l">
          <LinkSection
            id="h-articles"
            heading={t.reading.articlesHeading}
            items={content.articles.map((a) => ({
              href: paths.article(lang, a.slug),
              label: a.heading,
              line: a.date === null ? '' : formatDay(a.date, lang),
            }))}
          />
          {questions === undefined ? null : (
            <LinkSection
              id="h-questions"
              heading={t.reading.questionsLink}
              items={[{ href: paths.questions(lang), label: questions.heading }]}
            />
          )}
        </div>
        <aside className="aside stack-l" aria-label={t.reading.asideArea}>
          <VisitPanel ctx={ctx} />
        </aside>
      </div>
    </Layout>
  )
}

/** Practical questions and the privacy notice: a page head and the reading column. */
export function TextPage({
  ctx,
  kind,
}: {
  ctx: ReadingContext
  kind: Exclude<PageKind, 'abroad'>
}): ReactElement | null {
  const { lang } = ctx
  const t = dict(lang)
  const page = ctx.content.pages[kind]
  if (page === undefined) return null
  // Privacy is a key page (four languages, manager decision 4); questions Persian and English.
  const languages =
    kind === 'privacy' ? keyAlternates(paths.privacy) : coreAlternates(paths.questions)
  return (
    <Layout
      ctx={ctx}
      pageType={kind}
      home={false}
      {...(kind === 'questions' ? { current: 'questions' } : {})}
      languages={languages}
      first={
        <PageHead
          ctx={ctx}
          crumbs={
            kind === 'questions'
              ? [
                  {
                    label: coreDict(coreLang(lang)).nav.articles,
                    href: paths.articles(lang),
                  },
                  { label: page.heading },
                ]
              : [{ label: page.heading }]
          }
          heading={page.heading}
        />
      }
    >
      <div className="wrap article-grid">
        <Prose blocks={page.blocks} p={{ config: ctx.config, lang }} />
        {kind === 'questions' ? (
          <aside className="aside stack-l" aria-label={t.reading.asideArea}>
            <VisitPanel ctx={ctx} />
          </aside>
        ) : null}
      </div>
    </Layout>
  )
}
