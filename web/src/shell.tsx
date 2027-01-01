// The document shell (standards section 9; D1): the one function that assembles every page.
// Doctype, html with lang and dir, the head, the inlined stylesheet, and on the two home pages
// the inlined `seen` script. React writes the text of <style> and <script> unescaped (S3).
import type { Lang } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PreloadImage } from './components/picture.js'
import { dict } from './i18n/index.js'
import { langsOf } from './i18n/langs.js'
import { xDefault, type Seo } from './build/seo.js'
import type { ImageSet } from './images/pipeline.js'
import { fontPathsIn } from './styles/fonts.js'

export interface ShellProps {
  lang: Lang
  title: string
  /** The meta description (content pages: the file's sentence and the office line). */
  description?: string
  /** The built stylesheet, inlined as is. */
  css: string
  /** Served path of the page language's main font file. It is preloaded, and so are the language's
   *  other files, whose paths the shell reads from `css` (cr-11-c18-tech-lead-1). */
  font: string
  /** The `seen` script's text: home pages only. */
  seen?: string
  /** Served path of the deferred site.js. */
  siteScript?: string
  /** Served path of the deferred forms.js (pages with a patient form). */
  formsScript?: string
  /** (cr-8) Served paths of other deferred scripts: the portal's session.js and account.js. */
  scripts?: readonly string[]
  /** Patient outcome pages (standards section 11, item 2). */
  noindex?: boolean
  /** The hero image, preloaded from the same set as its picture. */
  hero?: ImageSet
  bodyClass?: string
  /** Built public pages only (W8): canonical, the hreflang pair and x-default, sharing tags,
   *  structured data, the verification tag. Its description replaces `description`. */
  seo?: Seo
  children: ReactNode
}

function SeoTags({ seo, title, lang }: { seo: Seo; title: string; lang: Lang }): ReactElement {
  return (
    <>
      <link rel="canonical" href={seo.canonical} />
      {langsOf(seo.alternates).map((l) => (
        <link key={l} rel="alternate" hrefLang={l} href={seo.alternates[l]} />
      ))}
      {xDefault(seo.alternates) === undefined ? null : (
        <link rel="alternate" hrefLang="x-default" href={xDefault(seo.alternates)} />
      )}
      <meta property="og:type" content={seo.ogType} />
      <meta property="og:site_name" content={seo.siteName} />
      <meta property="og:locale" content={seo.locale} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={seo.description} />
      <meta property="og:url" content={seo.canonical} />
      {seo.image === null ? null : (
        <>
          <meta property="og:image" content={seo.image} />
          <meta property="og:image:width" content="1200" />
          <meta property="og:image:height" content="630" />
          <meta property="og:image:alt" content={seo.imageAlt} />
          <meta name="twitter:card" content="summary_large_image" />
        </>
      )}
      {seo.verification === null ? null : (
        <meta name="google-site-verification" content={seo.verification} />
      )}
      {seo.jsonLd === null ? null : (
        <script type="application/ld+json" data-lang={lang}>
          {seo.jsonLd}
        </script>
      )}
    </>
  )
}

function Document(p: ShellProps): ReactElement {
  return (
    <html lang={p.lang} dir={dict(p.lang).dir}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{p.title}</title>
        {p.seo !== undefined ? (
          <meta name="description" content={p.seo.description} />
        ) : p.description === undefined ? null : (
          <meta name="description" content={p.description} />
        )}
        {/* (seo-8; cr-11-T97) On every page, the built ones and those the server renders. */}
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#0F2A20" />
        {p.seen === undefined ? null : <script>{p.seen}</script>}
        {[...new Set([p.font, ...fontPathsIn(p.css, p.lang)])].map((href) => (
          <link
            key={href}
            rel="preload"
            as="font"
            type="font/woff2"
            href={href}
            crossOrigin="anonymous"
          />
        ))}
        {p.hero === undefined ? null : <PreloadImage image={p.hero} />}
        <style>{p.css}</style>
        {p.noindex === true ? <meta name="robots" content="noindex" /> : null}
        {p.siteScript === undefined ? null : <script src={p.siteScript} defer />}
        {p.formsScript === undefined ? null : <script src={p.formsScript} defer />}
        {(p.scripts ?? []).map((src) => (
          <script key={src} src={src} defer />
        ))}
        {p.seo === undefined ? null : <SeoTags seo={p.seo} title={p.title} lang={p.lang} />}
      </head>
      <body className={p.bodyClass}>{p.children}</body>
    </html>
  )
}

export function renderDocument(props: ShellProps): string {
  return `<!doctype html>${renderToStaticMarkup(<Document {...props} />)}`
}
