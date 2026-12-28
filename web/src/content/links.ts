// (cr-2-T6, architecture D18; contracts/content-and-config.md cr-2, "Content files") Where a plain
// site path in a content file leads. Persian and English pages: that language's page. Arabic and
// Tajik pages: that language's page when it is a key page (built in four languages), otherwise the
// English page, marked `hreflang="en"`; never a Persian page (MK-10). The visible words saying so
// ("(in English)") are in the content, and the loader checks they are there.
import { paths, type Lang, type SiteConfig } from '@clinic/shared/core'
import { isCoreLang } from '../i18n/langs.js'

/** Site paths (without the language prefix) of the key pages: built in all four languages. */
export function keyPaths(config: SiteConfig): Set<string> {
  return new Set([
    '/',
    '/about/',
    '/office/',
    '/abroad/',
    '/privacy/',
    '/booking/',
    '/check/',
    ...config.areas.list.map((a) => `/${a.id}/`),
  ])
}

export interface ResolvedLink {
  href: string
  /** The language of the page the link leads to; differs from the page's own only for D18. */
  lang: Lang
}

/** A content link (`/path/` or `/path/#part`, or `tel:`) on a page in `lang`. */
export function resolveLink(href: string, lang: Lang, config: SiteConfig): ResolvedLink {
  if (!href.startsWith('/')) return { href, lang }
  const path = href.split('#')[0] ?? href
  const target: Lang = isCoreLang(lang) || keyPaths(config).has(path) ? lang : 'en'
  // (cr-11, Q18) "home" is the language's own home: `/` alone is no language's address.
  const to =
    path === '/' ? `${paths.home(target)}${href.slice(1)}` : paths.site(target, href)
  return { href: to, lang: target }
}
