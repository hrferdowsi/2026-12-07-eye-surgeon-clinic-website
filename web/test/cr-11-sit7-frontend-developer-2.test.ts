// Bugs cr-11-sit7-accessibility-2 and -2-2: what takes the focus without the script (`autofocus`) is
// what the scripts would give it to, on every page of the gallery, so with the script nothing changes.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-sit7-fe2-'))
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
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of [...portalStates(), ...galleryStates(config)])
      pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
})

/** The opening tags of the page itself, without what waits in a template. */
const tags = (html: string) =>
  html
    .slice(html.indexOf('<body'))
    .replace(/<(template|script)\b[\s\S]*?<\/\1>/g, '')
    .match(/<[a-z][^>]*>/g) ?? []
const auto = (tag: string) => /\sautofocus=""/i.test(tag)

it('what has autofocus is the first thing the scripts would focus', () => {
  let seen = 0
  for (const [key, html] of pages) {
    const all = tags(html)
    const first = all.find(auto)
    // (a confirmation's heading has no mark: it has always been focused by the browser alone)
    if (!first?.includes('data-focus')) continue
    seen++
    const target =
      all.find((t) => t.includes('data-focus="field"')) ?? all.find((t) => t.includes('data-focus'))
    expect(first, key).toBe(target)
  }
  expect(seen).toBeGreaterThan(20)
})

it('every error summary of the public, patient and account pages has it, or leaves it to one before', () => {
  let seen = 0
  for (const lang of LANGS)
    for (const s of [...portalStates(), ...galleryStates(testConfig('sample'))]) {
      const all = tags(pages.get(`${lang}/${s.id}`) ?? '')
      if (!all.some((t) => /class="errsum[ "]/.test(t))) continue
      seen++
      expect(all.some(auto), `${lang}/${s.id}`).toBe(true)
    }
  expect(seen).toBeGreaterThan(20)
})

const LOOK_UPS = [
  'record-link-login-empty',
  'record-link-login-choose',
  'record-link-login-invalid',
  'message-new-choose',
]

// (cycle 15) The staff pages: the summary, a refusal's message, or the field of a form without a
// summary (DS-169).
it('every refused form of the staff pages has it, on what the script would choose', () => {
  let summaries = 0
  let fields = 0
  const without: string[] = []
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang)) {
      const key = `${lang}/${s.id}`
      const all = tags(pages.get(key) ?? '')
      if (all.some((t) => t.includes('data-focus="field"'))) fields++
      else if (all.some((t) => t.includes('data-focus="summary"'))) summaries++
      else continue
      if (!all.some(auto)) without.push(key)
    }
  // The look-up's own field (components/combo.tsx) still gets it from the script only: change
  // request c15-frontend-developer-2-look-up-focus.
  expect(without).toEqual(LANGS.flatMap((lang) => LOOK_UPS.map((id) => `${lang}/${id}`)))
  expect(summaries).toBeGreaterThan(20)
  expect(fields).toBeGreaterThan(10)
})
