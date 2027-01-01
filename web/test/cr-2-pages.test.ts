// cr-2-T7: the configured languages line (BA-15, DS-9, MK-13). Built with a changed line, every
// Arabic and Tajik page that shows the office number as text shows the new line and none the old;
// Persian and English pages show neither. The browser test (e2e/cr-2-pages.spec.ts) checks where.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { parse, stringify } from 'yaml'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { THEATRE } from '../src/images/manifest.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-cr2-pages-'))
const OLD = testConfig('sample').office.languages_line
const NEW = { ar: 'سطر لغة تجريبي جديد.', tg: 'Сатри нави санҷишии забон.' }

let outDir: string
let result: BuildResult
beforeAll(async () => {
  const path = writeConfig(tmp(), 'sample')
  const tree = parse(readFileSync(path, 'utf8')) as {
    office: { languages_line: { value: unknown } }
  }
  tree.office.languages_line.value = NEW
  writeFileSync(path, stringify(tree))
  outDir = tmp()
  result = await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: path,
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
}, 300_000)

describe('BA-15, DS-9, MK-13: the languages line comes from the configuration', () => {
  it('a changed line is on every Arabic and Tajik page that shows the number, the old one on none', () => {
    const pages = result.manifest.pages.filter((p) => p.type !== 'test')
    expect(pages.length).toBeGreaterThan(20)
    for (const p of pages) {
      const html = readFileSync(join(outDir, 'public', p.path, 'index.html'), 'utf8')
      for (const lang of ['ar', 'tg'] as const) {
        expect(html.includes(OLD[lang]), p.path).toBe(false)
        const shown = html.includes(NEW[lang])
        expect(shown, p.path).toBe(p.lang === lang && html.includes('href="tel:'))
      }
    }
  })
})
