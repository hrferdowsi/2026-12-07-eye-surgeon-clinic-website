// Renders a checked content body (src/content/markdown.ts) as elements. Text is React text, so
// it is escaped; links get the page's language prefix; tokens show the configured value (R17).
import { paths, type Lang, type SiteConfig } from '@clinic/shared'
import type { ReactElement, ReactNode } from 'react'
import type { Block, Inline } from '../content/markdown.js'
import { prune } from '../content/prune.js'
import { tokenValue } from '../content/tokens.js'
import { formatPhone, formatPhoneIntl, telHref } from '../format.js'

export interface ProseContext {
  config: SiteConfig
  lang: Lang
  /** Phone tokens in international form: English pages and both `/abroad/` pages (R15). */
  international?: boolean
}

export function siteHref(href: string, lang: Lang): string {
  return href.startsWith('tel:') ? href : paths.site(lang, href)
}

export function InlineText({ c, p }: { c: readonly Inline[]; p: ProseContext }): ReactNode {
  return c.map((n, i) => {
    switch (n.t) {
      case 'text':
        return n.v
      case 'br':
        return <br key={i} />
      case 'em':
        return (
          <em key={i}>
            <InlineText c={n.c} p={p} />
          </em>
        )
      case 'strong':
        return (
          <strong key={i}>
            <InlineText c={n.c} p={p} />
          </strong>
        )
      case 'link':
        return (
          <a key={i} href={siteHref(n.href, p.lang)}>
            <InlineText c={n.c} p={p} />
          </a>
        )
      case 'token': {
        const value = tokenValue(n.name, p.config, p.lang)
        if (value === null) return null
        if (value.kind === 'text') return value.text
        const shown =
          p.international === true || p.lang === 'en'
            ? formatPhoneIntl(value.e164, p.lang)
            : formatPhone(value.e164, p.lang)
        return (
          <a key={i} href={telHref(value.e164)}>
            <bdi>{shown}</bdi>
          </a>
        )
      }
    }
  })
}

function BlockEl({ b, p }: { b: Block; p: ProseContext }): ReactElement {
  switch (b.t) {
    case 'h2':
      return (
        <h2 id={b.id}>
          <InlineText c={b.c} p={p} />
        </h2>
      )
    case 'h3':
      return (
        <h3>
          <InlineText c={b.c} p={p} />
        </h3>
      )
    case 'p':
      return (
        <p>
          <InlineText c={b.c} p={p} />
        </p>
      )
    case 'pull':
      return (
        <p className="pull" aria-hidden="true">
          <InlineText c={b.c} p={p} />
        </p>
      )
    case 'ul':
    case 'ol': {
      const items = b.items.map((item, i) => (
        <li key={i}>
          <InlineText c={item} p={p} />
        </li>
      ))
      return b.t === 'ul' ? <ul>{items}</ul> : <ol>{items}</ol>
    }
  }
}

/** The body in a `.prose` column, with unset values left out (M5). */
export function Prose({ blocks, p }: { blocks: readonly Block[]; p: ProseContext }): ReactElement {
  return (
    <div className="prose">
      {prune(blocks, p.config, p.lang).map((b, i) => (
        <BlockEl key={i} b={b} p={p} />
      ))}
    </div>
  )
}
