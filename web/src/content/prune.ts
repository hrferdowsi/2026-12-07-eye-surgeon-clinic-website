// M5 for content: a paragraph or list item holding a token whose value is unset is left out
// whole, and so is a `##` heading left with nothing under it (contracts/content-and-config.md
// section 1, Body). No heading, no gap.
import type { Lang, SiteConfig } from '@clinic/shared/core'
import type { Block, Inline } from './markdown.js'
import { tokenValue } from './tokens.js'

function hasUnset(c: readonly Inline[], config: SiteConfig, lang: Lang): boolean {
  return c.some((n) => {
    if (n.t === 'token') return tokenValue(n.name, config, lang) === null
    if (n.t === 'em' || n.t === 'strong' || n.t === 'link') return hasUnset(n.c, config, lang)
    return false
  })
}

export function prune(blocks: readonly Block[], config: SiteConfig, lang: Lang): Block[] {
  const kept: Block[] = []
  for (const b of blocks) {
    if (b.t === 'ul' || b.t === 'ol') {
      const items = b.items.filter((item) => !hasUnset(item, config, lang))
      if (items.length > 0) kept.push({ ...b, items })
    } else if (b.t === 'h2' || !hasUnset(b.c, config, lang)) kept.push(b)
  }
  // A `##` with no block before the next `##` (or the end) has lost its only content.
  return kept.filter((b, i) => {
    if (b.t !== 'h2') return true
    const next = kept[i + 1]
    return next !== undefined && next.t !== 'h2'
  })
}
