// The reading pages of one language, rendered to documents (W4): areas, topics, articles, the
// articles index, practical questions, patients from other cities (cr-11-36), the privacy notice and the page for patients abroad
// (W12). A content page that does not exist (no pages/questions.md, say) is not built.
import { paths, type Lang } from '@clinic/shared'
import { createElement, type ReactElement } from 'react'
import { plainQuestion, questionsOf } from '../content/questions.js'
import { coreDict } from '../i18n/index.js'
import { coreAlternates, isCoreLang, keyAlternates, type Alternates } from '../i18n/langs.js'
import { AbroadPage } from '../pages/abroad.js'
import { AreaPage, ArticlesIndex, TEXT_PATHS, TextPage } from '../pages/area.js'
import { serviceOn } from '../components/service.js'
import type { ReadingContext } from '../pages/reading-context.js'
import { ArticlePage, TopicPage } from '../pages/topic.js'
import { renderDocument, type ShellProps } from '../shell.js'
import type { PageNode, Seo, ServiceArea } from './seo.js'

export interface BuiltPage {
  path: string
  lang: Lang
  type: string
  /** The page in each language it is built in. */
  alternates: Alternates
  html: string
  /** seo-5: the front-matter date, on topic and article pages only. */
  lastmod?: string | null
}

type Base = Omit<ShellProps, 'children' | 'title'>

/** `formScripts`: the served forms.js and fields.js, for the abroad page when its form is on. */
/** `seo`: the head data of a page from its path, counterpart and the file's sentence (null: the
 *  page has none of its own, the articles index). */
export function readingPages(
  ctx: ReadingContext,
  base: Base,
  formScripts: Required<Pick<ShellProps, 'formsScript' | 'scripts'>>,
  seo: (
    path: string,
    alternates: Alternates,
    description: string | null,
    extra?: { page?: PageNode; ogType?: 'website' | 'article'; service?: ServiceArea },
  ) => Seo,
): BuiltPage[] {
  const { lang, content, config } = ctx
  const name = config.doctor.name[lang]
  const out: BuiltPage[] = []
  const page = (
    type: string,
    path: string,
    alternates: Alternates,
    title: string,
    description: string | null,
    body: ReactElement,
    date?: string | null,
    service?: ServiceArea,
    node?: PageNode,
  ) => {
    // seo-3: topics and articles are MedicalWebPage with the date they show; articles are og:type article
    const extra = {
      ...(date === undefined
        ? {}
        : {
            page: { type: 'MedicalWebPage' as const, name: title, dateModified: date },
            ...(type === 'article' ? { ogType: 'article' as const } : {}),
          }),
      // (cr-9-3) an area page carries the service it is about
      ...(service === undefined ? {} : { service }),
      ...(node === undefined ? {} : { page: node }),
    }
    out.push({
      path,
      lang,
      type,
      alternates,
      ...(date === undefined ? {} : { lastmod: date }),
      html: renderDocument({
        ...base,
        title: `${title} | ${name}`,
        seo: seo(path, alternates, description, extra),
        bodyClass: 'has-bar',
        ...(type === 'abroad' && serviceOn(ctx, 'abroad') ? formScripts : {}),
        children: body,
      }),
    })
  }

  for (const area of content.areas)
    page(
      'area',
      paths.area(lang, area.id),
      keyAlternates((l) => paths.area(l, area.id)),
      area.title,
      area.description,
      createElement(AreaPage, { ctx, area }),
      undefined,
      { id: area.id, name: area.name },
    )
  for (const topic of content.topics)
    page(
      'topic',
      paths.topic(lang, topic.area, topic.slug),
      coreAlternates((l) => paths.topic(l, topic.area, topic.slug)),
      topic.title,
      topic.description,
      createElement(TopicPage, { ctx, topic }),
      topic.date,
    )
  for (const article of content.articles)
    page(
      'article',
      paths.article(lang, article.slug),
      coreAlternates((l) => paths.article(l, article.slug)),
      article.title,
      article.description,
      createElement(ArticlePage, { ctx, article }),
      article.date,
    )
  // The articles index and the questions: Persian and English only (R40).
  if (isCoreLang(lang))
    page(
      'articles',
      paths.articles(lang),
      coreAlternates(paths.articles),
      coreDict(lang).nav.articles,
      null,
      createElement(ArticlesIndex, { ctx }),
    )
  for (const kind of ['questions', 'other-cities', 'privacy'] as const) {
    const doc = content.pages[kind]
    if (doc === undefined) continue
    const href = TEXT_PATHS[kind]
    page(
      kind,
      href(lang),
      kind === 'privacy' ? keyAlternates(href) : coreAlternates(href),
      doc.title,
      doc.description,
      createElement(TextPage, { ctx, kind }),
      undefined,
      undefined,
      // (cr-11-T51, MK-63) the questions the page shows, from the same list
      kind === 'questions'
        ? {
            type: ['WebPage', 'FAQPage'],
            name: doc.title,
            questions: questionsOf(doc.blocks, ctx).questions.map((q) =>
              plainQuestion(q, config, lang),
            ),
          }
        : undefined,
    )
  }
  const abroad = content.pages.abroad
  if (abroad !== undefined)
    page(
      'abroad',
      paths.abroad(lang),
      keyAlternates(paths.abroad),
      abroad.title,
      abroad.description,
      createElement(AbroadPage, { ctx }),
    )
  return out
}
