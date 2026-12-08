// The area page (design-spec S21, F2) and the simple reading pages built from the same parts:
// the articles index, practical questions and the privacy notice ("Screens that reuse a template").
import { paths } from '@clinic/shared'
import type { ReactElement } from 'react'
import { Layout } from '../components/layout.js'
import { InlineText, Prose } from '../components/prose.js'
import { LinkSection, Notice, PageHead, VisitPanel } from '../components/reading.js'
import type { Area, PageKind } from '../content/loader.js'
import { prune } from '../content/prune.js'
import { formatDay } from '../format.js'
import { dict, otherLang } from '../i18n/index.js'
import type { ReadingContext } from './reading-context.js'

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
  const [lead, ...rest] = prune(area.blocks, ctx.config, lang)
  return (
    <Layout
      ctx={ctx}
      pageType="area"
      home={false}
      current={area.id}
      alternate={paths.area(otherLang(lang), area.id)}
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
            <Prose blocks={lead?.t === 'p' ? rest : area.blocks} p={p} />
          ) : null}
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
            heading={t.reading.relatedArticles}
            items={articles.map((a) => ({ href: paths.article(lang, a.slug), label: a.heading }))}
          />
          <Notice>{t.footer.general}</Notice>
        </div>
        <aside className="aside stack-l" aria-label={t.reading.asideArea}>
          <VisitPanel ctx={ctx} reason={area.id} />
        </aside>
      </div>
    </Layout>
  )
}

export function ArticlesIndex({ ctx }: { ctx: ReadingContext }): ReactElement {
  const { lang, content } = ctx
  const t = dict(lang)
  const questions = content.pages.questions
  return (
    <Layout
      ctx={ctx}
      pageType="articles"
      home={false}
      current="articles"
      alternate={paths.articles(otherLang(lang))}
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
  const href = kind === 'questions' ? paths.questions : paths.privacy
  return (
    <Layout
      ctx={ctx}
      pageType={kind}
      home={false}
      {...(kind === 'questions' ? { current: 'articles' } : {})}
      alternate={href(otherLang(lang))}
      first={
        <PageHead
          ctx={ctx}
          crumbs={
            kind === 'questions'
              ? [{ label: t.nav.articles, href: paths.articles(lang) }, { label: page.heading }]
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
