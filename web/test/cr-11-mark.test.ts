// (cr-11-T97; BA-132, BA-133, MK-80, MK-82, DS-151, DS-153) The leaves mark and its one switch, on
// and off, in the built files: the header, the three icon files and the pages the server renders.
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, iconFile, ROOT_ICONS } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'
import { writeMarkOffConfig } from './support/mark-off.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-mark-'))
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
/** The beginning of the drawing's leaves, in the header and in the tab icon. */
const DRAWING = /M4 34A31|M1 9A7/
const LINKS = [
  '<link rel="icon" href="/favicon.ico" sizes="48x48"/>',
  '<link rel="icon" href="/favicon.svg" type="image/svg+xml"/>',
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>',
]
const out = { on: '', off: '' }
const file = (which: keyof typeof out, name: string) =>
  readFileSync(join(out[which], 'public', name))
const page = (which: keyof typeof out, path: string) =>
  file(which, join(path, 'index.html')).toString()
const header = (html: string) => html.slice(html.indexOf('<header'), html.indexOf('</header>'))
const iconLinks = (html: string) =>
  [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g)].map((m) => m[0])
/** Every page the server renders, as the gallery has it: booking, sign-in and the portal. */
const rendered = (which: keyof typeof out): string[] => {
  const renderer = createRenderer(out[which])
  const config = testConfig('sample')
  return (['fa', 'en'] as const).flatMap((lang) => [
    ...galleryStates(config).map((s) => s.render(renderer, lang)),
    ...portalStates().map((s) => s.render(renderer, lang)),
    ...portalStaffStates(config, lang).map((s) => s.render(renderer)),
  ])
}

beforeAll(async () => {
  for (const which of ['on', 'off'] as const) {
    out[which] = tmp()
    await buildSite({
      productRoot: PRODUCT_ROOT,
      configPath: which === 'on' ? writeConfig(tmp(), 'sample') : writeMarkOffConfig(tmp()),
      outDir: out[which],
      contentDir: fixtureContent(join(tmp(), 'content')),
      images: () => [THEATRE],
    })
  }
}, 300_000)

describe('the mark switched on (BA-132, MK-80, DS-151)', () => {
  it('one hidden drawing in the header: alone in a named link on the home page, before his name on every other', () => {
    for (const lang of LANGS) {
      const name = testConfig('sample').doctor.name[lang]
      const home = header(page('on', paths.home(lang)))
      expect(home.match(/<svg class="mark" [^>]*aria-hidden="true"/g), lang).toHaveLength(1)
      expect(home, lang).toMatch(
        new RegExp(
          `<a class="brand" href="${paths.home(lang)}" aria-current="page" aria-label="${name}"><svg class="mark"[\\s\\S]*?</svg></a>`,
        ),
      )
      const inner = header(page('on', paths.office(lang)))
      expect(inner, lang).toMatch(
        /<a class="brand" href="[^"]+"><svg class="mark"[\s\S]*?<\/svg><span><b>/,
      )
    }
  })
  it('the old eye is in no page', () => {
    for (const lang of LANGS)
      expect(page('on', paths.home(lang))).not.toMatch(/class="ln"|class="ir"|\.mark \.ln/)
  })
})

describe('the mark switched off by that one value (BA-133, MK-82, DS-153)', () => {
  it('names only: no brand element on the home page, the name with nothing before it on the others', () => {
    for (const lang of LANGS) {
      const home = header(page('off', paths.home(lang)))
      expect(home, lang).not.toContain('brand')
      expect(home, lang).toMatch(/<div class="wrap top__in"><details class="lang"/)
      expect(header(page('off', paths.office(lang))), lang).toMatch(
        /<a class="brand" href="[^"]+"><span><b>/,
      )
    }
  })
  it('no output file and no page the server renders holds the drawing', () => {
    const files = readdirSync(out.off, { recursive: true, withFileTypes: true }).filter((f) =>
      f.isFile(),
    )
    expect(files.length).toBeGreaterThan(40)
    for (const f of files)
      expect(readFileSync(join(f.parentPath, f.name), 'latin1'), f.name).not.toMatch(DRAWING)
    for (const html of rendered('off')) expect(html).not.toMatch(DRAWING)
    // The check can fail: the same files with the switch on hold it.
    expect(page('on', paths.home('fa'))).toMatch(DRAWING)
    expect(file('on', 'favicon.svg').toString()).toMatch(DRAWING)
  })
})

describe('the three icons', () => {
  it('one set or the other at the same three addresses', () => {
    for (const name of ROOT_ICONS) {
      expect(file('on', name).equals(readFileSync(iconFile(true, name))), name).toBe(true)
      expect(file('off', name).equals(readFileSync(iconFile(false, name))), name).toBe(true)
      expect(file('on', name).equals(file('off', name)), name).toBe(false)
    }
  })
  it('the three links, in their order, on every page the server renders too, on and off', () => {
    for (const which of ['on', 'off'] as const) {
      const all = rendered(which)
      expect(all.length).toBeGreaterThan(200)
      for (const html of [page(which, paths.home('fa')), ...all])
        expect(iconLinks(html)).toEqual(LINKS)
    }
  })
  it('no page of the portal has the mark in it', () => {
    const renderer = createRenderer(out.on)
    for (const lang of ['fa', 'en'] as const satisfies readonly Lang[])
      for (const s of portalStaffStates(testConfig('sample'), lang))
        expect(s.render(renderer), s.id).not.toContain('class="mark"')
  })
})
