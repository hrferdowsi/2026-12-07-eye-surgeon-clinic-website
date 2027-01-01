// W4: the reading pages built from the content (area, topic, article, index, questions, privacy).
import { cpSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { formatPhone, formatPhoneIntl } from '../src/format.js'
import { THEATRE } from '../src/images/manifest.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-reading-'))
const images = () => [THEATRE]
const builds: Record<'sample' | 'filled', { dir: string; result: BuildResult }> = {
  sample: { dir: '', result: undefined as unknown as BuildResult },
  filled: { dir: '', result: undefined as unknown as BuildResult },
}

beforeAll(async () => {
  const contentDir = fixtureContent(join(tmp(), 'content'))
  // M4: a new topic in both languages, added as files only.
  for (const lang of ['fa', 'en'])
    cpSync(
      join(contentDir, lang, 'topics', 'strabismus', 'children.md'),
      join(contentDir, lang, 'topics', 'strabismus', 'dummy.md'),
    )
  for (const variant of ['sample', 'filled'] as const) {
    const dir = tmp()
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), variant),
      outDir: dir,
      states: false,
      contentDir,
      images,
    })
    builds[variant] = { dir, result }
  }
})

const page = (variant: 'sample' | 'filled', path: string) =>
  readFileSync(join(builds[variant].dir, 'public', path, 'index.html'), 'utf8')
const count = (html: string, s: string) => html.split(s).length - 1

describe('reading pages', () => {
  it('M4: a topic added as files is on its area page with its for_whom line and in the manifest with its counterpart', () => {
    const area = page('sample', '/en/strabismus/')
    expect(area).toContain('href="/en/strabismus/dummy/"')
    expect(area).toContain('For parents of a child whose eye turns')
    expect(builds.sample.result.manifest.pages).toContainEqual({
      path: '/strabismus/dummy/',
      lang: 'fa',
      type: 'topic',
      counterpart: '/en/strabismus/dummy/',
    })
    const topic = page('sample', '/en/strabismus/dummy/')
    for (const label of ['What it is', 'Who it affects', 'Signs', 'Treatment', 'Risks'])
      expect(topic).toMatch(new RegExp(`class="chip" href="#[a-z]+">${label}<`))
  })

  it('every reading page type is built in both languages and listed in the manifest', () => {
    const types = new Set(builds.sample.result.manifest.pages.map((p) => `${p.lang}:${p.type}`))
    for (const lang of ['fa', 'en'])
      for (const type of ['area', 'topic', 'article', 'articles', 'questions', 'privacy'])
        expect(types).toContain(`${lang}:${type}`)
  })

  // cr-11-T29 (cr-11-36, MK-64)
  it('cr-11-T29: the other-cities page is built in Persian and English, in the sitemap with hreflang for the two, and reached from practical questions', () => {
    const { dir, result } = builds.sample
    expect(result.manifest.pages.filter((p) => p.path.includes('other-cities'))).toEqual([
      {
        path: '/other-cities/',
        lang: 'fa',
        type: 'other-cities',
        counterpart: '/en/other-cities/',
      },
      {
        path: '/en/other-cities/',
        lang: 'en',
        type: 'other-cities',
        counterpart: '/other-cities/',
      },
    ])
    const xml = readFileSync(join(dir, 'public', 'sitemap.xml'), 'utf8')
    for (const path of ['/other-cities/', '/en/other-cities/']) {
      const url =
        xml.split('<url>').find((u) => new RegExp(`<loc>https://[^/]+${path}</loc>`).test(u)) ?? ''
      const listed = [...url.matchAll(/hreflang="([^"]+)" href="https:\/\/[^/"]+([^"]*)"/g)]
      expect(listed.map((m) => [m[1], m[2]])).toEqual([
        ['fa', '/other-cities/'],
        ['en', '/en/other-cities/'],
        ['x-default', '/en/other-cities/'],
      ])
      const html = page('sample', path)
      expect(html.match(/<h1/g)).toHaveLength(1)
      expect(html).toContain(`href="${path.replace('other-cities', 'request')}"`)
      expect(html.match(/rel="alternate" hreflang="(ar|tg)"/g)).toBeNull()
      expect(page('sample', path.replace('other-cities', 'questions'))).toContain(`href="${path}"`)
    }
  })

  it('contract, general information: the first paragraph is the notice beside the date, shown once', () => {
    const html = page('sample', '/en/strabismus/children/')
    const sentence = 'This is general information and does not replace an examination.'
    expect(count(html, sentence)).toBe(1)
    expect(html).toMatch(
      /class="notice">.*?This is general information[^<]*Updated 7 December 2026/,
    )
    const fa = page('sample', '/articles/sample/')
    expect(fa).toContain('به‌روزرسانی: ۱۶ آذر ۱۴۰۵')
  })

  it('R13: the age line is on children’s pages only when a minimum age is set', () => {
    expect(page('sample', '/en/strabismus/children/')).not.toContain('class="notice notice--warn"')
    const filled = page('filled', '/en/strabismus/children/')
    expect(filled).toContain('class="notice notice--warn"')
    expect(filled).toContain('The office sees children from the age of 7.')
    expect(page('filled', '/en/articles/sample/')).not.toContain('class="notice notice--warn"')
  })

  it('R17: the privacy page shows the configured retention number in the page’s digits', () => {
    const months = testConfig('sample').booking.retention_months
    expect(page('sample', '/en/privacy/')).toContain(`deleted ${String(months)} months`)
    expect(page('sample', '/privacy/')).toContain(
      new Intl.NumberFormat('fa-IR').format(months) + ' ماه',
    )
  })

  it('M5: paragraphs with an unset value are left out with their heading; set, they show', () => {
    const sample = page('sample', '/en/questions/')
    expect(sample).not.toContain('What does a visit cost?')
    expect(sample).not.toContain('Which insurers?')
    expect(sample).toContain('Who keeps this site?')
    expect(sample).not.toContain('kept by')
    const filled = page('filled', '/en/questions/')
    expect(filled).toContain('Sample visit fee')
    expect(filled).toContain('The office works with Sample insurer.')
    expect(page('filled', '/questions/')).toContain('مطب با بیمهٔ نمونه کار می‌کند.')
  })

  it('R15: a phone token is national on Persian pages and international on English pages', () => {
    const phone = testConfig('sample').office.phone
    expect(page('sample', '/questions/')).toContain(
      `<bdi dir="ltr">${formatPhone(phone, 'fa')}</bdi>`,
    )
    expect(page('sample', '/en/questions/')).toContain(
      `<bdi dir="ltr">${formatPhoneIntl(phone, 'en')}</bdi>`,
    )
  })

  it('R29: the visit panel hands the area to the booking page as the address fragment', () => {
    expect(page('sample', '/strabismus/children/')).toContain('href="/booking/#strabismus"')
    expect(page('sample', '/en/eyelids/')).toContain('href="/en/booking/#eyelids"')
  })

  it('links in the text get the page’s language prefix', () => {
    expect(page('sample', '/en/questions/')).toContain('href="/en/booking/"')
    expect(page('sample', '/questions/')).toContain('href="/booking/"')
  })

  it('R12: no author or reviewer line unless the file names one; related pages are listed', () => {
    const html = page('sample', '/en/strabismus/children/')
    expect(html).not.toContain('Written by')
    expect(html).not.toContain('Medically reviewed')
    expect(html).toMatch(/id="h-related"[^>]*>Related pages<.*href="\/en\/articles\/sample\/"/)
  })

  it('M5, standards section 7: no page renders undefined, null or an empty heading', () => {
    for (const p of builds.filled.result.manifest.pages) {
      const html = page('filled', p.path)
      expect(html, p.path).not.toMatch(/>(?:undefined|null)</)
      expect(html, p.path).not.toMatch(/<h[1-3][^>]*>\s*<\/h[1-3]>/)
    }
  })

  it('architecture section 3.5: no inline style or event attribute on any reading page', () => {
    for (const p of builds.filled.result.manifest.pages)
      expect(page('filled', p.path), p.path).not.toMatch(/<[a-zA-Z][^>]*?\s(?:style|on[a-z]+)\s*=/)
  })
})
