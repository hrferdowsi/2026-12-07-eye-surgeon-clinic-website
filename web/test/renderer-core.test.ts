// cr-7-T1: the renderer core a Cloudflare Worker imports (`@clinic/web/renderer`). (a) Its compiled
// import graph loads no `node:` module and no build-only package. (b) Given the three build files
// already parsed, it renders the same bytes as createRenderer(outDir), which reads them from disk.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUILT_CONFIG_FILE, parseConfig } from '@clinic/shared/core'
import type { BuildManifest, Lang, Renderer, SiteConfig } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { staffStates } from '../src/fixtures/staff.js'
import { fixtureTicket, galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRendererFrom, parseRenderData, RENDER_DATA_FILE } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const web = fileURLToPath(new URL('../', import.meta.url))
const product = join(web, '..')
const sharedCore = join(product, 'shared', 'dist', 'core.js')

/** The packages a file in web's renderer core may import: React and the node-free shared entry. */
const WEB_PACKAGES = ['react', 'react/jsx-runtime', 'react-dom/server', '@clinic/shared/core']
/** @clinic/shared/core validates the configuration with zod, its only runtime package, which
 *  loads no `node:` module either. */
const SHARED_PACKAGES = ['zod']
const NODE_ONLY = /^(node:|fs$|fs\/|path$|path\/|module$|url$|yaml$|yaml\/)/

/** Every module specifier in a compiled ES module: static imports and re-exports, side-effect
 *  imports and dynamic imports with a literal. */
function specifiers(js: string): string[] {
  const found = [
    ...js.matchAll(/^\s*(?:import|export)\s[^'"]*?\sfrom\s*['"]([^'"]+)['"]/gm),
    ...js.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm),
    ...js.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
  ]
  return found.map((m) => m[1] ?? '')
}

interface Edge {
  from: string
  spec: string
}

/** Walks the graph from `entry`: relative imports followed, `@clinic/shared/core` followed into
 *  shared/dist/core.js, every other bare specifier recorded and not followed. */
function walk(entry: string): { files: string[]; bare: Edge[] } {
  const seen = new Set<string>()
  const bare: Edge[] = []
  const queue = [entry]
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    if (seen.has(file)) continue
    seen.add(file)
    for (const spec of specifiers(readFileSync(file, 'utf8'))) {
      if (spec.startsWith('.')) queue.push(join(dirname(file), spec))
      else {
        bare.push({ from: relative(product, file), spec })
        if (spec === '@clinic/shared/core') queue.push(sharedCore)
      }
    }
  }
  return { files: [...seen], bare }
}

describe('cr-7-T1: the renderer core loads no node: module', () => {
  let graph: { files: string[]; bare: Edge[] }

  beforeAll(() => {
    // The compiled output is what the Worker bundles: build web and, by reference, shared.
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
    const run = spawnSync(process.execPath, [tsc, '-b', 'tsconfig.build.json'], {
      cwd: web,
      encoding: 'utf8',
    })
    expect(run.status, run.stdout + run.stderr).toBe(0)
    graph = walk(join(web, 'dist', 'renderer-core.js'))
  })

  it('the package exports it as @clinic/web/renderer', () => {
    const pkg = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')) as {
      exports: Record<string, { types: string; default: string }>
    }
    expect(pkg.exports['./renderer']).toEqual({
      types: './dist/renderer-core.d.ts',
      default: './dist/renderer-core.js',
    })
  })

  it('walks web and shared: the walk reached the pages, the shell and shared/dist/core.js', () => {
    const rel = graph.files.map((f) => relative(product, f))
    expect(rel).toContain('web/dist/shell.js')
    expect(rel).toContain('web/dist/pages/booking.js')
    expect(rel).toContain('web/dist/render-data.js')
    expect(rel).toContain('shared/dist/core.js')
    expect(rel).toContain('shared/dist/config.js')
    // The Node-only parts of each package are outside the graph (build/seo.js, pure text, is in).
    const nodeOnly =
      /build\/(build|render-data|font-source)\.js$|config-files|release|dist\/renderer\.js$/
    expect(rel.filter((f) => nodeOnly.test(f))).toEqual([])
  })

  it('the walk sees a node: import where there is one: the Node wrapper renderer.js', () => {
    const wrapper = walk(join(web, 'dist', 'renderer.js'))
    expect(wrapper.bare.map((e) => e.spec)).toEqual(
      expect.arrayContaining(['node:fs', 'node:path']),
    )
  })

  it('no file in the graph imports a node: module, fs, path, module, url or yaml', () => {
    expect(graph.bare.filter((e) => NODE_ONLY.test(e.spec))).toEqual([])
  })

  it('web files import only react, react/jsx-runtime, react-dom/server and @clinic/shared/core; shared files only zod', () => {
    const outside = graph.bare.filter((e) =>
      e.from.startsWith('web/')
        ? !WEB_PACKAGES.includes(e.spec)
        : !SHARED_PACKAGES.includes(e.spec),
    )
    expect(outside).toEqual([])
    expect(graph.bare.some((e) => e.spec === '@clinic/shared/core')).toBe(true)
  })
})

describe('cr-7-T1: createRendererFrom renders what createRenderer(outDir) renders', () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-renderer-core-'))
  let fromDisk: Renderer
  let fromParsed: Renderer
  let config: SiteConfig

  beforeAll(async () => {
    const outDir = tmp()
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: writeConfig(tmp(), 'sample'),
      outDir,
      states: false,
      contentDir: fixtureContent(join(tmp(), 'content')),
      images: () => [THEATRE],
    })
    fromDisk = createRenderer(outDir)
    // What the Worker does with the three JSON modules it bundled.
    const json = (name: string): unknown => JSON.parse(readFileSync(join(outDir, name), 'utf8'))
    fromParsed = createRendererFrom({
      manifest: json('manifest.json') as BuildManifest,
      config: parseConfig(json(BUILT_CONFIG_FILE), BUILT_CONFIG_FILE),
      renderData: parseRenderData(json(RENDER_DATA_FILE)),
    })
    config = testConfig('sample')
  })

  const gallery = (id: string) => {
    const s = galleryStates(config).find((x) => x.id === id)
    if (s === undefined) throw new Error(`no state ${id}`)
    return s
  }

  it.each(['fa', 'en'] as const)('the booking page (%s) is byte-identical', (lang: Lang) => {
    const state = gallery('booking')
    const html = state.render(fromParsed, lang)
    expect(html).toMatch(/^<!doctype html>/)
    expect(html).toBe(state.render(fromDisk, lang))
  })

  it('a ticket and its calendar file are byte-identical', () => {
    const ticket = fixtureTicket(config)
    for (const lang of ['fa', 'en'] as const) {
      expect(fromParsed.ticket(ticket, lang)).toBe(fromDisk.ticket(ticket, lang))
      expect(fromParsed.visitIcs(ticket, lang)).toBe(fromDisk.visitIcs(ticket, lang))
    }
  })

  it.each([404, 405] as const)('the %s error page is byte-identical', (status) => {
    for (const lang of ['fa', 'en'] as const)
      expect(fromParsed.error({ status }, lang)).toBe(fromDisk.error({ status }, lang))
  })

  it('the staff day is byte-identical', () => {
    const day = staffStates(config).find((s) => s.id === 'staff-day')
    if (day === undefined) throw new Error('no staff day state')
    expect(day.render(fromParsed)).toBe(day.render(fromDisk))
  })

  it('every gallery state in every language and every staff state is byte-identical', () => {
    let compared = 0
    for (const s of galleryStates(config))
      for (const lang of s.coreOnly === true
        ? (['fa', 'en'] as const)
        : (['fa', 'en', 'ar', 'tg'] as const)) {
        expect(s.render(fromParsed, lang), `${s.id} ${lang}`).toBe(s.render(fromDisk, lang))
        compared++
      }
    for (const s of staffStates(config)) {
      expect(s.render(fromParsed), s.id).toBe(s.render(fromDisk))
      compared++
    }
    expect(compared).toBeGreaterThan(100)
  })

  it('parseRenderData refuses a file this build did not write', () => {
    expect(() => parseRenderData({ version: 2 })).toThrow(
      /web-render\.json: not written by this build/,
    )
    expect(() => parseRenderData(null)).toThrow(/not written by this build/)
  })
})
