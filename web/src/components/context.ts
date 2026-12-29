// What every page component reads: the configuration, the page language, the content the shared
// layout needs, and the build's outputs (images, served asset paths).
import {
  paths,
  portalPaths,
  type Lang,
  type SiteConfig,
  type SwitchesVM,
} from '@clinic/shared/core'
import type { Drawing } from './drawings.js'
import { coreDict, dict } from '../i18n/index.js'
import { coreLang, isCoreLang } from '../i18n/langs.js'
import type { IconName } from './icons.js'
import type { ImageSet } from '../images/pipeline.js'

/** (cr-4-2, contract "The menu's data") A topic as the menu lists it under its area. */
export interface MenuTopic {
  slug: string
  /** The topic's everyday name, its `heading`. */
  name: string
}

/** What the header, footer, home page and forms need of an area. */
export interface AreaSummary {
  id: string
  drawing: Drawing | null
  name: string
  line: string
  /** The area's topics in the area page's order; empty in Arabic and Tajik and with
   *  `menu.show_topics` false. */
  topics: readonly MenuTopic[]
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
  /** (cr-11-T122, Q20) What is on for this page's language and place. A component reads this and
   *  never asks who set it. Absent: everything is on. */
  switches?: SwitchesVM
}

export interface NavItem {
  key: string
  label: string
  href: string
  /** (cr-8-T8) The language of the page the link leads to, when it is not the page's own. */
  hrefLang?: Lang
}

/** (cr-4-2, DS-34) An area group of the menu: its head, then its topics. */
export interface MenuArea extends NavItem {
  drawing: Drawing | null
  topics: NavItem[]
}

/** (cr-4-3, DS-34) A page of the site in the menu, with its icon. */
export interface ClinicItem extends NavItem {
  icon: IconName
}

type ClinicKey =
  'about' | 'office' | 'booking' | 'check' | 'abroad' | 'articles' | 'questions' | 'signin'

/** (cr-11-T86, DS-132, MK-73) The site's own pages in the menu's order: Persian and English list
 *  the articles and the practical questions; Arabic and Tajik have neither (R40), and there
 *  "patients from abroad" is the contact page of that language (BA-23, BA-30). */
const CLINIC: Record<Lang, readonly ClinicKey[]> = {
  fa: ['about', 'office', 'booking', 'check', 'abroad', 'articles', 'questions', 'signin'],
  en: ['about', 'office', 'booking', 'check', 'abroad', 'articles', 'questions', 'signin'],
  ar: ['about', 'office', 'booking', 'check', 'abroad', 'signin'],
  tg: ['about', 'office', 'booking', 'check', 'abroad', 'signin'],
}

const ICONS: Record<ClinicKey, IconName> = {
  about: 'user',
  office: 'pin',
  abroad: 'plane',
  articles: 'doc',
  questions: 'help',
  booking: 'calendar',
  check: 'calcheck',
  signin: 'signin',
}

/** (cr-8-T8, R50, BA-38, BA-39, DS-56) The portal is Persian and English (P1): Arabic and Tajik
 *  pages lead to the English sign-in and their words say it is in English. */
const signInItem = (lang: Lang): NavItem => ({
  key: 'signin',
  label: dict(lang).nav.signIn,
  ...(isCoreLang(lang)
    ? { href: portalPaths.signIn(lang) }
    : { href: portalPaths.signIn('en'), hrefLang: 'en' }),
})

function clinicItem(key: ClinicKey, lang: Lang): NavItem {
  const t = dict(lang)
  if (key === 'articles' || key === 'questions') {
    const core = coreLang(lang)
    return key === 'articles'
      ? { key, label: coreDict(core).nav.articlesMenu, href: paths.articles(core) }
      : { key, label: coreDict(core).reading.questionsLink, href: paths.questions(core) }
  }
  switch (key) {
    case 'about':
      return { key, label: t.nav.about, href: paths.about(lang) }
    case 'office':
      return { key, label: t.nav.office, href: paths.office(lang) }
    case 'abroad':
      return { key, label: t.nav.abroad, href: paths.abroad(lang) }
    case 'booking':
      return { key, label: t.book, href: paths.booking(lang) }
    case 'check':
      return { key, label: t.nav.check, href: paths.check(lang) }
    case 'signin':
      return signInItem(lang)
  }
}

/** (cr-4-2, DS-34; cr-11-T86, DS-132) The header's menu: the site's own pages with their icons, then
 *  the area groups (six since cr-6-4) with their topics. Everything is in the served HTML (BA-24). */
export function menu(ctx: PageContext): { areas: MenuArea[]; clinic: ClinicItem[] } {
  const { lang } = ctx
  return {
    areas: ctx.areas.map((a) => ({
      key: a.id,
      label: a.name,
      href: paths.area(lang, a.id),
      drawing: a.drawing,
      topics: a.topics.map((x) => ({
        key: `${a.id}/${x.slug}`,
        label: x.name,
        href: paths.topic(lang, a.id, x.slug),
      })),
    })),
    clinic: CLINIC[lang].map((key) => ({ ...clinicItem(key, lang), icon: ICONS[key] })),
  }
}

/** The footer's two lists: the areas, and the site's other pages. (cr-4-8, DS-37) The page for
 *  patients abroad is named once, in the line for visitors outside Iran, so it is not in "Site". */
export function footerLinks(ctx: PageContext): { areas: NavItem[]; site: NavItem[] } {
  const { lang } = ctx
  const t = dict(lang).nav
  const areas = ctx.areas.map((a) => ({ key: a.id, label: a.name, href: paths.area(lang, a.id) }))
  const site: NavItem[] = [
    { key: 'about', label: t.about, href: paths.about(lang) },
    { key: 'office', label: t.office, href: paths.office(lang) },
    ...(isCoreLang(lang)
      ? [{ key: 'articles', label: coreDict(lang).nav.articles, href: paths.articles(lang) }]
      : []),
    { key: 'check', label: t.check, href: paths.check(lang) },
    signInItem(lang),
    { key: 'privacy', label: t.privacy, href: paths.privacy(lang) },
  ]
  return { areas, site }
}
