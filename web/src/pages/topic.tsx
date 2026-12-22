// Topic and article pages (design-spec S3, S4, F2; the article is S3 without the fixed parts):
// page head, age line, general-information notice with the date, contents chips, the text,
// related pages, and the visit panel beside the text from 70rem.
import { paths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { Layout } from '../components/layout.js'
import { Prose } from '../components/prose.js'
import {
  AgeLine,
  InfoNotices,
  LinkSection,
  PageHead,
  Toc,
  VisitPanel,
} from '../components/reading.js'
import { FIXED_PARTS, type Article, type FixedPart, type Topic } from '../content/loader.js'
import { plainText } from '../content/markdown.js'
import { prune } from '../content/prune.js'
import { coreDict } from '../i18n/index.js'
import { coreAlternates, coreLang } from '../i18n/langs.js'
import { relatedLinks, type ReadingContext } from './reading-context.js'

function contents(ctx: ReadingContext, doc: Topic | Article): { id: string; label: string }[] {
  const parts = coreDict(coreLang(ctx.lang)).reading.parts
  const isPart = (id: string): id is FixedPart => (FIXED_PARTS as readonly string[]).includes(id)
  return prune(doc.blocks, ctx.config, ctx.lang).flatMap((b) =>
    b.t === 'h2' ? [{ id: b.id, label: isPart(b.id) ? parts[b.id] : plainText(b.c).trim() }] : [],
  )
}

function Reading({
  ctx,
  doc,
  aside,
}: {
  ctx: ReadingContext
  doc: Topic | Article
  aside: ReactElement
}): ReactElement {
  const t = coreDict(coreLang(ctx.lang)).reading
  return (
    <div className="wrap article-grid">
      <article className="stack-l">
        <div className="stack">
          {doc.children ? <AgeLine ctx={ctx} /> : null}
          <InfoNotices
            ctx={ctx}
            intro={doc.intro}
            date={doc.date}
            author={doc.author}
            reviewer={doc.reviewer}
          />
          <Toc ctx={ctx} items={contents(ctx, doc)} />
        </div>
        <Prose blocks={doc.blocks} p={{ config: ctx.config, lang: ctx.lang }} />
        <LinkSection
          id="h-related"
          heading={t.relatedPages}
          items={relatedLinks(ctx, doc.related)}
        />
      </article>
      {aside}
    </div>
  )
}

export function TopicPage({ ctx, topic }: { ctx: ReadingContext; topic: Topic }): ReactElement {
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang).reading
  const area = ctx.content.areas.find((a) => a.id === topic.area)
  const siblings = ctx.content.topics.filter((x) => x.area === topic.area)
  return (
    <Layout
      ctx={ctx}
      pageType="topic"
      home={false}
      current={topic.area}
      topic={topic.slug}
      reason={topic.area}
      languages={coreAlternates((l) => paths.topic(l, topic.area, topic.slug))}
      progress
      first={
        <PageHead
          ctx={ctx}
          crumbs={[
            { label: area?.name ?? '', href: paths.area(lang, topic.area) },
            { label: topic.heading },
          ]}
          heading={topic.heading}
          secondLine={topic.secondLine}
          drawing={area?.drawing ?? null}
        />
      }
    >
      <Reading
        ctx={ctx}
        doc={topic}
        aside={
          <aside className="aside stack-l" aria-label={t.asideTopic}>
            <VisitPanel ctx={ctx} reason={topic.area} />
            <LinkSection
              id="h-area"
              heading={area?.name ?? ''}
              small
              items={siblings.map((s) => ({
                href: paths.topic(lang, s.area, s.slug),
                label: s.heading,
                current: s.slug === topic.slug,
              }))}
            />
          </aside>
        }
      />
    </Layout>
  )
}

export function ArticlePage({
  ctx,
  article,
}: {
  ctx: ReadingContext
  article: Article
}): ReactElement {
  const lang = coreLang(ctx.lang)
  const t = coreDict(lang)
  return (
    <Layout
      ctx={ctx}
      pageType="article"
      home={false}
      current="articles"
      languages={coreAlternates((l) => paths.article(l, article.slug))}
      progress
      first={
        <PageHead
          ctx={ctx}
          crumbs={[
            { label: t.nav.articles, href: paths.articles(lang) },
            { label: article.heading },
          ]}
          heading={article.heading}
        />
      }
    >
      <Reading
        ctx={ctx}
        doc={article}
        aside={
          <aside className="aside stack-l" aria-label={t.reading.asideArea}>
            <VisitPanel ctx={ctx} />
          </aside>
        }
      />
    </Layout>
  )
}
