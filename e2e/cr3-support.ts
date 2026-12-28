// Shared helpers for the cr-3 specs (cr-3-T3): the words of the strabismus area and of the lazy-eye topic are
// read from the content files, so a change of wording in content/ does not break the suite.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, type APIRequestContext, type Locator } from '@playwright/test'
import { must } from './cr2-support.js'

export type CLang = 'fa' | 'en' | 'ar' | 'tg'
export const CLANGS: CLang[] = ['fa', 'en', 'ar', 'tg']
/** The address prefix of a language: Persian has none. */
export const lp = (lang: CLang) => (lang === 'fa' ? '' : `/${lang}`)
/** (cr-11-T118, Q18) A language's own home. `/` is no language's address: the server chooses one of these. */
export const homeOf = (lang: CLang) => `/${lang}/`

const CONTENT = fileURLToPath(new URL('../content/', import.meta.url))

export interface ContentFile {
  front: Record<string, string>
  body: string
}

/** A content file below content/: its front matter (flat `key: "value"` lines) and its text. */
export function readContent(rel: string): ContentFile {
  const text = readFileSync(`${CONTENT}${rel}`, 'utf8')
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)
  const head = must(m?.[1], `front matter of ${rel}`)
  const front: Record<string, string> = {}
  for (const line of head.split('\n')) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line)
    if (kv?.[1] === undefined || kv[2] === undefined) continue
    front[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1').replace(/\\"/g, '"')
  }
  return { front, body: must(m?.[2], `body of ${rel}`).trim() }
}

/** The strabismus area's file in a language. */
export const squintArea = (lang: CLang) => readContent(`${lang}/areas/strabismus.md`)
/** The lazy-eye topic's file (Persian and English only). */
export const lazyEye = (lang: 'fa' | 'en') => readContent(`${lang}/topics/strabismus/lazy-eye.md`)

/** The names of the five areas of a language, in menu order (`order` of each area file). */
export function areaNames(lang: CLang): string[] {
  const dir = `${CONTENT}${lang}/areas/`
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => readContent(`${lang}/areas/${f}`).front)
    .sort((a, b) => Number(a.order) - Number(b.order))
    .map((f) => must(f.name, 'an area name'))
}

/** The first paragraph of a content file's text. */
export const firstParagraph = (c: ContentFile) =>
  must(c.body.split(/\n\s*\n/)[0], 'a first paragraph')

/** The headings of a file with their `{#id}`, in file order. */
export function headings(c: ContentFile): { id: string; text: string }[] {
  return [...c.body.matchAll(/^## (.+?) \{#([a-z-]+)\}\s*$/gm)].map((m) => ({
    text: must(m[1], 'heading text'),
    id: must(m[2], 'heading id'),
  }))
}

/** Whitespace folded, so a paragraph of the file compares with what the page shows. */
export const fold = (t: string) => t.replace(/\s+/g, ' ').trim()

/** Every address of the sitemap (all four languages), as paths. */
export async function allSitemapPaths(request: APIRequestContext): Promise<string[]> {
  const res = await request.get('/sitemap.xml')
  expect(res.status()).toBe(200)
  const xml = await res.text()
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(must(m[1], 'a loc')).pathname)
}

/** How many lines the text inside an element takes (distinct tops of its text's boxes). */
export async function lineCount(el: Locator): Promise<number> {
  return el.evaluate((node) => {
    const tops = new Set<number>()
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    for (let t = walker.nextNode(); t !== null; t = walker.nextNode()) {
      if ((t.textContent ?? '').trim() === '') continue
      const range = document.createRange()
      range.selectNodeContents(t)
      for (const r of Array.from(range.getClientRects())) tops.add(Math.round(r.top / 6))
    }
    return tops.size
  })
}
