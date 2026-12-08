// Content bodies (contracts/content-and-config.md section 1, Body): Markdown parsed by
// markdown-it into a small tree of the parts the contract allows. Anything else (raw HTML,
// images, tables, code, rules, other heading levels, links that are not site paths or `tel:`,
// unknown tokens) is reported as a problem, and the build fails on it. Rendering never sees
// Markdown or HTML text: pages are built from this tree, so nothing is inserted unescaped.
import MarkdownIt from 'markdown-it'
import { TOKEN_NAMES, type TokenName } from './tokens.js'

type MdToken = ReturnType<typeof md.parse>[number]

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'token'; name: TokenName }
  | { t: 'em' | 'strong'; c: Inline[] }
  /** `href` is a site path without the language prefix (`/booking/#request`) or `tel:`. */
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'br' }

export type Block =
  | { t: 'h2'; id: string; c: Inline[] }
  | { t: 'h3'; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'pull'; c: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'ol'; items: Inline[][] }

export interface ParsedBody {
  blocks: Block[]
  problems: string[]
}

// `html: true` only so raw HTML arrives as its own token and can be refused.
const md = new MarkdownIt({ html: true, linkify: false, typographer: false })
const SECTION_ID = /\s*\{#([a-z0-9]+(?:-[a-z0-9]+)*)\}\s*$/
const TOKEN = /\{\{([^{}]*)\}\}/g
const TEL = /^tel:\+?[0-9]{6,15}$/
const SITE_PATH = /^\/(?!\/)[a-z0-9/_-]*(?:#[a-z0-9-]+)?$/

function textWithTokens(value: string, problems: string[]): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const m of value.matchAll(TOKEN)) {
    const name = (m[1] ?? '').trim()
    if (m.index > last) out.push({ t: 'text', v: value.slice(last, m.index) })
    if ((TOKEN_NAMES as readonly string[]).includes(name))
      out.push({ t: 'token', name: name as TokenName })
    else problems.push(`unknown token {{${name}}}`)
    last = m.index + m[0].length
  }
  if (last < value.length) out.push({ t: 'text', v: value.slice(last) })
  if (/\{\{|\}\}/.test(value.replace(TOKEN, ''))) problems.push(`malformed token in "${value}"`)
  return out
}

/** The inline children of one markdown-it `inline` token as the tree. */
function inline(children: readonly MdToken[], problems: string[]): Inline[] {
  const root: Inline[] = []
  const stack: Inline[][] = [root]
  let text = ''
  const top = (): Inline[] => stack[stack.length - 1] ?? root
  const flush = () => {
    if (text !== '') top().push(...textWithTokens(text, problems))
    text = ''
  }
  for (const tok of children) {
    switch (tok.type) {
      case 'text':
        text += tok.content
        break
      case 'softbreak':
        text += ' '
        break
      case 'hardbreak':
        flush()
        top().push({ t: 'br' })
        break
      case 'em_open':
      case 'strong_open': {
        flush()
        const c: Inline[] = []
        top().push({ t: tok.type === 'em_open' ? 'em' : 'strong', c })
        stack.push(c)
        break
      }
      case 'link_open': {
        flush()
        const href = String(tok.attrGet('href') ?? '')
        if (!TEL.test(href) && !SITE_PATH.test(href))
          problems.push(`link "${href}": only site paths (/…/) and tel: are allowed (R6)`)
        const c: Inline[] = []
        top().push({ t: 'link', href, c })
        stack.push(c)
        break
      }
      case 'em_close':
      case 'strong_close':
      case 'link_close':
        flush()
        stack.pop()
        break
      case 'html_inline':
        problems.push(`raw HTML "${tok.content}" is not allowed`)
        break
      case 'image':
        problems.push('images are not allowed in the text')
        break
      default:
        problems.push(`"${tok.markup || tok.type}" is not allowed in the text`)
    }
  }
  flush()
  return root
}

/** Parses a body and lists every rule it breaks; the caller prefixes the file name. */
export function parseBody(source: string): ParsedBody {
  const problems: string[] = []
  const tokens = md.parse(source, {})
  const blocks: Block[] = []
  let i = 0
  const at = (k: number): MdToken | undefined => tokens[k]
  const inlineAt = (k: number): Inline[] => inline(at(k)?.children ?? [], problems)
  while (i < tokens.length) {
    const tok = at(i)
    if (tok === undefined) break
    const type = tok.type
    if (type === 'paragraph_open') {
      blocks.push({ t: 'p', c: inlineAt(i + 1) })
      i += 3
    } else if (type === 'heading_open') {
      const content = at(i + 1)
      if (tok.tag === 'h2') {
        const id = SECTION_ID.exec(content?.content ?? '')?.[1]
        if (id === undefined)
          problems.push(`heading "${content?.content ?? ''}" has no {#id} at its end`)
        const c = inlineAt(i + 1)
        const last = c[c.length - 1]
        if (last?.t === 'text') last.v = last.v.replace(SECTION_ID, '')
        blocks.push({ t: 'h2', id: id ?? '', c })
      } else if (tok.tag === 'h3') {
        const c = inlineAt(i + 1)
        const last = c[c.length - 1]
        if (last?.t === 'text') last.v = last.v.replace(SECTION_ID, '')
        blocks.push({ t: 'h3', c })
      } else problems.push(`only ## and ### headings are allowed, not "${tok.markup}"`)
      i += 3
    } else if (type === 'bullet_list_open' || type === 'ordered_list_open') {
      const items: Inline[][] = []
      const close = type === 'bullet_list_open' ? 'bullet_list_close' : 'ordered_list_close'
      i++
      while (i < tokens.length && at(i)?.type !== close) {
        const t = at(i)
        if (t?.type === 'list_item_open') {
          // A list item holds one paragraph (tight or loose); anything more is refused.
          if (at(i + 1)?.type === 'paragraph_open' && at(i + 4)?.type === 'list_item_close') {
            items.push(inlineAt(i + 2))
            i += 5
            continue
          }
          problems.push('a list item may hold one paragraph only (no nested lists)')
          while (i < tokens.length && at(i)?.type !== 'list_item_close') i++
        }
        i++
      }
      blocks.push(type === 'bullet_list_open' ? { t: 'ul', items } : { t: 'ol', items })
      i++
    } else if (
      type === 'blockquote_open' &&
      at(i + 1)?.type === 'blockquote_open' &&
      at(i + 2)?.type === 'paragraph_open' &&
      at(i + 5)?.type === 'blockquote_close' &&
      at(i + 6)?.type === 'blockquote_close'
    ) {
      blocks.push({ t: 'pull', c: inlineAt(i + 3) })
      i += 7
    } else {
      const what: Record<string, string> = {
        html_block: 'raw HTML',
        table_open: 'a table',
        fence: 'a code block',
        code_block: 'a code block',
        hr: 'a rule',
        blockquote_open: 'a quotation (only ">>" for the pulled sentence)',
      }
      problems.push(`${what[type] ?? `"${type}"`} is not allowed`)
      // Skip to the end of this block at the same nesting level.
      const level = tok.level
      i++
      if (tok.nesting === 1)
        while (i < tokens.length && !(at(i)?.level === level && at(i)?.nesting === -1)) i++
      if (tok.nesting === 1) i++
    }
  }
  return { blocks, problems }
}

/** The plain text of an inline tree (contents labels, link names, the pull check). */
export function plainText(c: readonly Inline[]): string {
  return c
    .map((n) => {
      switch (n.t) {
        case 'text':
          return n.v
        case 'token':
          return `{{${n.name}}}`
        case 'br':
          return ' '
        default:
          return plainText(n.c)
      }
    })
    .join('')
}

/** Every link target in a body (for the build's link check). */
export function linksOf(blocks: readonly Block[]): string[] {
  const out: string[] = []
  const walk = (c: readonly Inline[]) => {
    for (const n of c) {
      if (n.t === 'link') out.push(n.href)
      if (n.t === 'em' || n.t === 'strong' || n.t === 'link') walk(n.c)
    }
  }
  for (const b of blocks) {
    if (b.t === 'ul' || b.t === 'ol') b.items.forEach(walk)
    else walk(b.c)
  }
  return out
}
