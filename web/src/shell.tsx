// The document shell (standards section 9; D1): the one function that assembles every page.
// Doctype, html with lang and dir, the head, the inlined stylesheet, and on the two home pages
// the inlined `seen` script. React writes the text of <style> and <script> unescaped (S3).
import type { Lang } from '@clinic/shared'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PreloadImage } from './components/picture.js'
import { dict } from './i18n/index.js'
import type { ImageSet } from './images/pipeline.js'

export interface ShellProps {
  lang: Lang
  title: string
  /** The meta description (content pages: the file's sentence and the office line). */
  description?: string
  /** The built stylesheet, inlined as is. */
  css: string
  /** Served path of the page language's font file, preloaded. */
  font: string
  /** The `seen` script's text: home pages only. */
  seen?: string
  /** Served path of the deferred site.js. */
  siteScript?: string
  /** Served path of the deferred forms.js (pages with a patient form). */
  formsScript?: string
  /** Patient outcome pages (standards section 11, item 2). */
  noindex?: boolean
  /** The hero image, preloaded from the same set as its picture. */
  hero?: ImageSet
  /** The page's counterpart in the other language. */
  alternate?: { lang: Lang; href: string }
  bodyClass?: string
  children: ReactNode
}

function Document(p: ShellProps): ReactElement {
  return (
    <html lang={p.lang} dir={dict(p.lang).dir}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{p.title}</title>
        {p.description === undefined ? null : <meta name="description" content={p.description} />}
        <meta name="theme-color" content="#0F2A20" />
        {p.seen === undefined ? null : <script>{p.seen}</script>}
        <link rel="preload" as="font" type="font/woff2" href={p.font} crossOrigin="anonymous" />
        {p.hero === undefined ? null : <PreloadImage image={p.hero} />}
        <style>{p.css}</style>
        {p.noindex === true ? <meta name="robots" content="noindex" /> : null}
        {p.siteScript === undefined ? null : <script src={p.siteScript} defer />}
        {p.formsScript === undefined ? null : <script src={p.formsScript} defer />}
        {p.alternate === undefined ? null : (
          <link rel="alternate" hrefLang={p.alternate.lang} href={p.alternate.href} />
        )}
      </head>
      <body className={p.bodyClass}>{p.children}</body>
    </html>
  )
}

export function renderDocument(props: ShellProps): string {
  return `<!doctype html>${renderToStaticMarkup(<Document {...props} />)}`
}
