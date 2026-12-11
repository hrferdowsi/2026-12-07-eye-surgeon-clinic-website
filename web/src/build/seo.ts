// Found on the web (W8; R18, R18a, criterion 8; marketing-plan section 3 "Titles, headings and
// addresses"): the head of every built public page (canonical, the hreflang pair with
// x-default, sharing tags), the structured data on home, about and office, the sitemap, robots
// and the tab icon. Every address is absolute on `site.url`. Dynamic and outcome pages are the
// renderer's, carry noindex and none of this.
import { paths, type Lang, type SiteConfig, type Weekday } from '@clinic/shared'
import { officeDays } from '../format.js'
import { otherLang } from '../i18n/index.js'

export interface Seo {
  canonical: string
  alternates: Record<Lang, string>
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

/** The head data of a built page at `path` whose counterpart is at `counterpart`. `jsonLd`:
 *  the doctor and the office (home, about, office); `portrait`: the served portrait for their
 *  `image`. */
export function seoFor(
  config: SiteConfig,
  lang: Lang,
  path: string,
  counterpart: string,
  opts: {
    description: string
    image: string | null
    jsonLd?: boolean
    portrait?: string | null
    page?: PageNode
    ogType?: 'website' | 'article'
  },
): Seo {
  const other = otherLang(lang)
  const graph: Record<string, unknown>[] = [
    ...(opts.jsonLd === true ? structuredData(config, lang, opts.portrait ?? null) : []),
    ...(opts.page === undefined ? [] : [pageNode(config, lang, path, opts.page)]),
  ]
  return {
    canonical: absolute(config, path),
    alternates: {
      [lang]: absolute(config, path),
      [other]: absolute(config, counterpart),
    } as Record<Lang, string>,
    description: opts.description,
    image: opts.image === null ? null : absolute(config, opts.image),
    imageAlt: `${config.doctor.name[lang]}, ${config.doctor.role[lang]}`,
    locale: lang === 'fa' ? 'fa_IR' : 'en_GB',
    siteName: config.doctor.name[lang],
    ogType: opts.ogType ?? 'website',
    jsonLd:
      graph.length === 0 ? null : jsonLdText({ '@context': 'https://schema.org', '@graph': graph }),
    verification: config.site.search_verification,
  }
}

/** Titles and descriptions the content files do not give ("W8" where marketing gives none). */
export const PAGE_TEXT: Record<
  Lang,
  {
    about: (name: string, role: string) => string
    office: (name: string) => string
    homeDescription: (name: string, role: string, areas: string) => string
    aboutDescription: (name: string) => string
    officeDescription: (name: string) => string
    articlesDescription: (name: string) => string
    clinicName: (name: string) => string
  }
> = {
  fa: {
    about: (name, role) => `دربارهٔ ${name} | ${role}، تهران`,
    office: (name) => `مطب ${name} | نشانی، ساعت کار و مسیر، تهران`,
    homeDescription: (name, role, areas) =>
      `${name}، ${role}: ${areas}. نوبت مطب را همین‌جا بگیرید.`,
    aboutDescription: (name) => `آموزش، سمت‌ها و بیمارستان‌های ${name}.`,
    officeDescription: (name) => `نشانی، تلفن، روزها و ساعت‌ها، نقشه و مسیر مطب ${name}.`,
    articlesDescription: (name) => `نوشته‌ها و پرسش‌هایی برای پیش از مراجعه به مطب ${name}.`,
    clinicName: (name) => `مطب ${name}`,
  },
  en: {
    about: (name, role) => `About ${name} | ${role} in Tehran, Iran`,
    office: (name) => `Office address, hours and directions | ${name}, Tehran, Iran`,
    homeDescription: (name, role, areas) =>
      `${name}, ${role.toLowerCase()}: ${areas}. Book a time at the office here.`,
    aboutDescription: (name) => `Training, posts and hospitals of ${name}.`,
    officeDescription: (name) =>
      `Address, phone numbers, days and hours, map and directions for the office of ${name}.`,
    articlesDescription: (name) => `Articles and questions to read before a visit to ${name}.`,
    clinicName: (name) => `Office of ${name}`,
  },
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

/** `Physician` and `MedicalClinic` (R18, seo-1, seo-2): the address in its parts, hours, the one
 *  office number, the configured coordinates and Google map link, the other spellings, the
 *  portrait, and `sameAs` exactly as configured. No rating, review, offer or price markup. */
export function structuredData(
  config: SiteConfig,
  lang: Lang,
  portrait: string | null = null,
): Record<string, unknown>[] {
  const o = config.office
  const d = config.doctor
  const address = {
    '@type': 'PostalAddress',
    streetAddress: o.postal.street[lang],
    addressLocality: o.postal.locality[lang],
    addressCountry: o.postal.country,
  }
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
      alternateName: [d.name[otherLang(lang)], ...d.other_spellings],
      description: d.role[lang],
      medicalSpecialty: 'https://schema.org/Ophthalmology',
      url: home,
      telephone: o.phone,
      address,
      geo,
      openingHoursSpecification: hours,
      location: { '@id': ids.office },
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
  counterpart: string
  /** seo-5: only a content file's date (YYYY-MM-DD), never the build time. */
  lastmod?: string | null
}

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Every public built page in both languages, each with its pair (criterion 8). */
export function sitemap(config: SiteConfig, pages: readonly SitemapPage[]): string {
  const byPath = new Map(pages.map((p) => [p.path, p]))
  const urls = pages.map((p) => {
    const other = byPath.get(p.counterpart)
    const pair = { [p.lang]: p.path, ...(other === undefined ? {} : { [other.lang]: other.path }) }
    const links = (['fa', 'en'] as const)
      .filter((l) => pair[l] !== undefined)
      .map(
        (l) =>
          `<xhtml:link rel="alternate" hreflang="${l}" href="${xml(absolute(config, pair[l] ?? ''))}"/>`,
      )
    const fallback =
      pair.fa === undefined
        ? ''
        : `<xhtml:link rel="alternate" hreflang="x-default" href="${xml(absolute(config, pair.fa))}"/>`
    const lastmod = p.lastmod == null ? '' : `<lastmod>${xml(p.lastmod)}</lastmod>`
    return `<url><loc>${xml(absolute(config, p.path))}</loc>${lastmod}${links.join('')}${fallback}</url>`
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
