// cr-11-T85 (cr-11-49, R15b, BA-121, MK-76, DS-139): the Persian page for patients abroad says
// nothing of Dushanbe, and a Persian content file that would is refused.
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, paths } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { ContentError, loadContent } from '../src/content/loader.js'
import { dict, tellsOfDushanbe } from '../src/i18n/index.js'
import { REAL_CONTENT, fixtureContent } from './support/content-fixture.js'

const config = testConfig('filled')
let out = ''
let result: BuildResult

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'web-abroad-fa-'))
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-abroad-fa-conf-')), 'filled'),
    outDir: out,
    states: false,
    contentDir: REAL_CONTENT,
    images: () => [],
  })
}, 300_000)

const html = (path: string) => readFileSync(join(out, 'public', path, 'index.html'), 'utf8')
/** The page without its country and country-code lists, where Tajikistan stays. */
const outsideLists = (page: string) => page.replace(/<option\b[^>]*>[^<]*(?:<\/option>)?/g, '')

/** Everything BA-121 refuses, by name. */
function mentions(page: string): string[] {
  const text = outsideLists(page)
  const { place, address, phone, map, days } = config.dushanbe
  const refused: [string, boolean][] = [
    ['Tajikistan', /تاجیکستان|tajikistan|Тоҷикистон/i.test(text)],
    ['Dushanbe', /dushanbe|душанбе/i.test(text)],
    ['the city in Persian', /(?:در|به|شهر) دوشنبه(?!\s*(?:و|تا|،|ها))/.test(text)],
    ['the place', ALL_LANGS.some((l) => text.includes(place?.[l] ?? '\0'))],
    ['the address', ALL_LANGS.some((l) => text.includes(address[l]))],
    ['the days there', ALL_LANGS.some((l) => text.includes(days?.[l] ?? '\0'))],
    ['the map', text.includes(map)],
    [
      'the number',
      text
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/[\s()-]/g, '')
        .includes(phone.replace('+992', '')),
    ],
    ['his name in Tajik letters', text.includes(config.doctor.name.tg)],
  ]
  return refused.filter(([, found]) => found).map(([name]) => name)
}

describe('cr-11-T85: the Persian page for patients abroad (BA-121, MK-76, DS-139)', () => {
  it('its whole HTML, head and structured data included, says nothing of Dushanbe or Tajikistan outside the country lists', () => {
    const page = html(paths.abroad('fa'))
    expect(mentions(page)).toEqual([])
    // The lists keep the country (a patient there can still write).
    expect(page).toMatch(/<option[^>]*>[^<]*تاجیکستان/)
  })

  it('the check finds the section where there is one (it can fail)', () => {
    expect(mentions(html(paths.abroad('en')))).toEqual(
      expect.arrayContaining(['Tajikistan', 'Dushanbe', 'the place', 'the number', 'the map']),
    )
    expect(mentions('<p>دکتر در دوشنبه هم بیماران را می‌بیند.</p>')).toEqual([
      'the city in Persian',
    ])
  })

  it('its title is the one of MK-76, in the sharing tags too', () => {
    const title = 'بیماران خارج از ایران: معاینه و جراحی چشم در تهران'
    const page = html(paths.abroad('fa'))
    expect(/<title>([^<]*)<\/title>/.exec(page)?.[1]).toContain(title)
    expect(/<meta property="og:title" content="([^"]*)"/.exec(page)?.[1]).toContain(title)
  })

  it('its headings run in order, none empty, and the hours follow the ways to reach the office', () => {
    const main = html(paths.abroad('fa')).split('<main')[1]?.split('</main>')[0] ?? ''
    const heads = [...main.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({
      level: Number(m[1]),
      text: (m[2] ?? '').replace(/<[^>]+>/g, '').trim(),
    }))
    expect(heads[0]?.level).toBe(1)
    for (const [i, h] of heads.entries()) {
      expect(h.text, String(i)).not.toBe('')
      if (i > 0) expect(h.level).toBeLessThanOrEqual((heads[i - 1]?.level ?? 0) + 1)
    }
    const at = (id: string) => main.indexOf(`id="${id}"`)
    expect(at('contact')).toBeGreaterThan(-1)
    expect(/<h2 id="([^"]+)"/.exec(main.slice(at('contact')))?.[1]).toBe('hours')
  })

  it('no Persian page links to a Dushanbe section', () => {
    const own = result.manifest.pages.filter(
      (p) => p.path.endsWith('/') && !/^\/(?:en|ar|tg)\//.test(p.path),
    )
    expect(own.length).toBeGreaterThan(20)
    for (const p of own) expect(html(p.path), p.path).not.toContain('#dushanbe')
  })

  it('Persian has no words about Dushanbe in its dictionary', () => {
    expect(ALL_LANGS.filter(tellsOfDushanbe)).toEqual(['en', 'ar', 'tg'])
    expect(JSON.stringify(dict('fa'))).not.toMatch(/dushanbe|تاجیکستان/i)
  })
})

describe('cr-11-T85: the guard of the Persian content files', () => {
  const refusal = (lang: 'fa' | 'en', file: string, text: string): string => {
    const dir = fixtureContent(join(mkdtempSync(join(tmpdir(), 'web-abroad-fa-set-')), 'content'))
    appendFileSync(join(dir, lang, file), `\n${text}\n`)
    try {
      loadContent(dir, config)
    } catch (e) {
      if (e instanceof ContentError) return e.message
      throw e
    }
    return ''
  }

  it.each([
    ['pages/abroad.md', 'نشانی: {{dushanbe_address}}', '{{dushanbe_address}}'],
    ['pages/abroad.md', '## مراجعه {#dushanbe}\n\nمتن.', '{#dushanbe}'],
    ['pages/questions.md', '[مراجعه](/abroad/#dushanbe)', '#dushanbe'],
  ])('fa/%s with "%s" fails the build, and the message names the file', (file, text, found) => {
    const message = refusal('fa', file, text)
    expect(message).toContain(`fa/${file}: line `)
    expect(message).toContain(found)
    expect(message).toContain('BA-121')
  })

  it('English keeps both', () => {
    expect(refusal('en', 'pages/abroad.md', '{{dushanbe_address}}')).toBe('')
  })
})
