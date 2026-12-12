// What every page component reads: the configuration, the page language, the content the shared
// layout needs, and the build's outputs (images, served asset paths).
import { paths, type CoreLang, type Lang, type SiteConfig } from '@clinic/shared'
import type { Drawing } from './drawings.js'
import { coreDict, dict } from '../i18n/index.js'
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

/** The header's items and the menu's further ones (design/src/build.mjs, header). Readers of the
 *  English, Arabic and Tajik pages are the ones abroad (R10): their row names the abroad page,
 *  the Persian one the articles. Arabic and Tajik have no articles (R40). */
const NAV: Record<
  Lang,
  (
    i: Record<'about' | 'office' | 'abroad' | 'check', NavItem>,
    lang: Lang,
  ) => { main: NavItem[]; more: NavItem[] }
> = {
  fa: (i) => ({ main: [i.about, i.office, articlesItem('fa')], more: [i.abroad, i.check] }),
  en: (i) => ({ main: [i.about, i.office, i.abroad], more: [articlesItem('en'), i.check] }),
  ar: (i) => ({ main: [i.about, i.office, i.abroad], more: [i.check] }),
  tg: (i) => ({ main: [i.about, i.office, i.abroad], more: [i.check] }),
}

function articlesItem(lang: CoreLang): NavItem {
  return { key: 'articles', label: coreDict(lang).nav.articles, href: paths.articles(lang) }
}

export function navigation(ctx: PageContext): { main: NavItem[]; more: NavItem[] } {
  const { lang } = ctx
  const t = dict(lang).nav
  const areas = ctx.areas.map((a) => ({ key: a.id, label: a.name, href: paths.area(lang, a.id) }))
  const items = {
    about: { key: 'about', label: t.about, href: paths.about(lang) },
    office: { key: 'office', label: t.office, href: paths.office(lang) },
    abroad: { key: 'abroad', label: t.abroad, href: paths.abroad(lang) },
    check: { key: 'check', label: t.check, href: paths.check(lang) },
  }
  const { main, more } = NAV[lang](items, lang)
  return { main: [...areas, ...main], more }
}
