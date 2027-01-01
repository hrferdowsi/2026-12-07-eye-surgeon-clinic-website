// (cr-8 cycle 14) The web bugs of SIT round 8 that show in the markup, each with the test that
// would have caught it, in Persian and English: test/bugs/<id>.md names the criterion. The
// script's parts are tested in a browser in e2e/cr-8-c14-bugs.spec.ts.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c14-'))
const LANGS = ['fa', 'en'] as const
const pages = new Map<string, string>()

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
  const renderer = createRenderer(outDir)
  const config = testConfig('sample')
  for (const lang of LANGS) {
    for (const s of galleryStates(config)) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  }
}, 300_000)

const page = (lang: 'fa' | 'en', id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
}

describe('bugs cr-8-sit5-accessibility-3, -mobile-3: the day list names its dated address', () => {
  it('the day bar carries the address a row action redirects to, so forms.js stays on the page', () => {
    for (const lang of LANGS) {
      const m = /data-page-path="([^"]+)"/.exec(page(lang, 'portal-staff-visits-saved'))
      expect(m?.[1]).toMatch(/\/staff\/day\/\d{4}-\d{2}-\d{2}\/$/)
    }
    const js = readFileSync(join(import.meta.dirname, '../src/scripts/forms.js'), 'utf8')
    expect(js).toContain('[data-page-path=')
  })
})
