// Found on the web (W8; R18, R18a, criterion 8; marketing-plan section 3 "Titles, headings and
// addresses"): the head of every built public page (canonical, the hreflang pair with
// x-default, sharing tags), the structured data on home, about and office, the sitemap, robots
// and the tab icon. Every address is absolute on `site.url`. Dynamic and outcome pages are the
// renderer's, carry noindex and none of this.
import {
  ALL_LANGS,
  paths,
  type CoreLang,
  type Lang,
  type SiteConfig,
  type Weekday,
} from '@clinic/shared/core'
import { officeDays } from '../format.js'
import { pageTextAr } from '../i18n/ar.js'
import type { PageText } from '../i18n/index.js'
import { LANG_INFO, langsOf, type Alternates } from '../i18n/langs.js'
import { pageTextTg } from '../i18n/tg.js'

export interface Seo {
  canonical: string
  /** (cr-2, BA-7, MK-8) The page in each language it is built in; `x-default` is the English
   *  (cr-4-7, MK-22), or the Persian where there is no English. */
  alternates: Alternates
  description: string
  /** Absolute address of the sharing image of the page's language. */
  image: string | null
  imageAlt: string
  locale: string
  siteName: string
  /** `og:type`: `article` on article pages (seo-3), `website` elsewhere. */
  ogType: 'website' | 'article'
  /** The JSON-LD text, already safe inside a script element. */
  jsonLd: string | null
  verification: string | null
}

/** `site.url` without a trailing slash, joined to a site path. */
export function absolute(config: SiteConfig, path: string): string {
  return `${config.site.url.replace(/\/+$/, '')}${path}`
}

/** The page itself in the structured data (seo-2, seo-3): `WebPage` on home, about and office,
 *  `MedicalWebPage` with the date the page shows on topic and article pages. */
export interface PageNode {
  type: 'WebPage' | 'MedicalWebPage'
  name: string
  /** The front-matter `date` the page shows (YYYY-MM-DD); never the build time. */
  dateModified?: string | null
}

/** (cr-9-3) An area of practice as a service: its configured id and its name in the page's
 *  language (the area file's `name`). */
export interface ServiceArea {
  id: string
  name: string
}

/** The head data of a built page at `path` that exists at `alternates` (every language it is
 *  built in, itself included). `jsonLd`: the doctor and the office (home, about, office);
 *  `portrait`: the served portrait for their `image`. */
export function seoFor(
  config: SiteConfig,
  lang: Lang,
  path: string,
  alternates: Alternates,
  opts: {
    description: string
    image: string | null
    /** The language the sharing image is in: the page's own, or English where the page's
     *  language has no image of its own (cr-2-seo-p1-2). Its alt text follows the image. */
    imageLang?: Lang
    jsonLd?: boolean
    portrait?: string | null
    page?: PageNode
    ogType?: 'website' | 'article'
    /** (cr-9-3) The areas, for the doctor's and the office's `availableService`. */
    services?: readonly ServiceArea[]
    /** (cr-9-3) On an area page: the one service the page is about. */
    service?: ServiceArea
  },
): Seo {
  const graph: Record<string, unknown>[] = [
    ...(opts.jsonLd === true
      ? structuredData(config, lang, opts.portrait ?? null, opts.services ?? [])
      : []),
    ...(opts.page === undefined ? [] : [pageNode(config, lang, path, opts.page)]),
    ...(opts.service === undefined ? [] : [serviceNode(config, lang, opts.service)]),
  ]
  return {
    canonical: absolute(config, path),
    alternates: Object.fromEntries(
      langsOf({ ...alternates, [lang]: path }).map((l) => [
        l,
        absolute(config, alternates[l] ?? path),
      ]),
    ),
    description: opts.description,
    image: opts.image === null ? null : absolute(config, opts.image),
    imageAlt: shareAlt(config, opts.imageLang ?? lang),
    locale: LANG_INFO[lang].ogLocale,
    siteName: config.doctor.name[lang],
    ogType: opts.ogType ?? 'website',
    jsonLd:
      graph.length === 0 ? null : jsonLdText({ '@context': 'https://schema.org', '@graph': graph }),
    verification: config.site.search_verification,
  }
}

/** The sharing image's alt text in the image's own language. */
export function shareAlt(config: SiteConfig, lang: Lang): string {
  return `${config.doctor.name[lang]}, ${config.doctor.role[lang]}`
}

/** Titles and descriptions the content files do not give ("W8" where marketing gives none).
 *  The home descriptions are marketing's sentences (marketing-plan section 3, "Length";
 *  cr-2-seo-p1-1): no area list, and with the office line the build appends, 160 characters or
 *  less, except fa and en since cr-9-5: the doctor's own words (strabismus subspecialist, LASIK
 *  and cataract surgeon) are kept whole, and the length limit is relaxed for those two.
 *  Arabic and Tajik: in their dictionaries, under the review gate (content/messages.md, cr-2). */
export const PAGE_TEXT: Record<Lang, PageText> = {
  fa: {
    about: (name, role) => `دربارهٔ ${name} | ${role}، تهران`,
    office: (name) => `مطب ${name} | نشانی، ساعت کار و مسیر، تهران`,
    homeDescription: (name, role) =>
      `${name}، ${role}: جراحی چشم، پلک و حدقه، فوق‌تخصص استرابیسم و جراح لیزیک و کاتاراکت. نوبت خود را آنلاین بگیرید.`,
    aboutDescription: (name, years) =>
      `زندگی و کار ${name}، جراح چشم: تحصیل در اصفهان، فلوشیپ در تهران و بیش از ${years} سال در پزشکی.`,
    officeDescription: (name) => `نشانی، تلفن، روزها و ساعت‌ها، نقشه و مسیر مطب ${name}.`,
    clinicName: (name) => `مطب ${name}`,
  },
  en: {
    about: (name, role) => `About ${name} | ${role} in Tehran, Iran`,
    office: (name) => `Office of ${name} | Address, hours and directions, Tehran, Iran`,
    homeDescription: (name, role) =>
      `${name}, ${role.toLowerCase()}: eye, eyelid and eye socket surgery; strabismus subspecialist; LASIK and cataract surgeon. Book a visit here.`,
    aboutDescription: (name, years) =>
      `Life and work of ${name}, eye surgeon: training in Isfahan, a fellowship in Tehran, over ${years} years in medicine.`,
    officeDescription: (name) =>
      `Address, phone numbers, days and hours, map and directions for the office of ${name}.`,
    clinicName: (name) => `Office of ${name}`,
  },
  ar: pageTextAr,
  tg: pageTextTg,
}

/** The articles index's description: Persian and English only (no articles in ar or tg). */
export const ARTICLES_DESCRIPTION: Record<CoreLang, (name: string) => string> = {
  fa: (name) => `نوشته‌ها و پرسش‌هایی برای پیش از مراجعه به مطب ${name}.`,
  en: (name) => `Articles and questions to read before a visit to ${name}.`,
}

const DAYS: Record<Weekday, string> = {
  sat: 'Saturday',
  sun: 'Sunday',
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
}

/** One `@id` per entity for both languages: the Persian home's (seo-2). */
export function entityIds(config: SiteConfig): { doctor: string; office: string } {
  const home = absolute(config, paths.home('fa'))
  return { doctor: `${home}#doctor`, office: `${home}#office` }
}

/** The page node: its address, name and language, about the doctor; `dateModified` only from
 *  the shown date. Never `author` or `reviewedBy` (standards section 13a). */
function pageNode(
  config: SiteConfig,
  lang: Lang,
  path: string,
  page: PageNode,
): Record<string, unknown> {
  const url = absolute(config, path)
  return {
    '@type': page.type,
    '@id': url,
    url,
    name: page.name,
    inLanguage: lang,
    about: { '@id': entityIds(config).doctor },
    ...(page.dateModified == null ? {} : { dateModified: page.dateModified }),
  }
}

/** (cr-9-3) An area as a `MedicalProcedure` (schema.org: a MedicalEntity, so `relevantSpecialty`
 *  applies; `availableService` of Physician and MedicalClinic takes it). One `@id` per area for
 *  every language, on the Persian area page's address, like the doctor's and the office's;
 *  `name` and `url` in the page's language. No offer, price or rating. */
export function serviceNode(
  config: SiteConfig,
  lang: Lang,
  area: ServiceArea,
): Record<string, unknown> {
  return {
    '@type': 'MedicalProcedure',
    '@id': `${absolute(config, paths.area('fa', area.id))}#service`,
    name: area.name,
    url: absolute(config, paths.area(lang, area.id)),
    relevantSpecialty: 'https://schema.org/Ophthalmology',
  }
}

/** `Physician` and `MedicalClinic` (R18, seo-1, seo-2): the address in its parts, hours, the one
 *  office number, the configured coordinates and Google map link, the other spellings, the
 *  portrait, and `sameAs` exactly as configured. No rating, review, offer or price markup. */
export function structuredData(
  config: SiteConfig,
  lang: Lang,
  portrait: string | null = null,
  services: readonly ServiceArea[] = [],
): Record<string, unknown>[] {
  const o = config.office
  const d = config.doctor
  // (cr-9-1) the region and the postal code only when configured
  const address = {
    '@type': 'PostalAddress',
    streetAddress: o.postal.street[lang],
    addressLocality: o.postal.locality[lang],
    ...(o.postal.region === undefined ? {} : { addressRegion: o.postal.region[lang] }),
    ...(o.postal.postal_code === undefined ? {} : { postalCode: o.postal.postal_code }),
    addressCountry: o.postal.country,
  }
  const available =
    services.length === 0
      ? {}
      : { availableService: services.map((s) => serviceNode(config, lang, s)) }
  const geo = {
    '@type': 'GeoCoordinates',
    latitude: o.coordinates.lat,
    longitude: o.coordinates.lng,
  }
  const hours = [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: officeDays(config).map((day) => DAYS[day]),
      opens: config.hours.opens,
      closes: config.hours.closes,
    },
  ]
  const home = absolute(config, paths.home(lang))
  const ids = entityIds(config)
  return [
    {
      '@type': 'Physician',
      '@id': ids.doctor,
      name: d.name[lang],
      alternateName: [
        ...ALL_LANGS.filter((l) => l !== lang).map((l) => d.name[l]),
        ...d.other_spellings,
      ],
      description: d.role[lang],
      medicalSpecialty: 'https://schema.org/Ophthalmology',
      url: home,
      telephone: o.phone,
      address,
      geo,
      openingHoursSpecification: hours,
      location: { '@id': ids.office },
      // (cr-11-46, BA-131) The one hospital he works at now, and the areas by name; no `alumniOf`.
      ...(d.hospital_now === null
        ? {}
        : { hospitalAffiliation: { '@type': 'Hospital', name: d.hospital_now[lang] } }),
      ...(services.length === 0 ? {} : { knowsAbout: services.map((s) => s.name) }),
      ...available,
      ...(portrait === null ? {} : { image: absolute(config, portrait) }),
      ...(config.sameAs.length === 0 ? {} : { sameAs: config.sameAs }),
    },
    {
      '@type': 'MedicalClinic',
      '@id': ids.office,
      name: PAGE_TEXT[lang].clinicName(d.name[lang]),
      url: absolute(config, paths.office(lang)),
      telephone: o.phone,
      address,
      geo,
      openingHoursSpecification: hours,
      hasMap: o.map_links.google,
      ...available,
    },
  ]
}

/** JSON inside <script>: `<` written as an escape, so no text can close the element. */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

export interface SitemapPage {
  path: string
  lang: Lang
  /** The page in each language it is built in. */
  alternates: Alternates
  /** seo-5: only a content file's date (YYYY-MM-DD), never the build time. */
  lastmod?: string | null
}

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** (cr-4-7, MK-22) The page `x-default` names: its English version, else its Persian one. The
 *  root's canonical stays the root; only the fallback for an unlisted language moves. */
export function xDefault(alternates: Alternates): string | undefined {
  return alternates.en ?? alternates.fa
}

/** Every public built page in every language it has, each with its alternates and x-default
 *  (criterion 8; BA-7, MK-8: the Arabic and Tajik key pages and no other ar or tg address). */
export function sitemap(config: SiteConfig, pages: readonly SitemapPage[]): string {
  const urls = pages.map((p) => {
    const set = { ...p.alternates, [p.lang]: p.path }
    const link = (hreflang: string, path: string) =>
      `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${xml(absolute(config, path))}"/>`
    const links = langsOf(set).map((l) => link(l, set[l] ?? ''))
    const fallback = xDefault(set)
    const fallbackLink = fallback === undefined ? '' : link('x-default', fallback)
    const lastmod = p.lastmod == null ? '' : `<lastmod>${xml(p.lastmod)}</lastmod>`
    return `<url><loc>${xml(absolute(config, p.path))}</loc>${lastmod}${links.join('')}${fallbackLink}</url>`
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

export function robots(config: SiteConfig): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${absolute(config, paths.sitemap())}\n`
}

/** The tab icon (standing decision 7): the letter from his name, cream on leaf green, drawn as
 *  its outline; or the plain green square. `glyph` is the letter's path in font units. */
export function favicon(
  kind: 'letter' | 'square',
  glyph: { d: string; box: { x0: number; y0: number; x1: number; y1: number } } | null,
): string {
  const square = '<rect width="64" height="64" rx="12" fill="#0f2a20"/>'
  if (kind === 'square' || glyph === null)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${square}</svg>\n`
  const { box } = glyph
  const w = box.x1 - box.x0
  const h = box.y1 - box.y0
  const scale = 44 / Math.max(w, h)
  const tx = 32 - (box.x0 + w / 2) * scale
  const ty = 32 - (box.y0 + h / 2) * scale
  const f = (n: number) => String(Math.round(n * 1000) / 1000)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${square}<path fill="#faf4ea" transform="translate(${f(tx)} ${f(ty)}) scale(${f(scale)})" d="${glyph.d}"/></svg>\n`
}
