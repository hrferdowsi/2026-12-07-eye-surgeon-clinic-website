// W1: the static build skeleton, the stylesheets and the budgets.
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { BudgetError } from '../src/build/budget.js'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { THEATRE } from '../src/images/manifest.js'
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
  it('D1: each page inlines the public stylesheet byte for byte, and the manifest holds its hash', () => {
    for (const path of ['/', '/en/', '/_test/', '/en/_test/']) {
      const html = page(path)
      const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
      expect(css).toBe(result.css.public)
    }
    const hash = createHash('sha256').update(result.css.public).digest('base64')
    expect(result.manifest.csp.styleHashes).toContain(hash)
    expect(result.manifest.csp.styleHashes).toHaveLength(2)
  })

  it('D1: the seen script is inlined on the home pages only and its hash is in the manifest', () => {
    const seen = /<script>([\s\S]*?)<\/script>/.exec(page('/'))?.[1] ?? ''
    expect(seen).toContain('sessionStorage')
    const hash = createHash('sha256').update(seen).digest('base64')
    expect(result.manifest.csp.scriptHashes).toEqual([hash])
    expect(page('/_test/')).not.toContain('<script>')
  })

  it('contract BuildManifest.csp: every hash is the bare base64 SHA-256 the server accepts', () => {
    const hashes = [...result.manifest.csp.styleHashes, ...result.manifest.csp.scriptHashes]
    expect(hashes).toHaveLength(3)
    for (const h of hashes) expect(h).toMatch(/^[A-Za-z0-9+/]{43}=$/)
  })

  it('architecture section 3.5: no inline style or event attribute in any page', () => {
    for (const path of ['/', '/en/', '/_test/', '/en/_test/'])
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
  })

  it('architecture section 3.2: assets are fingerprinted and text files have Brotli and gzip copies', () => {
    const site = result.manifest.assets['site.js'] ?? ''
    expect(site).toMatch(/^\/assets\/site\.[0-9a-f]{10}\.js$/)
    for (const file of [site, '/index.html', '/en/index.html']) {
      expect(existsSync(join(outDir, 'public', `${file}.br`))).toBe(true)
      expect(existsSync(join(outDir, 'public', `${file}.gz`))).toBe(true)
    }
    expect(existsSync(join(outDir, 'site.config.json'))).toBe(true)
  })

  it('contracts BuildManifest: pages, counterparts and the build time are recorded', () => {
    const m = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as unknown
    expect(m).toMatchObject({ version: 1, publicDir: 'public' })
    expect(result.manifest.pages).toContainEqual({
      path: '/',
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
      budgets: { html: 5_000, scripts: 5_000, homeTotal: 200_000 },
    })
    await expect(run).rejects.toThrow(BudgetError)
    await expect(run).rejects.toThrow(/\/: HTML with CSS \d+ B over 5000 B/)
  })

  // T6: the real content set, as it is in product/content, with the real photographs.
  it('T6: the real content set in product/content loads, builds and keeps every page in budget', async () => {
    const real = await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir: tmp(),
      contentDir: REAL_CONTENT,
    })
    expect(real.manifest.pages.length).toBeGreaterThan(result.manifest.pages.length)
    for (const w of real.weights) expect(w.html).toBeLessThanOrEqual(25_000)
  }, 120_000)
})
