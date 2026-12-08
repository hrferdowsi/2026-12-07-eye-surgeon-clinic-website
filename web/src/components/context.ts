// What every page component reads: the configuration, the page language, the content the shared
// layout needs, and the build's outputs (images, served asset paths).
import { paths, type Lang, type SiteConfig } from '@clinic/shared'
import type { Drawing } from './drawings.js'
import { dict } from '../i18n/index.js'
import type { ImageSet } from '../images/pipeline.js'

/** What the header, footer, home page and forms need of an area. */
export interface AreaSummary {
  id: string
  drawing: Drawing | null
  name: string
  line: string
}

export interface ArticleSummary {
  slug: string
  heading: string
}

export interface PageContext {
  config: SiteConfig
  lang: Lang
  areas: readonly AreaSummary[]
  articles: readonly ArticleSummary[]
  images: ReadonlyMap<string, ImageSet>
}

export interface NavItem {
  key: string
  label: string
  href: string
}

/** The header's seven items and the menu's two extra ones (design/src/build.mjs, header). */
export function navigation(ctx: PageContext): { main: NavItem[]; more: NavItem[] } {
  const { lang } = ctx
  const t = dict(lang).nav
  const areas = ctx.areas.map((a) => ({ key: a.id, label: a.name, href: paths.area(lang, a.id) }))
  const about = { key: 'about', label: t.about, href: paths.about(lang) }
  const office = { key: 'office', label: t.office, href: paths.office(lang) }
  const articles = { key: 'articles', label: t.articles, href: paths.articles(lang) }
  const abroad = { key: 'abroad', label: t.abroad, href: paths.abroad(lang) }
  const check = { key: 'check', label: t.check, href: paths.check(lang) }
  // English readers are the ones abroad (R10): their row names the abroad page, the Persian one the articles.
  return lang === 'en'
    ? { main: [...areas, about, office, abroad], more: [articles, check] }
    : { main: [...areas, about, office, articles], more: [abroad, check] }
}
