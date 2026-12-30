// (cr-11, standards 13h) Each group of public pages is served the rules it can use and no others.
// What must never happen is a page without a rule it needs, so every built page, every public
// state of the gallery and the error pages are read here, with every option of the configuration.
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, readBuiltConfig, type BuildManifest } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import { readScript, seenScript } from '../src/build/scripts.js'
import { galleryStates } from '../src/fixtures/states.js'
import { isCoreLang } from '../src/i18n/langs.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { classesIn, pruneStylesheet } from '../src/styles/prune.js'
import { buildStylesheet } from '../src/styles/stylesheet.js'
import { REAL_CONTENT } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-styles-'))
/** The classes the scripts a page loads put on or take off an element. */
function scripted(html: string): string {
  const files = html.includes('/assets/forms.')
    ? (['site.js', 'forms.js', 'fields.js'] as const)
    : (['site.js'] as const)
  const js = [seenScript(), ...files.map((n) => readScript(n))].join('\n')
  return [...js.matchAll(/(?:classList\.\w+\(|className = )['"]([\w -]+)['"]/g)]
    .map((m) => `<i class="${m[1] ?? ''}">`)
    .join('')
}

describe('cr-11: the rules a page is served', () => {
  let whole = ''
  let result: BuildResult
  const pages = new Map<string, string>()

  beforeAll(async () => {
    for (const variant of ['sample', 'filled'] as const) {
      const outDir = tmp()
      result = await buildSite({
        productRoot: PRODUCT_ROOT,
        configPath: writeConfig(tmp(), variant),
        outDir,
        contentDir: REAL_CONTENT,
        images: () => [THEATRE],
      })
      const { assets } = JSON.parse(
        readFileSync(join(outDir, 'manifest.json'), 'utf8'),
      ) as BuildManifest
      whole = buildStylesheet('public', (name) => assets[name] ?? '')
      const dir = join(outDir, 'public')
      for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' }))
        if (file.endsWith('.html'))
          pages.set(`${variant} ${file}`, readFileSync(join(dir, file), 'utf8'))
      const renderer = createRenderer(outDir)
      for (const s of galleryStates(readBuiltConfig(outDir)))
        for (const lang of ALL_LANGS)
          if (s.coreOnly !== true || isCoreLang(lang))
            pages.set(`${variant} state ${s.id} ${lang}`, s.render(renderer, lang))
    }
  }, 300_000)

  it('no page lacks a rule that could apply to it', () => {
    expect(pages.size).toBeGreaterThan(300)
    for (const [id, html] of pages) {
      const css = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ''
      const used = classesIn([html, scripted(html)], [])
      const has = (name: string) => used.has(name)
      // The page's own rules, taken from what it was served and from the whole: the same.
      const served = new Set(pruneStylesheet(css, has).split('\n'))
      const lost = pruneStylesheet(whole, has)
        .split('\n')
        .filter((line) => !served.has(line))
      expect(lost, id).toEqual([])
    }
  })

  // (bug cr-11-sit2-accessibility-3-2) forms.js puts the server's answer into the page the form was
  // sent from and leaves the answer's own stylesheet behind.
  it('a page with a form has the rules of every answer that is put into it', () => {
    let answers = 0
    const lost = new Set<string>()
    for (const [id, html] of pages) {
      const region = /<form[^>]* data-form-region="abroad"[\s\S]*?<\/form>/.exec(html)?.[0]
      if (!id.includes(' state abroad-') || region === undefined) continue
      answers++
      const used = classesIn([region], [])
      const has = (name: string) => used.has(name)
      const served = new Set(pruneStylesheet(result.css.form, has).split('\n'))
      for (const line of pruneStylesheet(whole, has).split('\n'))
        if (!served.has(line)) lost.add(line)
    }
    expect([...lost]).toEqual([])
    expect(answers).toBeGreaterThan(4)
  })

  it('a reading page is served no form, and a form no home page', () => {
    expect(result.css.reading).not.toMatch(/\.(?:tel3|errsum|choice|ticket)\b/)
    expect(result.css.public).not.toMatch(/\.(?:dush|phead|toc)\b/)
    expect(result.css.form).toContain('.tel3__row')
    expect(result.css.form).not.toMatch(/\.(?:toc|ticket)\b/)
  })

  it('the check can fail: a rule taken away is noticed', () => {
    const has = (name: string) => name === 'a' || name === 'b'
    const css = '.a{color:red}\n.a .c,.b{top:0}\n@media print{.c{top:0}\n.a:not(.c){top:1px}}'
    expect(pruneStylesheet(css, has)).toBe(
      '.a{color:red}\n.b{top:0}\n@media print{.a:not(.c){top:1px}}',
    )
    expect(() => pruneStylesheet('.a{color:red', has)).toThrow('unbalanced')
  })
})
