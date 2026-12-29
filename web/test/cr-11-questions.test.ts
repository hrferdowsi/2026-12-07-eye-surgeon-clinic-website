// (cr-11-T51; DS-125, MK-63) "Practical questions": every question a disclosure with its answer in
// the served file, and `FAQPage` data that equals what the page shows, in the page's order.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paths } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { REAL_CONTENT } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-questions-'))
const html = {} as Record<string, string>
const VARIANTS = ['sample', 'filled'] as const
const LANGS = ['fa', 'en'] as const

beforeAll(async () => {
  for (const variant of VARIANTS) {
    const outDir = tmp()
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), variant),
      outDir,
      states: false,
      contentDir: REAL_CONTENT,
      images: () => [],
    })
    for (const lang of LANGS)
      html[`${variant} ${lang}`] = readFileSync(
        join(outDir, 'public', paths.questions(lang), 'index.html'),
        'utf8',
      )
  }
}, 300_000)

/** The visible text of a piece of the page: a line for each paragraph and list item. */
const text = (piece: string): string =>
  piece
    .replace(/<br\/>|<\/(?:p|li)>(?=<)/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()

interface Shown {
  id: string
  name: string
  text: string
}
const shown = (page: string): Shown[] =>
  [
    ...page.matchAll(
      /<li><details><summary><h2>(.*?)<\/h2><svg.*?<\/svg><\/summary><div id="([a-z-]+)" class="prose">(.*?)<\/div><\/details><\/li>/gs,
    ),
  ].map((m) => ({ id: m[2] ?? '', name: text(m[1] ?? ''), text: text(m[3] ?? '') }))

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
/** The page's `FAQPage` nodes. */
const faq = (page: string): Record<string, unknown>[] =>
  [...page.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1] ?? '') as unknown)
    .flatMap((v) => (isRecord(v) && Array.isArray(v['@graph']) ? (v['@graph'] as unknown[]) : []))
    .filter(isRecord)
    .filter((n) => [n['@type']].flat().includes('FAQPage'))

for (const variant of VARIANTS)
  for (const lang of LANGS)
    describe(`${paths.questions(lang)} (${variant})`, () => {
      const page = () => html[`${variant} ${lang}`] ?? ''
      it('DS-125: each question is one closed disclosure and its whole answer is in the file', () => {
        const list = shown(page())
        expect(list.length).toBeGreaterThanOrEqual(8)
        const qa = page().slice(page().indexOf('<ul class="qa">'))
        expect(qa.slice(0, qa.indexOf('<div class="or">')).match(/<details/g)).toHaveLength(
          list.length,
        )
        expect(qa).not.toMatch(/<details open/)
        for (const q of list) expect(q.text.length, q.id).toBeGreaterThan(20)
        expect(list.map((q) => q.id)).toEqual(expect.arrayContaining(['book', 'call-back']))
      })
      it('MK-63: one FAQPage, its questions and answers equal to the visible ones, in order', () => {
        const nodes = faq(page())
        expect(nodes).toHaveLength(1)
        expect(nodes[0]?.['@type']).toEqual(['WebPage', 'FAQPage'])
        expect(nodes[0]?.mainEntity).toEqual(
          shown(page()).map((q) => ({
            '@type': 'Question',
            name: q.name,
            acceptedAnswer: { '@type': 'Answer', text: q.text },
          })),
        )
        expect(page()).not.toMatch(/"Review"|aggregateRating|reviewRating/)
      })
      it('under the list, before the visit panel: "Can\'t find a time?" with the number and "Request a call"', () => {
        const from = page().indexOf('</ul><div class="or">')
        const after = page().slice(from, page().indexOf('<aside', from))
        expect(after).toContain('href="tel:')
        expect(after).toContain(`href="${paths.request(lang)}"`)
      })
    })
