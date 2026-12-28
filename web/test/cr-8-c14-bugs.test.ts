// (cr-8 cycle 14) The web bugs of SIT round 8 that show in the markup, each with the test that
// would have caught it, in Persian and English: test/bugs/<id>.md names the criterion. The
// script's parts are tested in a browser in e2e/cr-8-c14-bugs.spec.ts.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { formsEn } from '../src/i18n/forms-en.js'
import { formsFa } from '../src/i18n/forms-fa.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c14-'))
const LANGS = ['fa', 'en'] as const
const forms = (lang: 'fa' | 'en') => (lang === 'fa' ? formsFa : formsEn)
const words = (lang: 'fa' | 'en') => {
  const w = forms(lang).cr8
  if (w === undefined) throw new Error('cr8 words')
  return w
}
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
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
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')

describe('bugs cr-8-sit5-accessibility-3, -mobile-3: the day list names its dated address', () => {
  it('the day bar carries the address a row action redirects to, so forms.js stays on the page', () => {
    for (const lang of LANGS) {
      const m = /data-page-path="([^"]+)"/.exec(page(lang, 'portal-staff-visits-saved'))
      expect(m?.[1]).toMatch(/\/staff\/day\/\d{4}-\d{2}-\d{2}\/$/)
    }
    const js = readFileSync(join(import.meta.dirname, '../src/scripts/forms.js'), 'utf8')
    expect(js).toContain('[data-page-path]')
  })
})

describe('bug cr-8-sit8-accessibility-1 (WCAG 3.3.1): state 17 sent without script', () => {
  it('an error summary at the top of the form, role=alert, linking to the notice', () => {
    for (const lang of LANGS)
      for (const id of ['booking-routine-refused', 'booking-routine-refused-phone']) {
        const html = page(lang, id)
        const form = /<form class="booking"[\s\S]*?<\/form>/.exec(html)?.[0] ?? ''
        // The first thing in the form after its hidden inputs is the summary.
        const first = /<form[^>]*>(?:<input type="hidden"[^>]*>)*([\s\S]{0,200})/.exec(form)?.[1]
        expect(first).toMatch(/^<div class="errsum enter" role="alert" tabindex="-1"/)
        expect(form).toContain(`<h2>${words(lang).routineNotBooked}</h2>`)
        expect(form).toContain(`<a href="#routine-notice">${words(lang).routineWhat}</a>`)
        expect(form).toMatch(/id="routine-notice"/)
      }
  })
  it('no such summary when the routine reason is not refused', () => {
    for (const lang of LANGS) expect(page(lang, 'booking-chosen')).not.toContain('#routine-notice"')
  })
})

describe('bug cr-8-sit8-functional-5 (MK-46): /booking/routine/ with no routine hours and nothing free', () => {
  it('the routine-visit line and the office call link come before the "no time free" line and the call-back form', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'booking-routine-none')
      const t = text(html)
      const w = words(lang)
      const line = t.indexOf(w.routineNote)
      expect(line).toBeGreaterThan(-1)
      expect(t.indexOf(w.routinePhone)).toBeGreaterThan(line)
      expect(t.indexOf(forms(lang).booking.noneFreeFirst)).toBeGreaterThan(
        t.indexOf(w.routinePhone),
      )
      const call = html.indexOf('class="notice notice--warn routine"')
      expect(call).toBeGreaterThan(-1)
      expect(html.indexOf('href="tel:', call)).toBeLessThan(html.indexOf('id="request"'))
    }
  })
})

describe('bug cr-8-sit8-mobile-1 (DS-71): the state 17 button carries what was typed with script', () => {
  it('"Choose a time with the optometrist" is marked for forms.js and stays a plain link', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'booking-routine-refused')
      expect(html).toContain(`href="${portalPaths.bookingRoutine(lang)}" data-carry=""`)
    }
  })
})
