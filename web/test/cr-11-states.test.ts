// (cr-11-T122; MK-86, MK-87, DS-190, DS-192, BA-160, BA-161) The built pages of each state of a
// language's public rows, under _state/<code>/: the home card, the visit panels, every "request a
// call", "Practical questions" with its data, and what must stay as it is.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, paths, statesOf, type Lang, type StateCode } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, STATE_LIMITS, stateReport, type BuildResult } from '../src/build/build.js'
import { formatPhone } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { isCoreLang } from '../src/i18n/langs.js'
import { REAL_CONTENT } from './support/content-fixture.js'

const config = testConfig('sample')
let outDir = ''
let result: BuildResult

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'web-states-'))
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-states-')), 'sample'),
    outDir,
    contentDir: REAL_CONTENT,
    images: () => [],
  })
}, 300_000)

const fileOf = (path: string, code: StateCode | null) =>
  join(outDir, 'public', code === null ? '' : `_state/${code}`, path, 'index.html')
const page = (path: string, code: StateCode | null) => readFileSync(fileOf(path, code), 'utf8')
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const section = (html: string, from: string, to: string) => {
  const at = html.indexOf(from)
  return at < 0 ? '' : html.slice(at, html.indexOf(to, at))
}
const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&#x27;/g, "'")
const pagesOf = (lang: Lang) => result.manifest.pages.filter((p) => p.lang === lang)

/** Table A of content/messages.md: heading and sentence. */
const OFF: Record<Lang, readonly [string, string]> = {
  fa: [
    'نوبت خود را تلفنی بگیرید',
    'فعلاً از اینجا نمی‌توانید آنلاین نوبت بگیرید. برای گرفتن نوبت با مطب تماس بگیرید',
  ],
  en: [
    'Book your visit by phone',
    'You cannot book online here at the moment. To book a visit, call the office',
  ],
  ar: [
    'احجز موعد\u0643 بالهاتف',
    'لا \u064Aم\u0643ن\u0643 الحجز عبر الإنترنت من هنا حال\u064Aًا. لحجز موعد، اتصل بالع\u064Aادة',
  ],
  tg: [
    'Бо телефон ба қабул сабт шавед',
    'Ҳоло аз ин ҷо онлайн сабт шудан мумкин нест. Барои сабт ба кабинет занг занед',
  ],
}
const second = (lang: Lang, code: StateCode) => !code.includes(isCoreLang(lang) ? 'c' : 'a')
const secondHref = (lang: Lang) =>
  isCoreLang(lang) ? paths.request(lang) : `${paths.abroad(lang)}#h-form`

it('every page of a language is built once for each of its states, and the manifest names them', () => {
  expect(result.manifest.states).toEqual({
    fa: ['b', 'c', 'a', 'bc', 'ba', 'ca', 'bca'],
    en: ['b', 'c', 'a', 'bc', 'ba', 'ca', 'bca'],
    ar: ['b', 'a', 'ba'],
    tg: ['b', 'a', 'ba'],
  })
  for (const lang of ALL_LANGS)
    for (const p of pagesOf(lang)) {
      for (const code of statesOf(lang)) expect(existsSync(fileOf(p.path, code)), p.path).toBe(true)
      if (!isCoreLang(lang)) expect(existsSync(fileOf(p.path, 'c')), p.path).toBe(false)
    }
  // Neither the list of pages nor the sitemap knows of them.
  expect(result.manifest.pages.filter((p) => p.path.includes('_state'))).toEqual([])
  expect(readFileSync(join(outDir, 'public', 'sitemap.xml'), 'utf8')).not.toContain('_state')
})

it('the report prints files, size and time, and says when a limit is past', () => {
  expect(result.report).toMatch(/built pages {4}696 files, 598 of them .*MB of HTML, [\d.]+ s$/m)
  expect(result.report).not.toContain('OVER THE LIMIT')
  const many = Array.from({ length: STATE_LIMITS.pages + 1 }, () => ({ html: '' }))
  expect(stateReport(many, 0, 1)).toContain('OVER THE LIMIT')
  expect(stateReport([], 0, STATE_LIMITS.seconds + 1)).toContain('OVER THE LIMIT')
})

for (const lang of ALL_LANGS) {
  const [heading, sentence] = OFF[lang]
  const t = dict(lang)
  const phone = formatPhone(config.office.phone, lang)
  const promises = [t.home.bookLead, t.reading.visitLead, t.cant.ask]
  describe(`${lang}: booking off (MK-86, DS-190)`, () => {
    for (const code of statesOf(lang).filter((c) => c.includes('b')))
      it(`state ${code}: the home card and every visit panel give the sentence, the number, the hours, and the second action only while it is on`, () => {
        const home = page(paths.home(lang), code)
        const card = section(home, '<div class="band', '</section>')
        expect(card).toContain(`<h2 id="h-book">${heading}</h2>`)
        let panels = 0
        for (const [where, piece] of [
          ['home', card],
          ...pagesOf(lang).map((p) => [
            p.path,
            section(main(page(p.path, code)), '<div class="visit on-dark', '</div></div>') ||
              section(main(page(p.path, code)), '<aside class="visit', '</aside>'),
          ]),
        ] as [string, string][]) {
          if (piece === '') continue
          if (where !== 'home') panels += 1
          expect(text(piece), where).toContain(`${sentence}.`)
          expect(text(piece), where).toContain(t.cant.hours)
          expect(piece, where).toMatch(/<a class="btn btn--tel" href="tel:/)
          expect(text(piece), where).toContain(`${t.cant.call} ${phone}`)
          expect(piece.includes(`href="${secondHref(lang)}"`), where).toBe(second(lang, code))
          expect(piece, where).not.toContain(`href="${paths.booking(lang)}`)
        }
        expect(panels).toBeGreaterThan(5)
        for (const p of pagesOf(lang)) {
          const shown = text(page(p.path, code))
          for (const words of promises) expect(shown, p.path).not.toContain(words)
        }
      })
    it('the header keeps its button; titles, descriptions and robots do not change', () => {
      for (const p of pagesOf(lang)) {
        const [on, off] = [page(p.path, null), page(p.path, 'b')]
        const top = section(off, '<header', '</header>')
        expect(top, p.path).toContain(`href="${paths.booking(lang)}"`)
        const head = (html: string) =>
          html
            .slice(0, html.indexOf('</head>'))
            .replace(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g, '')
        expect(head(off), p.path).toBe(head(on))
        expect(off, p.path).not.toContain('noindex')
      }
    })
  })
  it(`${lang}: with everything on no page holds a word of the switched-off states`, () => {
    for (const p of pagesOf(lang)) {
      const on = text(page(p.path, null))
      expect(on, p.path).not.toContain(heading)
      expect(on, p.path).not.toContain(sentence)
    }
  })
}

for (const lang of ['fa', 'en'] as const) {
  const link = `href="${paths.request(lang)}`
  it(`MK-87 ${lang}: with call requests off no page links to or promises a call back; booking stays`, () => {
    let normal = 0
    for (const p of pagesOf(lang)) {
      if (page(p.path, null).includes(link)) normal += 1
      for (const code of statesOf(lang).filter((c) => c.includes('c'))) {
        const html = page(p.path, code)
        expect(html, `${p.path} ${code}`).not.toContain(link)
        // As a link or a button; the privacy notice still names the details such a request holds.
        const controls = [...html.matchAll(/<(a|button)\b[^>]*>(.*?)<\/\1>/gs)].map((m) =>
          text(m[2] ?? ''),
        )
        expect(controls, `${p.path} ${code}`).not.toContain(dict(lang).cant.go)
      }
    }
    expect(normal).toBeGreaterThan(10)
    const card = section(page(paths.home(lang), 'c'), '<div class="band', '</section>')
    expect(card).toContain(`href="${paths.booking(lang)}"`)
    expect(text(card)).toContain(dict(lang).cant.callOnly)
  })

  const questions = (code: StateCode | null) => {
    const html = page(paths.questions(lang), code)
    const data = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
      .map((m) => m[1] ?? '')
      .filter((d) => d.includes('FAQPage'))
    const parsed = JSON.parse(data[0] ?? '{}') as {
      '@graph': { mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[]
    }
    return {
      html,
      ids: [...html.matchAll(/<div id="([a-z-]+)" class="prose">/g)].map((m) => m[1]),
      book: section(html, '<div id="book"', '</div>'),
      data: parsed['@graph'].flatMap((n) => n.mainEntity ?? []),
    }
  }
  it(`BA-161, DS-192 ${lang}: "How do I book?" has one sentence with the number while booking is off, on the page and in its data`, () => {
    const all = questions(null)
    const answer = `${OFF[lang][1]}: ${formatPhone(config.office.phone, lang)}`
    for (const code of ['b', 'bc', 'ba', 'bca'] as const) {
      const off = questions(code)
      expect(text(off.book)).toBe(answer)
      expect(off.data.find((q) => q.name === all.data[0]?.name)?.acceptedAnswer.text).toBe(answer)
      expect(off.html).toContain('href="tel:')
    }
    for (const code of ['c', 'a', 'ca'] as const) expect(questions(code).book).toBe(all.book)
  })
  it(`BA-161 ${lang}: "Can the office call me?" is on neither while call requests are off; the rest stays`, () => {
    const all = questions(null)
    expect(all.ids).toContain('call-back')
    for (const code of statesOf(lang)) {
      const off = questions(code)
      const want = code.includes('c') ? all.ids.filter((id) => id !== 'call-back') : all.ids
      expect(off.ids, code).toEqual(want)
      expect(off.data, code).toHaveLength(want.length)
    }
  })
}
