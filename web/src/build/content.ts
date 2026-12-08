// What the shared layout and the home page read from the content: the areas and the articles.
// The loader in src/content/ reads and checks everything; these are its views for one language.
import type { Lang, SiteConfig } from '@clinic/shared'
import { loadContent, type Area, type Article } from '../content/loader.js'

export type AreaInfo = Area
export type ArticleInfo = Article

/** The configured areas, in the configuration's order, named from their content files. */
export function readAreas(contentDir: string, config: SiteConfig, lang: Lang): AreaInfo[] {
  return loadContent(contentDir, config)[lang].areas
}

/** Articles, newest first. */
export function readArticles(contentDir: string, config: SiteConfig, lang: Lang): ArticleInfo[] {
  return loadContent(contentDir, config)[lang].articles
}
