// What the shared layout and the home page read from the content: the areas and the articles.
// The loader in src/content/ reads and checks everything; these are its views for one language.
import type { Lang, SiteConfig } from '@clinic/shared'
import type { AreaSummary } from '../components/context.js'
import { isCoreLang } from '../i18n/langs.js'
import { loadContent, type Article, type Content } from '../content/loader.js'

export type AreaInfo = AreaSummary
export type ArticleInfo = Article

/** (cr-4-2, D26, contract "The menu's data") The configured areas, in the configuration's order,
 *  each with the topics the menu lists under it: every topic of the area in the area page's order
 *  by its everyday name, in Persian and English; none in Arabic and Tajik (BA-23), and none in any
 *  language with `menu.show_topics` false (BA-25). The static build writes these to
 *  web-render.json, so the pages the server renders show the same menu. */
export function areaSummaries(content: Content, config: SiteConfig): AreaSummary[] {
  const topicsOn = config.menu.show_topics && isCoreLang(content.lang)
  return content.areas.map(({ id, drawing, name, line }) => ({
    id,
    drawing,
    name,
    line,
    topics: topicsOn
      ? content.topics.filter((x) => x.area === id).map((x) => ({ slug: x.slug, name: x.heading }))
      : [],
  }))
}

/** The configured areas with their menu topics (above), for one language. */
export function readAreas(contentDir: string, config: SiteConfig, lang: Lang): AreaInfo[] {
  return areaSummaries(loadContent(contentDir, config)[lang], config)
}

/** Articles, newest first. */
export function readArticles(contentDir: string, config: SiteConfig, lang: Lang): ArticleInfo[] {
  return loadContent(contentDir, config)[lang].articles
}
