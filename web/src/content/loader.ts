// The content loader and validator (contracts/content-and-config.md section 1; architecture
// section 3.2). Reads every file under content/<lang>/, checks it, and fails the build with one
// error that lists every problem, each naming its file and field. Nothing is guessed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ALL_LANGS, CORE_LANGS, type Lang, type SiteConfig } from '@clinic/shared/core'
import { IN_ENGLISH_AR } from '../i18n/ar.js'
import { isCoreLang } from '../i18n/langs.js'
import { IN_ENGLISH_TG } from '../i18n/tg.js'
import { splitFile, type FrontMatter, type Kind } from './front-matter.js'
import { resolveLink } from './links.js'
import { linksOf, parseBody, plainText, type Block, type Inline } from './markdown.js'

export const LANGS: readonly Lang[] = ALL_LANGS

/** (cr-2) The visible words an Arabic or Tajik link to an English page ends with (D18, MK-10). */
const IN_ENGLISH: Record<Lang, string | null> = {
  fa: null,
  en: null,
  ar: IN_ENGLISH_AR,
  tg: IN_ENGLISH_TG,
}

/** (cr-2) The files an Arabic or Tajik directory holds, exactly: the key pages' content. */
function keyFiles(config: SiteConfig): string[] {
  return [
    ...config.areas.list.map((a) => `areas/${a.id}.md`),
    'pages/abroad.md',
    'pages/privacy.md',
  ].sort()
}
/** The seven fixed parts of a topic, in R12's order (the writer may order them freely). */
export const FIXED_PARTS = [
  'what',
  'who',
  'signs',
  'treatment',
  'anaesthesia',
  'recovery',
  'risks',
] as const
export type FixedPart = (typeof FIXED_PARTS)[number]
/** (cr-11-36) `other-cities`: patients from other cities in Iran, Persian and English only. */
export const PAGE_KINDS = ['questions', 'privacy', 'abroad', 'other-cities'] as const
export type PageKind = (typeof PAGE_KINDS)[number]

interface Doc extends FrontMatter {
  file: string
  slug: string
  blocks: Block[]
}
export interface Area extends Doc {
  id: string
  drawing: SiteConfig['areas']['list'][number]['drawing']
  name: string
  line: string
}
export interface Topic extends Doc {
  area: string
  /** The general-information sentence: the body's first paragraph, shown as the notice. */
  intro: Inline[]
}
export interface Article extends Doc {
  intro: Inline[]
}
export interface Content {
  lang: Lang
  areas: Area[]
  topics: Topic[]
  articles: Article[]
  pages: Partial<Record<PageKind, Doc & { kind: PageKind }>>
}

export class ContentError extends Error {}

/** (cr-11-T29) Two pages a content link names by these words; no topic may take them. */
const RESERVED_TOPICS: readonly string[] = ['request', 'other-cities']

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
// U+064A (Arabic yeh) and U+0643 (Arabic kaf): Persian text uses U+06CC and U+06A9 (R2).
const ARABIC_LETTERS = /[\u064A\u0643]/
// (cr-2, BA-11) The other way round: Arabic text uses U+064A and U+0643, never Persian U+06CC, U+06A9.
const PERSIAN_LETTERS = /[\u06CC\u06A9]/
/** The yeh and kaf rule of each language's files (R2, BA-11); none for Latin and Cyrillic. */
const LETTER_RULE: Record<Lang, { wrong: RegExp; message: string } | null> = {
  fa: {
    wrong: ARABIC_LETTERS,
    message: 'Arabic yeh or kaf (U+064A, U+0643); write U+06CC and U+06A9 (R2)',
  },
  en: null,
  ar: {
    wrong: PERSIAN_LETTERS,
    message: 'Persian yeh or keheh (U+06CC, U+06A9); Arabic text writes U+064A and U+0643 (BA-11)',
  },
  tg: null,
}

/** Content paths, relative to the language directory, of every .md file under it. */
function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name)
      if (statSync(full).isDirectory()) walk(full)
      else out.push(relative(dir, full).split('\\').join('/'))
    }
  }
  walk(dir)
  return out
}

function kindOf(rel: string): { kind: Kind; slug: string; area?: string } | null {
  const parts = rel.replace(/\.md$/, '').split('/')
  if (!rel.endsWith('.md')) return null
  const [a, b, c] = parts
  if (parts.length === 2 && a === 'areas' && b !== undefined) return { kind: 'area', slug: b }
  if (parts.length === 2 && a === 'articles' && b !== undefined) return { kind: 'article', slug: b }
  if (parts.length === 2 && a === 'pages' && b !== undefined) return { kind: 'page', slug: b }
  if (parts.length === 3 && a === 'topics' && b !== undefined && c !== undefined)
    return { kind: 'topic', slug: c, area: b }
  return null
}

const byOrder = (x: Doc, y: Doc) =>
  (x.order ?? Number.MAX_SAFE_INTEGER) - (y.order ?? Number.MAX_SAFE_INTEGER) ||
  x.slug.localeCompare(y.slug)

/** Loads and checks both languages. Throws ContentError listing every problem. */
export function loadContent(contentDir: string, config: SiteConfig): Record<Lang, Content> {
  const problems: string[] = []
  const areaIds = config.areas.list.map((a) => a.id)
  const files = Object.fromEntries(LANGS.map((l) => [l, listFiles(join(contentDir, l))])) as Record<
    Lang,
    string[]
  >

  // Criterion 1: every file exists at the same path in Persian and English.
  const [fa, en] = CORE_LANGS
  for (const [a, b] of [
    [fa, en],
    [en, fa],
  ] as const)
    for (const rel of files[a])
      if (!files[b].includes(rel))
        problems.push(`${b}/${rel}: missing; its counterpart ${a}/${rel} exists`)
  for (const id of areaIds)
    for (const lang of CORE_LANGS)
      if (!files[lang].includes(`areas/${id}.md`))
        problems.push(`${lang}/areas/${id}.md: missing; area "${id}" is in the configuration`)
  // cr-2: ar/ and tg/ hold exactly the key pages' files, each with its Persian counterpart; a
  // topic, article or questions file there fails the build (contract, "Content files (cr-2)").
  const key = keyFiles(config)
  for (const lang of LANGS.filter((l) => !isCoreLang(l))) {
    for (const rel of files[lang]) {
      if (!key.includes(rel))
        problems.push(`${lang}/${rel}: not a key page; ${lang}/ holds only ${key.join(', ')}`)
      else if (!files.fa.includes(rel))
        problems.push(`${lang}/${rel}: its Persian counterpart fa/${rel} is missing`)
    }
    for (const rel of key)
      if (!files[lang].includes(rel)) problems.push(`${lang}/${rel}: missing (key page)`)
  }

  const result = {} as Record<Lang, Content>
  for (const lang of LANGS) {
    const content: Content = { lang, areas: [], topics: [], articles: [], pages: {} }
    for (const rel of files[lang]) {
      const name = `${lang}/${rel}`
      const where = kindOf(rel)
      if (where === null) {
        problems.push(`${name}: not a content path (contract section 1, table of paths)`)
        continue
      }
      if (!SLUG.test(where.slug))
        problems.push(`${name}: file name: lowercase Latin letters, digits and hyphens only`)
      const source = readFileSync(join(contentDir, lang, rel), 'utf8')
      const rule = LETTER_RULE[lang]
      if (rule !== null)
        source.split('\n').forEach((l, n) => {
          if (rule.wrong.test(l)) problems.push(`${name}: line ${String(n + 1)}: ${rule.message}`)
        })
      // (cr-11-T85, cr-11-49, BA-121) No Persian page tells of his practice in Dushanbe. The guard is
      // for content files; the Persian about page names the city from the configuration.
      if (lang === 'fa')
        source.split('\n').forEach((l, n) => {
          const found = /\{\{\s*dushanbe_\w*\s*\}\}|\{#dushanbe\}|#dushanbe\b/.exec(l)
          if (found !== null)
            problems.push(
              `${name}: line ${String(n + 1)}: ${found[0]}: the Persian pages do not tell of Dushanbe (BA-121)`,
            )
        })
      const { fm, body, problems: fmProblems } = splitFile(source, where.kind)
      const parsed = parseBody(body)
      const own = [...fmProblems, ...parsed.problems]
      const doc: Doc = { ...fm, file: name, slug: where.slug, blocks: parsed.blocks }
      checkSections(doc, own)

      if (where.kind === 'area') {
        const conf = config.areas.list.find((a) => a.id === where.slug)
        if (conf === undefined)
          own.push(`area "${where.slug}" is not in the configuration (areas.list)`)
        else
          content.areas.push({
            ...doc,
            id: conf.id,
            drawing: conf.drawing,
            name: fm.name ?? '',
            line: fm.line ?? '',
          })
      } else if (where.kind === 'topic' || where.kind === 'article') {
        const [first, ...rest] = doc.blocks
        if (first?.t !== 'p') {
          own.push('the body must start with the general-information sentence as a paragraph')
        } else if (where.kind === 'topic') {
          if (!areaIds.includes(where.area ?? ''))
            own.push(`topics/${where.area ?? ''}: not an area in the configuration`)
          if (RESERVED_TOPICS.includes(where.slug))
            own.push(`topic "${where.slug}" is a reserved name: the site has a page of that name`)
          checkFixedParts(rest, own)
          content.topics.push({ ...doc, blocks: rest, intro: first.c, area: where.area ?? '' })
        } else content.articles.push({ ...doc, blocks: rest, intro: first.c })
      } else if ((PAGE_KINDS as readonly string[]).includes(where.slug)) {
        content.pages[where.slug as PageKind] = { ...doc, kind: where.slug as PageKind }
      } else own.push(`pages/${where.slug}: not a page the site has (${PAGE_KINDS.join(', ')})`)
      for (const p of own) problems.push(`${name}: ${p}`)
    }
    content.areas.sort((x, y) => areaIds.indexOf(x.id) - areaIds.indexOf(y.id))
    content.topics.sort(byOrder)
    content.articles.sort(
      (x, y) => (y.date ?? '').localeCompare(x.date ?? '') || x.slug.localeCompare(y.slug),
    )
    result[lang] = content
  }
  for (const lang of LANGS) checkLinks(result[lang], result, config, problems)
  if (problems.length > 0)
    throw new ContentError(
      `content: ${String(problems.length)} problem(s)\n  ${problems.join('\n  ')}`,
    )
  return result
}

function checkSections(doc: Doc, problems: string[]): void {
  const seen = new Set<string>()
  const pulls = doc.blocks.filter((b) => b.t === 'pull')
  for (const b of doc.blocks) {
    if (b.t !== 'h2' || b.id === '') continue
    if (seen.has(b.id)) problems.push(`section id {#${b.id}} is used twice`)
    seen.add(b.id)
  }
  if (pulls.length > 1) problems.push('more than one pulled sentence (>>)')
  const text = doc.blocks
    .filter((b) => b.t === 'p' || b.t === 'ul' || b.t === 'ol')
    .map((b) => (b.t === 'p' ? plainText(b.c) : b.items.map(plainText).join(' ')))
    .join(' ')
  for (const p of pulls)
    if (!text.includes(plainText(p.c).trim()))
      problems.push('the pulled sentence (>>) does not repeat a sentence of the text')
}

function checkFixedParts(blocks: readonly Block[], problems: string[]): void {
  const ids = blocks.flatMap((b) => (b.t === 'h2' ? [b.id] : []))
  for (const part of FIXED_PARTS) {
    const n = ids.filter((id) => id === part).length
    if (n !== 1)
      problems.push(`fixed part {#${part}}: ${n === 0 ? 'missing' : 'more than once'} (R12)`)
  }
}

/** Site paths (without the language prefix) a link may point to, in the content's language. */
export function sitePaths(content: Content): Set<string> {
  const fixed = [
    '/',
    '/about/',
    '/office/',
    '/booking/',
    '/check/',
    // (cr-11-T19) "Request a call": Persian and English only, as the articles
    ...(isCoreLang(content.lang) ? ['/articles/', '/request/'] : []),
  ]
  return new Set([
    ...fixed,
    ...Object.keys(content.pages).map((k) => `/${k}/`),
    ...content.areas.map((a) => `/${a.id}/`),
    ...content.topics.map((t) => `/${t.area}/${t.slug}/`),
    ...content.articles.map((a) => `/articles/${a.slug}/`),
  ])
}

/** Every link names a page that is built (D18: on an Arabic or Tajik page, in that language or
 *  else in English, and then its visible text ends with the language's "(in English)"). */
function checkLinks(
  content: Content,
  all: Record<Lang, Content>,
  config: SiteConfig,
  problems: string[],
): void {
  const own = sitePaths(content)
  const english = sitePaths(all.en)
  const marker = IN_ENGLISH[content.lang]
  const known = marker === null ? own : new Set([...own, ...english])
  const docs: [Doc, Block[]][] = [
    ...content.areas.map((d): [Doc, Block[]] => [d, d.blocks]),
    ...[...content.topics, ...content.articles].map((d): [Doc, Block[]] => [
      d,
      [{ t: 'p', c: d.intro }, ...d.blocks],
    ]),
    ...Object.values(content.pages).map((d): [Doc, Block[]] => [d, d.blocks]),
  ]
  for (const [doc, blocks] of docs) {
    for (const href of linksOf(blocks)) {
      if (href.startsWith('tel:')) continue
      const path = href.split('#')[0] ?? ''
      if (/^\/(?!\/)/.test(href) && !known.has(path))
        problems.push(`${doc.file}: link "${href}": no such page on the site`)
    }
    if (marker !== null)
      for (const link of linkTexts(blocks))
        if (
          resolveLink(link.href, content.lang, config).lang !== content.lang &&
          !link.text.trim().endsWith(marker)
        )
          problems.push(
            `${doc.file}: link "${link.href}" leads to the English page; its text must end with "${marker}" (D18, MK-10)`,
          )
    for (const r of doc.related)
      if (!known.has(r)) problems.push(`${doc.file}: related: "${r}": no such page on the site`)
  }
}

/** Every link of the blocks with its visible text. */
function linkTexts(blocks: readonly Block[]): { href: string; text: string }[] {
  const out: { href: string; text: string }[] = []
  const walk = (c: readonly Inline[]) => {
    for (const n of c) {
      if (n.t === 'link') out.push({ href: n.href, text: plainText(n.c) })
      if ('c' in n && Array.isArray(n.c)) walk(n.c)
    }
  }
  for (const b of blocks) {
    if (b.t === 'p' || b.t === 'pull' || b.t === 'h2' || b.t === 'h3') walk(b.c)
    else b.items.forEach(walk)
  }
  return out
}
