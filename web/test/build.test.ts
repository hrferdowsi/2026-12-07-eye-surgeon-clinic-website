// W1: the static build skeleton, the stylesheets and the budgets.
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { ALL_LANGS } from '@clinic/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUDGETS, BudgetError } from '../src/build/budget.js'
import { buildIdOf, buildSite, type BuildResult } from '../src/build/build.js'
import { seenScript, serviceWorker } from '../src/build/scripts.js'
import { CLIFF, THEATRE } from '../src/images/manifest.js'
import { PAGE_FONTS } from '../src/styles/fonts.js'
import { fixtureContent, REAL_CONTENT } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-build-'))
// Only the small print goes through the pipeline here: the shell, not the photographs, is under test.
const images = () => [THEATRE]

let outDir: string
let result: BuildResult

beforeAll(async () => {
  outDir = tmp()
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    testPages: true,
    images,
  })
})

const page = (path: string) => readFileSync(join(outDir, 'public', path, 'index.html'), 'utf8')

describe('static build', () => {
  it('D1: each page inlines its group’s stylesheet byte for byte, and the manifest holds its hash', () => {
    for (const path of ['/fa/', '/en/', '/_test/', '/en/_test/']) {
      const html = page(path)
      const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
      expect(css).toBe(result.css.reading)
    }
    const hash = createHash('sha256').update(result.css.reading).digest('base64')
    expect(result.manifest.csp.styleHashes).toContain(hash)
    // (cr-11) public, staff, portal, and the built pages without and with a form
    expect(result.manifest.csp.styleHashes).toHaveLength(new Set(Object.values(result.css)).size)
  })

  it('D1: the seen script is inlined on the home pages only and its hash is in the manifest', () => {
    const seen = /<script>([\s\S]*?)<\/script>/.exec(page('/fa/'))?.[1] ?? ''
    expect(seen).toContain('sessionStorage')
    const hash = createHash('sha256').update(seen).digest('base64')
    expect(result.manifest.csp.scriptHashes).toEqual([hash])
    expect(page('/_test/')).not.toContain('<script>')
  })

  it('contract BuildManifest.csp: every hash is the bare base64 SHA-256 the server accepts', () => {
    const hashes = [...result.manifest.csp.styleHashes, ...result.manifest.csp.scriptHashes]
    expect(hashes).toHaveLength(new Set(Object.values(result.css)).size + 1)
    for (const h of hashes) expect(h).toMatch(/^[A-Za-z0-9+/]{43}=$/)
  })

  it('architecture section 3.5: no inline style or event attribute in any page', () => {
    for (const path of ['/fa/', '/en/', '/_test/', '/en/_test/'])
      expect(page(path)).not.toMatch(/<[a-zA-Z][^>]*?\s(?:style|on[a-z]+)\s*=/)
  })

  it('standards section 9: the web font faces name our file only; only fallback faces use local()', () => {
    const faces = result.css.public.match(/@font-face\{[^}]*\}/g) ?? []
    const own = faces.filter((f) => /font-family:"(Vazirmatn|Atkinson Hyperlegible Next)"/.test(f))
    expect(own).toHaveLength(2)
    for (const face of own) {
      expect(face).toMatch(/src:url\("\/assets\/[a-z-]+\.[0-9a-f]{10}\.woff2"\)/)
      expect(face).not.toContain('local(')
    }
    const fallbacks = faces.filter((f) => f.includes('fallback'))
    expect(fallbacks.length).toBeGreaterThanOrEqual(4)
    for (const face of fallbacks) expect(face).toMatch(/size-adjust:[\d.]+%;ascent-override/)
    // (cr-11-T18) every family has one on Linux and on Android, and the page's stack names it
    for (const family of ['Vazirmatn', 'Atkinson', 'Noto'])
      for (const local of ['Liberation Sans', 'Roboto'])
        expect(
          fallbacks.some((f) => {
            const name = /font-family:"([^"]+)"/.exec(f)?.[1] ?? ''
            return (
              name.startsWith(`${family} fallback`) &&
              f.includes(`local("${local}")`) &&
              result.css.public.split(name).length > 3
            )
          }),
          `${family}: ${local}`,
        ).toBe(true)
  })

  it('architecture section 3.2: assets are fingerprinted and text files have Brotli and gzip copies', () => {
    const site = result.manifest.assets['site.js'] ?? ''
    expect(site).toMatch(/^\/assets\/site\.[0-9a-f]{10}\.js$/)
    for (const file of [site, '/fa/index.html', '/en/index.html']) {
      expect(existsSync(join(outDir, 'public', `${file}.br`))).toBe(true)
      expect(existsSync(join(outDir, 'public', `${file}.gz`))).toBe(true)
    }
    expect(existsSync(join(outDir, 'site.config.json'))).toBe(true)
  })

  it('contracts BuildManifest: pages, counterparts and the build time are recorded', () => {
    const m = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as unknown
    expect(m).toMatchObject({ version: 1, publicDir: 'public' })
    expect(result.manifest.pages).toContainEqual({
      path: '/fa/',
      lang: 'fa',
      type: 'home',
      counterpart: '/en/',
    })
    expect(result.manifest.builtAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
  })

  it('standards section 10: the build reports the shell page and every page within budget', () => {
    expect(result.shell.fa).toBeGreaterThan(1000)
    expect(result.shell.en).toBeGreaterThan(1000)
    expect(result.report).toContain('shell page')
    for (const w of result.weights) expect(w.html).toBeLessThanOrEqual(25_000)
  })

  it('standards section 10: the build fails when a page is over its budget', async () => {
    const run = buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir: tmp(),
      contentDir: fixtureContent(join(tmp(), 'content')),
      images,
      budgets: { ...BUDGETS, html: 5_000 },
    })
    await expect(run).rejects.toThrow(BudgetError)
    await expect(run).rejects.toThrow(/\/fa\/: HTML with CSS \d+ B over 5000 B/)
  })

  it('MK-83, D63: the build fails, naming the page, for a drawing over its bytes or a page over its own', async () => {
    const run = buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir: tmp(),
      contentDir: fixtureContent(join(tmp(), 'content')),
      images,
      states: false,
      decor: { drawing: 100, page: 900 },
    })
    await expect(run).rejects.toThrow(BudgetError)
    await expect(run).rejects.toThrow(/\/fa\/: drawings \d+ \+ \d+ = \d+ bytes \(100 each/)
  })

  // T6: the real content set, as it is in product/content, with the real photographs.
  it('T6: the real content set in product/content loads, builds and keeps every page in budget', async () => {
    const real = await buildReal()
    expect(real.result.manifest.pages.length).toBeGreaterThan(result.manifest.pages.length)
    for (const w of real.result.weights) expect(w.html).toBeLessThanOrEqual(25_000)
  }, 300_000)

  // cr-1-T3 criterion 1, cr-1-T4 criterion 2: facts the doctor withdrew are on no built page, in
  // no structured data and in no other text file of the real build.
  it('cr-1-3, cr-1-4, cr-1-5, cr-1-8, cr-1-9, cr-1-11, MK-30: no built file holds a retired fact or a retired alt text', async () => {
    const real = await buildReal()
    const files = textFiles(real.outDir)
    expect(files.filter((f) => f.endsWith('.html')).length).toBeGreaterThan(40)
    const hits = files.flatMap((f) => {
      const text = readFileSync(f, 'utf8')
      return RETIRED.filter((r) => r.test(text)).map((r) => `${f}: ${String(r)}`)
    })
    expect(hits).toEqual([])
  }, 300_000)

  // (cr-11-T57; cr-11-33; marketing plan T8, MK-61) The user brought the station back in two places:
  // "Getting here" and the drawn map. No other page names it.
  it('MK-61: the metro is named on the office pages and on no other built page', async () => {
    const real = await buildReal()
    const named = textFiles(real.outDir)
      .filter((f) => f.endsWith('.html') && !f.includes('_gallery'))
      .filter((f) =>
        /مترو|metro|метро/i.test(
          readFileSync(f, 'utf8')
            .replace(/<style\b[\s\S]*?<\/style>/g, '')
            .replace(/ class="[^"]*"/g, ''),
        ),
      )
      .map((f) => normalPath(f.slice(real.outDir.length).replace(/^\/public/, '')))
    expect([...new Set(named)].sort()).toEqual([
      '/ar/office/index.html',
      '/en/office/index.html',
      '/office/index.html',
      '/tg/office/index.html',
    ])
  }, 300_000)

  // cr-1-T6 criterion 3 (standards section 13a): no claim, reviewer, offer or price markup.
  // (cr-11-T51, MK-63) `FAQPage` on the two pages of practical questions, and on no other.
  it('seo-3, MK-63: no JSON-LD on any built page holds author, reviewedBy, AggregateRating, Review, Offer, Product or price, and FAQPage is on practical questions only', async () => {
    const real = await buildReal()
    const pages = textFiles(real.outDir).filter((f) => f.endsWith('.html'))
    let blocks = 0
    const hits = pages.flatMap((f) =>
      jsonLdBlocks(readFileSync(f, 'utf8')).flatMap((block) => {
        blocks++
        return forbiddenIn(block).map((k) => `${f}: ${k}`)
      }),
    )
    expect(blocks).toBeGreaterThan(40)
    const under = join(real.outDir, 'public')
    expect([...new Set(hits.map((h) => normalPath(h.replace(under, ''))))].sort()).toEqual([
      '/en/questions/index.html: FAQPage',
      '/questions/index.html: FAQPage',
    ])
  }, 300_000)

  it('the forbidden-markup check can fail: it finds each key and type in a block that holds them', () => {
    const block = JSON.stringify({
      '@graph': [
        { '@type': 'FAQPage', author: 'x', reviewedBy: 'x' },
        { '@type': ['AggregateRating'] },
        { '@type': 'Review' },
        { offers: { '@type': 'Offer', price: '1' } },
        { '@type': 'Product' },
      ],
    })
    expect(forbiddenIn(block).sort()).toEqual([...FORBIDDEN].sort())
  })

  it('the retired-fact check can fail: it finds each fact in a page that holds them', () => {
    const page = RETIRED_TEXT.join(' ')
    expect(RETIRED.filter((r) => !r.test(page))).toEqual([])
  })
})

/** What cr-1 removed: the second phone, the building's name, the old Persian map
 *  label, the before-you-travel section and the old Persian role (changes/cr-1/request.md); the
 *  earlier theatre print's alternative text (cr-5, content/messages.md); and the cr-5 captions of
 *  the examination photograph (cr-6, content/messages.md). Each
 *  is written in two pieces, so a search of the repository for the old facts finds none here. */
const RETIRED_TEXT = [
  ['90124', '05399'],
  ['۰۹۰۱ ۲۴۰', ' ۵۳۹۹'],
  ['ساختمان پزشکان', ' مینا'],
  ['Mina Medical', ' Building'],
  ['نزدیک', ' ایستگاه'],
  ['گوگل', ' مپس'],
  ['پیش از', ' سفر'],
  ['Before you', ' travel'],
  ['جراح و', ' متخصص چشم'],
  // cr-5-T2 (MK-30): the earlier print's alternative text in four languages, retired with it.
  ['با لباس و ماسک', ' جراحی، هنگام عمل'],
  ['in surgical gown', ' and mask, operating'],
  // The Arabic one with U+0643 and U+064A escaped: the R2 scan reads this file as Persian.
  ['بثوب الجراحة', ' وال\u0643مامة، أثناء عمل\u064Aة'],
  ['бо либос ва ниқоби', ' ҷарроҳӣ, ҳангоми ҷарроҳӣ'],
  // cr-6-T2 (DS-46 amended): the cr-5 captions of the examination photograph, retired as whole
  // captions (the cr-6 words begin with them). The Arabic one with U+064A escaped, as above.
  ['<figcaption>معاینهٔ', ' چشم</figcaption>'],
  ['<figcaption>An eye', ' examination</figcaption>'],
  ['<figcaption>فحص', ' الع\u064Aن</figcaption>'],
  ['<figcaption>Муоинаи', ' чашм</figcaption>'],
].map((parts) => parts.join(''))
const RETIRED = RETIRED_TEXT.map((text) => new RegExp(text, /[a-z]/i.test(text) ? 'i' : ''))

const FORBIDDEN = [
  'author',
  'reviewedBy',
  'FAQPage',
  'AggregateRating',
  'Review',
  'Offer',
  'Product',
  'price',
] as const

/** (cr-11-T122) A page of a switched-off state is the page of the same path. */
const normalPath = (path: string): string => path.replace(/^\/_state\/[abc]+/, '')

/** The JSON-LD blocks of a page, parsed. */
function jsonLdBlocks(html: string): unknown[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1] ?? '') as unknown,
  )
}

/** The forbidden keys (any depth) and `@type`s in one parsed block. */
function forbiddenIn(block: unknown): string[] {
  const found = new Set<string>()
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(visit)
    else if (typeof v === 'object' && v !== null)
      for (const [k, x] of Object.entries(v)) {
        if ((FORBIDDEN as readonly string[]).includes(k)) found.add(k)
        if (k === '@type')
          for (const t of [x].flat())
            if (typeof t === 'string' && (FORBIDDEN as readonly string[]).includes(t)) found.add(t)
        visit(x)
      }
  }
  visit(typeof block === 'string' ? (JSON.parse(block) as unknown) : block)
  return [...found]
}

let realBuild: Promise<{ outDir: string; result: BuildResult }> | undefined
/** The real content set built once for the tests that need it. */
function buildReal(): Promise<{ outDir: string; result: BuildResult }> {
  realBuild ??= (async () => {
    const dir = tmp()
    const built = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir: dir,
      contentDir: REAL_CONTENT,
    })
    return { outDir: dir, result: built }
  })()
  return realBuild
}

/** Every text file the build wrote (not the compressed copies, pictures or fonts). */
/** The settings the build wrote into sw.js. */
function workerSettings(dir: string): {
  id: string
  kill: boolean
  assets: string
  pages: string[]
  fresh: string[]
} {
  const js = readFileSync(join(dir, 'public', 'sw.js'), 'utf8')
  const json = /\/\*settings\*\/ (\{.*\})/.exec(js)?.[1] ?? 'null'
  return JSON.parse(json) as ReturnType<typeof workerSettings>
}

describe('(cr-4-T7, cr-4-T8) the inlined first-language script and the service worker', () => {
  it('cr-11-T118: the four homes inline the same seen script and preload their fonts; there is no file at `/`, and the manifest names the four that answer there', () => {
    for (const lang of ALL_LANGS) {
      const html = page(`/${lang}/`)
      expect(/<script>([\s\S]*?)<\/script>/.exec(html)?.[1], lang).toBe(seenScript())
      expect(html.match(/<link rel="preload" as="font"/g), lang).toHaveLength(
        PAGE_FONTS[lang].length,
      )
      const file = result.manifest.homes?.[lang] ?? ''
      expect(file).toBe(`public/${lang}/index.html`)
      expect(readFileSync(join(outDir, file), 'utf8')).toBe(html)
    }
    expect(existsSync(join(outDir, 'public', 'index.html'))).toBe(false)
    // (MK-95) "home" on a page is that language's own home, never the bare `/`
    for (const p of result.manifest.pages) {
      expect(page(p.path), p.path).not.toContain('href="/"')
      if (p.type !== 'test') expect(page(p.path), p.path).toContain(`href="/${p.lang}/"`)
    }
  })

  it('DS-33: the note is in the English, Arabic and Tajik home pages only, with a named close button', () => {
    for (const path of ['/en/', '/ar/', '/tg/']) {
      const html = page(path)
      expect(html, path).toMatch(
        /<p class="langnote" id="langnote" role="status"><span>[^<]+<\/span><button type="button" class="langnote__x" aria-label="[^"]+">/,
      )
    }
    for (const path of ['/fa/', '/en/_test/', '/_test/'])
      expect(page(path), path).not.toContain('id="langnote"')
  })

  it('cr-4-T8, contract /sw.js: sw.js is at the public directory root beside robots.txt, not fingerprinted', () => {
    expect(existsSync(join(outDir, 'public', 'sw.js'))).toBe(true)
    expect(existsSync(join(outDir, 'public', 'robots.txt'))).toBe(true)
    expect(existsSync(join(outDir, 'sw.js'))).toBe(false)
    expect(Object.keys(result.manifest.assets)).not.toContain('sw.js')
  })

  it('two builds of one tree have one id, in whatever order their files were written', async () => {
    // A tree of its own: every step of the build twice, with more than one picture.
    const contentDir = fixtureContent(join(tmp(), 'content'))
    const configPath = writeConfig(tmp(), 'sample')
    const twice = [tmp(), tmp()]
    const built: BuildResult[] = []
    for (const dir of twice)
      built.push(
        await buildSite({
          productRoot: PRODUCT_ROOT,
          configPath,
          outDir: dir,
          contentDir,
          testPages: true,
          states: false,
          images: () => [CLIFF, THEATRE],
        }),
      )
    const [a, b] = twice.map((dir) => workerSettings(dir).id)
    expect(a).toMatch(/^[0-9a-f]{12}$/)
    expect(b).toBe(a)
    // The order the files happen to be written in does not count; a file's content and a page do.
    const assets = built[0]?.manifest.assets ?? {}
    const pages = [{ path: '/fa/', html: '<p>1</p>' }]
    const id = buildIdOf(assets, pages)
    expect(buildIdOf(Object.fromEntries(Object.entries(assets).reverse()), pages)).toBe(id)
    const [name] = Object.keys(assets)
    expect(buildIdOf({ ...assets, [name ?? '']: '/assets/other.js' }, pages)).not.toBe(id)
    expect(buildIdOf(assets, [{ path: '/fa/', html: '<p>2</p>' }])).not.toBe(id)
  }, 300_000)

  it('standards 13c: the allow-list is every public built page in every language, and no patient, staff or preview address', () => {
    const s = workerSettings(outDir)
    const built = result.manifest.pages.filter((p) => p.type !== 'test').map((p) => p.path)
    expect([...s.pages].sort()).toEqual([...built].sort())
    expect(s.fresh).toEqual(['/', '/fa/', '/en/', '/ar/', '/tg/'])
    for (const p of s.pages) {
      expect(p, p).not.toMatch(/booking|request|check|staff|preview|done|visit\.ics|_test/)
      expect(p, p).toMatch(/^\/[a-z0-9/-]*$/)
    }
    expect(s.assets).toBe('/assets/')
    expect(s.kill).toBe(false)
    expect(s.id).toMatch(/^[0-9a-f]{12}$/)
  })

  it('standards 13c: the build refuses an allow-list holding a never-stored address', () => {
    for (const bad of [
      '/booking/',
      '/en/check/',
      '/staff/',
      '/preview/x/',
      '/tg/request/',
      '/en/booking/done/abc/',
    ])
      expect(
        () =>
          serviceWorker({
            buildId: 'x',
            pages: ['/', bad],
            fresh: [],
            assets: '/assets/',
            kill: false,
          }),
        bad,
      ).toThrow(/never-stored/)
  })

  it('SW_KILL: the kill build writes a worker with no pages that deletes its caches and unregisters; the id is a hash of what was built', async () => {
    const killDir = tmp()
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir: killDir,
      contentDir: fixtureContent(join(tmp(), 'content')),
      testPages: true,
      images,
      swKill: true,
    })
    const s = workerSettings(killDir)
    expect(s.kill).toBe(true)
    expect(s.pages).toEqual([])
    // The same input builds the same id; the id is not the time of the build.
    expect(s.id).toBe(workerSettings(outDir).id)
    const js = readFileSync(join(killDir, 'public', 'sw.js'), 'utf8')
    expect(js).toContain('unregister()')
    expect(js).not.toMatch(/importScripts|https?:\/\//)
  })
})

function textFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((f) => join(dir, f))
    .filter((f) => /\.(html|xml|txt|json|css|js|ics|webmanifest|svg)$/.test(f))
}
