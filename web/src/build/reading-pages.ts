// The reading pages of one language, rendered to documents (W4): areas, topics, articles, the
// articles index, practical questions, the privacy notice and the page for patients abroad
// (W12). A content page that does not exist (no pages/questions.md, say) is not built.
import { paths, type Lang } from '@clinic/shared'
import { createElement, type ReactElement } from 'react'
import { dict, otherLang } from '../i18n/index.js'
import { AbroadPage } from '../pages/abroad.js'
import { AreaPage, ArticlesIndex, TextPage } from '../pages/area.js'
import type { ReadingContext } from '../pages/reading-context.js'
import { ArticlePage, TopicPage } from '../pages/topic.js'
import { renderDocument, type ShellProps } from '../shell.js'
import type { PageNode, Seo } from './seo.js'

export interface BuiltPage {
  path: string
  lang: Lang
  type: string
  counterpart: string
  html: string
  /** seo-5: the front-matter date, on topic and article pages only. */
  lastmod?: string | null
}

type Base = Omit<ShellProps, 'children' | 'title'>

/** `formsScript`: the served forms.js, for the abroad page when its form is on. */
/** `seo`: the head data of a page from its path, counterpart and the file's sentence (null: the
 *  page has none of its own, the articles index). */
export function readingPages(
  ctx: ReadingContext,
  base: Base,
  formsScript: string,
  seo: (
    path: string,
    counterpart: string,
    description: string | null,
    extra?: { page?: PageNode; ogType?: 'website' | 'article' },
  ) => Seo,
): BuiltPage[] {
  const { lang, content, config } = ctx
  const t = dict(lang)
  const other = otherLang(lang)
  const name = config.doctor.name[lang]
  const out: BuiltPage[] = []
  const page = (
    type: string,
    path: string,
    counterpart: string,
    title: string,
    description: string | null,
    body: ReactElement,
    date?: string | null,
  ) => {
    // seo-3: topics and articles are MedicalWebPage with the date they show; articles are og:type article
    const extra =
      date === undefined
        ? {}
        : {
            page: { type: 'MedicalWebPage' as const, name: title, dateModified: date },
            ...(type === 'article' ? { ogType: 'article' as const } : {}),
          }
    out.push({
      path,
      lang,
      type,
      counterpart,
      ...(date === undefined ? {} : { lastmod: date }),
      html: renderDocument({
        ...base,
        title: `${title} | ${name}`,
        seo: seo(path, counterpart, description, extra),
        alternate: { lang: other, href: counterpart },
        bodyClass: 'has-bar',
        ...(type === 'abroad' && config.abroad.form_on ? { formsScript } : {}),
        children: body,
      }),
    })
  }

  for (const area of content.areas)
    page(
      'area',
      paths.area(lang, area.id),
      paths.area(other, area.id),
      area.title,
      area.description,
      createElement(AreaPage, { ctx, area }),
    )
  for (const topic of content.topics)
    page(
      'topic',
      paths.topic(lang, topic.area, topic.slug),
      paths.topic(other, topic.area, topic.slug),
      topic.title,
      topic.description,
      createElement(TopicPage, { ctx, topic }),
      topic.date,
    )
  for (const article of content.articles)
    page(
      'article',
      paths.article(lang, article.slug),
      paths.article(other, article.slug),
      article.title,
      article.description,
      createElement(ArticlePage, { ctx, article }),
      article.date,
    )
  page(
    'articles',
    paths.articles(lang),
    paths.articles(other),
    t.nav.articles,
    null,
    createElement(ArticlesIndex, { ctx }),
  )
  for (const kind of ['questions', 'privacy'] as const) {
    const doc = content.pages[kind]
    if (doc === undefined) continue
    const href = kind === 'questions' ? paths.questions : paths.privacy
    page(
      kind,
      href(lang),
      href(other),
      doc.title,
      doc.description,
      createElement(TextPage, { ctx, kind }),
    )
  }
  const abroad = content.pages.abroad
  if (abroad !== undefined)
    page(
      'abroad',
      paths.abroad(lang),
      paths.abroad(other),
      abroad.title,
      abroad.description,
      createElement(AbroadPage, { ctx }),
    )
  return out
}
