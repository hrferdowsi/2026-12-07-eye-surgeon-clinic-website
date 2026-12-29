// cr-11-T83 (MK-81): the office days on every page of the build and every state the server draws,
// and in the calendar file.
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { fixtureTicket, galleryStates } from '../src/fixtures/states.js'
import { visitIcs } from '../src/ics.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const config = testConfig('sample')
/** The words of a page, tags out, a boundary between blocks kept as one space. */
const words = (html: string) =>
  html
    .replace(/<(style|script|svg)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')

/** Every way the office days are wrong in a text of the language (MK-81). */
function wrongDays(text: string, lang: 'ar' | 'tg'): string[] {
  if (lang === 'ar') return text.match(/السبت، الاثن\u064aن.{0,12}/g) ?? []
  return [...text.matchAll(/(.{0,14})([Шш])анбе, душанбе ва чоршанбе/g)]
    .filter(([, before = '', first]) => (first === 'Ш') !== /\.\s*$/.test(before))
    .map((m) => m[0])
}

const texts: [string, 'ar' | 'tg', string][] = []
beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-days-'))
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
  for (const lang of ['ar', 'tg'] as const) {
    const dir = join(outDir, 'public', lang)
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' }))
      if (f.endsWith('.html'))
        texts.push([`${lang}/${f}`, lang, readFileSync(join(dir, f), 'utf8')])
    for (const s of galleryStates(config))
      if (s.coreOnly !== true) texts.push([`${lang} ${s.id}`, lang, s.render(renderer, lang)])
  }
})

describe('cr-11-T83: the office days in Arabic and Tajik', () => {
  it('MK-81: on every built page and every state the server draws', () => {
    let seen = 0
    for (const [name, lang, html] of texts) {
      const text = words(html)
      if (/السبت والاثن\u064aن والأربعاء|анбе, душанбе ва чоршанбе/.test(text)) seen++
      expect(wrongDays(text, lang), name).toEqual([])
      expect(html, name).not.toContain('\u200e')
    }
    expect(seen).toBeGreaterThan(20)
  })

  it('MK-81: the calendar file of a visit has no list of days, and no wrong one', () => {
    for (const lang of ['ar', 'tg'] as const)
      expect(wrongDays(visitIcs(fixtureTicket(config), lang, config, 'x'), lang)).toEqual([])
  })

  it('the check finds the old forms', () => {
    expect(wrongDays('السبت، الاثن\u064aن والأربعاء، من', 'ar')).toHaveLength(1)
    expect(wrongDays('Кабинет: Шанбе, душанбе ва чоршанбе', 'tg')).toHaveLength(1)
    expect(wrongDays('Эрон. шанбе, душанбе ва чоршанбе', 'tg')).toHaveLength(1)
    expect(wrongDays('Эрон. Шанбе, душанбе ва чоршанбе', 'tg')).toEqual([])
  })
})
