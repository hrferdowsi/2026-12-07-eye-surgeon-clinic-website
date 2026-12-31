// (cr-11, sit round 4) Bugs of the patient's pages, in the markup of the gallery states.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const tmp = mkdtempSync(join(tmpdir(), 'web-sit4-fd2-'))
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = join(tmp, 'out')
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(join(tmp, 'config'), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp, 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStates())
      if (s.id.startsWith('portal-patient-'))
        pages.set(`${lang}/${s.id.slice('portal-patient-'.length)}`, s.render(renderer, lang))
}, 300_000)
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true })
})

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}

describe('bug cr-11-sit4-functional-2-02 (R20d, BA-99): the optometrist has no time', () => {
  it('the fact, the number and the call request with the optometrist chosen, and no time', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-routine-phone')
      expect(m).toContain(dict(lang).cant.portalOptometrist ?? dict(lang).cant.optometrist)
      expect(m).toMatch(/href="tel:\+98/)
      expect(m.match(/href="[^"]*\/request\/[^"]*"/g)).toEqual([
        `href="${paths.request(lang)}optometrist/"`,
      ])
      expect(m).not.toContain('name="slot"')
      expect(m).toMatch(/<input type="radio" name="whom" checked="" value="optometrist"/)
    }
  })
  it('call requests off: the number alone', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-routine-none')
      expect(m).toContain(dict(lang).cant.portalOptometristOnly ?? dict(lang).cant.optometristOnly)
      expect(m).toMatch(/href="tel:\+98/)
      expect(m).not.toContain('/request/')
    }
  })
})
