// W12: the built page for patients abroad (R15, R15a) and the built error pages (state 13).
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { countryCodes } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { formatPhoneIntl } from '../src/format.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-abroad-'))
const VARIANTS = ['sample', 'emailWay', 'abroadOff'] as const
const builds = {} as Record<(typeof VARIANTS)[number], { dir: string; result: BuildResult }>

beforeAll(async () => {
  const contentDir = fixtureContent(join(tmp(), 'content'))
  for (const variant of VARIANTS) {
    const dir = tmp()
    const result = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), variant),
      outDir: dir,
      states: false,
      contentDir,
      images: () => [THEATRE],
    })
    builds[variant] = { dir, result }
  }
  // Three whole builds: the 60 s default timed out in CI (develop 9aa3719), as for the other
  // files that build the site.
}, 300_000)

const page = (variant: (typeof VARIANTS)[number], path: string) =>
  readFileSync(join(builds[variant].dir, 'public', path, 'index.html'), 'utf8')
/** The list of the country the visitor lives in; the phone field has a list of its own. */
const homeList = (html: string) => /<select[^>]*name="country".*?<\/select>/s.exec(html)?.[0] ?? ''
const options = (html: string) =>
  [...homeList(html).matchAll(/<option value="([^"]*)"/g)].map((m) => m[1])

it('cr-11-T148: a build that asks for no states writes and names none', () => {
  // The build of every state has its own check (cr-11-states.test.ts).
  expect(existsSync(join(builds.sample.dir, 'public', '_state'))).toBe(false)
  expect(builds.sample.result.manifest.states).toEqual({ fa: [], en: [], ar: [], tg: [] })
})

describe('the page for patients abroad', () => {
  it('R15: by default the form has no email field and no choice of way', () => {
    for (const path of ['/abroad/', '/en/abroad/']) {
      const html = page('sample', path)
      expect(html).toContain('data-form-region="abroad"')
      expect(html).not.toContain('name="email"')
      expect(html).not.toContain('name="via"')
      expect(html).toMatch(/<input type="hidden" name="form_token" value=""\/>/)
    }
    expect(page('sample', '/en/abroad/')).toContain(
      'The office reaches you by a phone call to this number.',
    )
  })

  it('R15: with email configured as a way, the choice of way and the email field appear', () => {
    const html = page('emailWay', '/en/abroad/')
    expect(html).toContain('name="email"')
    expect(html.match(/name="via"/g)).toHaveLength(2)
  })

  it('R15a: switched off, no form is served and no text says details can be sent', () => {
    for (const lang of ['fa', 'en'] as const) {
      const path = lang === 'en' ? '/en/' : '/'
      const html = page('abroadOff', `${path}abroad/`)
      expect(html).not.toContain('<form')
      expect(html).not.toContain('forms.')
      // (cr-4-T14) The form's lead says to write here; only where the form is served.
      const t = lang === 'en' ? 'write here' : 'از اینجا بنویسید'
      expect(html).not.toContain(t)
      expect(page('abroadOff', `/${lang}/`)).not.toContain(t)
    }
    const renderer = createRenderer(builds.abroadOff.dir)
    const booking = renderer.booking(
      {
        mode: 'request_first',
        requestFirstCause: 'none_free',
        nextFree: null,
        weeks: [],
        booking: {
          token: '',
          values: {},
          errors: [],
          problem: null,
          nearest: [],
          earlierViewKey: null,
        },
        request: { token: '', values: {}, errors: [], problem: null },
      },
      'en',
    )
    expect(booking).not.toContain('write here')
  })

  it('R15: the office number is in international form on both languages’ pages', () => {
    const phone = testConfig('sample').office.phone
    expect(page('sample', '/en/abroad/')).toContain(
      `<bdi dir="ltr">${formatPhoneIntl(phone, 'en')}</bdi>`,
    )
    expect(page('sample', '/abroad/')).toContain(
      `<bdi dir="ltr">${formatPhoneIntl(phone, 'fa')}</bdi>`,
    )
    expect(formatPhoneIntl(phone, 'fa').startsWith('+۹۸')).toBe(true)
  })

  it('R15, cr-1-8: the page names one office number, the configured one', () => {
    const phone = testConfig('sample').office.phone
    for (const path of ['/abroad/', '/en/abroad/'])
      expect(
        new Set([...page('sample', path).matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1])),
      ).toEqual(new Set([phone]))
  })

  it('cr-1-5, DS-12: Reaching the office links to the office page and no longer holds the location line', () => {
    const office = testConfig('sample').office
    for (const [path, lang, heading, link] of [
      ['/abroad/', 'fa', 'رسیدن به مطب', '/office/'],
      ['/en/abroad/', 'en', 'Reaching the office', '/en/office/'],
    ] as const) {
      const html = page('sample', path)
      expect(html).toContain(`<h2 id="reach">${heading}</h2><p><a href="${link}">`)
      expect(html).not.toContain(office.location_line[lang].slice(0, 20))
    }
  })

  it('DS-12, cr-2-1: the side panel names the city and no street, and has no "own site" sentence', () => {
    for (const [path, lang, city] of [
      ['/abroad/', 'fa', 'تهران'],
      ['/en/abroad/', 'en', 'Tehran, Iran'],
    ] as const) {
      const html = page('sample', path)
      const aside = html.slice(html.indexOf('<aside class="aside'), html.indexOf('</aside>'))
      expect(aside).toContain(`</svg><span>${city}</span></li>`)
      expect(aside).not.toMatch(/شریعتی|زیبا|Shariati|Ziba/)
      expect(html.replace(/&#x27;/g, "'"), lang).not.toMatch(/این سایتِ مطب|doctor's own site/)
    }
  })

  it('openapi AbroadForm: every country option is in countryCodes(config), every code is offered, other last', () => {
    for (const variant of ['sample', 'emailWay'] as const) {
      const codes = countryCodes(testConfig(variant))
      for (const path of ['/abroad/', '/en/abroad/']) {
        const offered = options(page(variant, path)).filter((v) => v !== '')
        expect(offered.at(-1)).toBe('other')
        expect(offered.slice(0, -1).sort()).toEqual([...codes].sort())
      }
    }
  })

  it('openapi AbroadForm: a configured removal is absent', () => {
    const config = testConfig('sample')
    const removed = config.abroad.removed_countries
    const offered = options(page('sample', '/en/abroad/'))
    for (const code of removed) expect(offered).not.toContain(code)
    expect(countryCodes(config).length).toBeGreaterThan(100)
  })

  it('S6: countries are named in the page’s language and sorted by that name', () => {
    const names = [
      ...homeList(page('sample', '/en/abroad/')).matchAll(
        /<option value="[A-Z]{2}"[^>]*>([^<]*)</g,
      ),
    ].map((m) => m[1] ?? '')
    expect(names).toContain('Germany')
    expect([...names].sort((a, b) => new Intl.Collator('en').compare(a, b))).toEqual(names)
    expect(page('sample', '/abroad/')).toContain('>آلمان<')
  })
})

describe('the built error pages', () => {
  it('state 13, contract BuildManifest: errorPages point to four existing files in both languages', () => {
    const { manifest } = builds.sample.result
    const files = [manifest.errorPages.fa, manifest.errorPages.en].flatMap((e) => [
      e.notFound,
      e.fault,
    ])
    expect(files).toEqual([
      'public/404.html',
      'public/500.html',
      'public/en/404.html',
      'public/en/500.html',
    ])
    for (const f of files) {
      expect(existsSync(join(builds.sample.dir, f)), f).toBe(true)
      expect(existsSync(join(builds.sample.dir, `${f}.br`)), f).toBe(true)
    }
    const read = (f: string) => readFileSync(join(builds.sample.dir, f), 'utf8')
    expect(read('public/404.html')).toContain('این صفحه پیدا نشد')
    expect(read('public/en/404.html')).toContain('This page was not found')
    expect(read('public/500.html')).toContain(
      'مشکلی پیش آمد. چند دقیقهٔ دیگر دوباره تلاش کنید، یا با مطب تماس بگیرید.',
    )
    expect(read('public/en/500.html')).toContain('<html lang="en" dir="ltr">')
  })
})
