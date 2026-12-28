// Renders a checked content body (src/content/markdown.ts) as elements. Text is React text, so
// it is escaped; links get the page's language prefix; tokens show the configured value (R17).
import type { Lang, SiteConfig } from '@clinic/shared/core'
import { Fragment, type ReactElement, type ReactNode } from 'react'
import type { Block, Inline } from '../content/markdown.js'
import { resolveLink } from '../content/links.js'
import { prune } from '../content/prune.js'
import { tokenValue } from '../content/tokens.js'
import { formatPhone, formatPhoneIntl, telHref } from '../format.js'

export interface ProseContext {
  config: SiteConfig
  lang: Lang
  /** Phone tokens in international form: English pages and both `/abroad/` pages (R15). */
  international?: boolean
}

/** A content link as an anchor (D18): on an Arabic or Tajik page a path with no page in that
 *  language leads to the English page and carries `hreflang="en"`. */
function ContentLink({
  href,
  p,
  children,
}: {
  href: string
  p: ProseContext
  children: ReactNode
}) {
  const to = resolveLink(href, p.lang, p.config)
  return (
    <a href={to.href} hrefLang={to.lang === p.lang ? undefined : to.lang}>
      {children}
    </a>
  )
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
          <ContentLink key={i} href={n.href} p={p}>
            <InlineText c={n.c} p={p} />
          </ContentLink>
        )
      case 'token': {
        const value = tokenValue(n.name, p.config, p.lang)
        if (value === null) return null
        if (value.kind === 'text') return value.text
        // formatPhone already gives the international form on English, Arabic and Tajik pages.
        const shown =
          p.international === true || value.international === true
            ? formatPhoneIntl(value.e164, p.lang)
            : formatPhone(value.e164, p.lang)
        return (
          <a key={i} href={telHref(value.e164)}>
            <bdi dir="ltr">{shown}</bdi>
          </a>
        )
      }
    }
  })
}

export function BlockEl({ b, p }: { b: Block; p: ProseContext }): ReactElement {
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

/** (cr-4-T15) A `##` section the page draws itself: its heading's id, and how to draw its
 *  heading and blocks (already pruned). */
export interface OwnSection {
  id: string
  render: (heading: Block & { t: 'h2' }, blocks: readonly Block[]) => ReactElement
}

/** The body in a `.prose` column, with unset values left out (M5). */
export function Prose({
  blocks,
  p,
  section,
}: {
  blocks: readonly Block[]
  p: ProseContext
  section?: OwnSection | undefined
}): ReactElement {
  const kept = prune(blocks, p.config, p.lang)
  const out: ReactElement[] = []
  for (let i = 0; i < kept.length; i++) {
    const b = kept[i]
    if (b === undefined) continue
    if (section !== undefined && b.t === 'h2' && b.id === section.id) {
      let end = i + 1
      while (end < kept.length && kept[end]?.t !== 'h2') end++
      out.push(<Fragment key={i}>{section.render(b, kept.slice(i + 1, end))}</Fragment>)
      i = end - 1
    } else out.push(<BlockEl key={i} b={b} p={p} />)
  }
  return <div className="prose">{out}</div>
}
