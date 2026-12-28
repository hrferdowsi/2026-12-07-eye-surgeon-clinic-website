// What the reading pages read beside the page context: the language's loaded content, and the
// name of every page a related link can point to.
import { paths } from '@clinic/shared/core'
import type { PageContext } from '../components/context.js'
import type { LinkItem } from '../components/reading.js'
import type { Content } from '../content/loader.js'
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'

export interface ReadingContext extends PageContext {
  content: Content
}

/** Site path (without the language prefix) to the page's name, for related links. */
export function pageNames(ctx: ReadingContext): Map<string, string> {
  const { content, lang } = ctx
  const t = dict(lang)
  const names = new Map<string, string>([
    ['/', ctx.config.doctor.name[lang]],
    ['/about/', t.nav.about],
    ['/office/', t.nav.office],
    ['/booking/', t.book],
    ['/check/', t.nav.check],
  ])
  if (isCoreLang(lang)) names.set('/articles/', coreDict(lang).nav.articles)
  for (const a of content.areas) names.set(`/${a.id}/`, a.heading)
  for (const p of Object.values(content.pages)) names.set(`/${p.kind}/`, p.heading)
  for (const tp of content.topics) names.set(`/${tp.area}/${tp.slug}/`, tp.heading)
  for (const a of content.articles) names.set(`/articles/${a.slug}/`, a.heading)
  return names
}

/** The related pages of a content file as links, in the file's order. */
export function relatedLinks(ctx: ReadingContext, related: readonly string[]): LinkItem[] {
  const names = pageNames(ctx)
  return related.flatMap((path) => {
    const label = names.get(path)
    return label === undefined
      ? []
      : [{ href: path === '/' ? paths.home(ctx.lang) : paths.site(ctx.lang, path), label }]
  })
}
