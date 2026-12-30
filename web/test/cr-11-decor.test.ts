// (cr-11-T125; brand.md 6, MK-83, DS-154, DS-155, D63) The drawings: their bytes, and the pages that
// have one. The build reads the pages it writes; the pages the server draws are read here.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { checkDecor } from '../src/build/decor-check.js'
import { portalStates } from '../src/fixtures/portal.js'
import { galleryStates } from '../src/fixtures/states.js'
import { isCoreLang } from '../src/i18n/langs.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const pages: { path: string; html: string }[] = []
const DRAWING = /<svg\b[^>]*\sdata-decor\b[^>]*>/g
const drawings = (html: string) => html.match(DRAWING) ?? []
/** Text that does not compress. */
const noise = (n: number) =>
  Array.from({ length: n }, (_, i) => ((i * 7919 * 104729) % 1_000_003).toString(36)).join('')

beforeAll(async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'web-decor-'))
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-decor-')), 'sample'),
    outDir,
    contentDir: fixtureContent(join(outDir, 'content')),
    images: () => [],
    states: false,
  })
  const r = createRenderer(outDir)
  for (const s of galleryStates(testConfig('sample')))
    for (const lang of ALL_LANGS)
      if (s.coreOnly !== true || isCoreLang(lang))
        pages.push({ path: `${s.id} ${lang}`, html: s.render(r, lang) })
  for (const s of portalStates())
    for (const lang of ['fa', 'en'] as const)
      pages.push({ path: `${s.id} ${lang}`, html: s.render(r, lang) })
}, 120_000)

describe('cr-11-T125: the drawings', () => {
  it('MK-83: a drawing over 400 bytes, and drawings over 900 on a page, are named with their page', () => {
    const svg = (n: number) => `<svg class="decor" data-decor=""><path d="${noise(n)}"/></svg>`
    const small = svg(50)
    expect(checkDecor([{ path: '/ok/', html: small }])).toEqual([])
    expect(checkDecor([{ path: '/big/', html: svg(200) }])[0]).toMatch(
      /^\/big\/: drawings \d{3,} = /,
    )
    expect(checkDecor([{ path: '/many/', html: small.repeat(6) }])[0]).toMatch(
      /^\/many\/: drawings (?:\d+ \+ ){5}\d+ = \d+ bytes \(400 each, 900 a page\)$/,
    )
  })

  it('D63: every page the server draws is inside the two limits', () => {
    expect(pages.length).toBeGreaterThan(150)
    expect(checkDecor(pages)).toEqual([])
  })

  it('MK-83, DS-155: at most one on a page, hidden from screen readers, and none on a staff, admin or sign-in page', () => {
    for (const { path, html } of pages) {
      const found = drawings(html)
      expect(found.length, path).toBeLessThanOrEqual(1)
      for (const svg of found) {
        expect(svg, path).toContain('aria-hidden="true"')
        expect(svg, path).toContain('focusable="false"')
      }
      if (/^(?:staff|admin|portal-(?!patient-))/.test(path)) expect(found, path).toEqual([])
    }
  })

  it('DS-154: the leaves stand on the confirmation of a booked visit, not on a cancelled one', () => {
    const of = (id: string) => drawings(pages.find((p) => p.path === `${id} fa`)?.html ?? '').length
    expect(of('ticket')).toBe(1)
    expect(of('ticket-cancelled')).toBe(0)
  })
})
