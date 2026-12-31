// (cr-8 cycle 15) The web bugs of SIT round 9 that show in the markup, and the contract 1.17.0
// web parts, each with the test that would have caught it, in Persian and English:
// test/bugs/<id>.md names the criterion. The script's parts are tested in a browser in
// e2e/cr-8-c15-bugs.spec.ts.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { notesDict } from '../src/i18n/notes.js'
import { patientDict } from '../src/i18n/patient.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c15-'))
const LANGS = ['fa', 'en'] as const
const pages = new Map<string, string>()
const config = testConfig('sample')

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
  for (const lang of LANGS) {
    for (const s of galleryStates(config)) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  }
}, 300_000)

const page = (lang: 'fa' | 'en', id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  const body = html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
  return body.slice(body.indexOf('<main'), body.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
const card = (html: string, id: string) =>
  [...html.matchAll(/<section[^>]*aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)].find(
    (m) => m[1] === id,
  )?.[2] ?? ''
const words = (lang: 'fa' | 'en', key: string) =>
  config.portal.note_headings.find((h) => h.key === key)?.[lang] ?? `missing ${key}`

describe('bugs cr-8-sit9-functional-1, -mobile-2 (R73, DS-82): the latest shared entry in words', () => {
  it('the heading key is drawn as its word from portal.note_headings, never the key', () => {
    for (const lang of LANGS) {
      const rec = text(card(page(lang, 'portal-patient-home'), 'h-rec'))
      expect(rec).toContain(`${patientDict(lang).latest} ${words(lang, 'medicines')}`)
      expect(rec).not.toContain('medicines')
    }
  })
  it('with no heading there is no empty part: the line goes straight to the author', () => {
    for (const lang of LANGS) {
      const rec = card(page(lang, 'portal-patient-home-surgery'), 'h-rec')
      const sep = lang === 'fa' ? '،' : ','
      expect(text(rec)).toMatch(new RegExp(`${patientDict(lang).latest} [^${sep}]+${sep}`))
      expect(text(rec)).not.toContain(`${patientDict(lang).latest} ${sep}`)
      expect(rec).not.toContain('<b>')
    }
  })
})

describe('bugs cr-8-sit9-functional-2, -regression-1 (BA-86, R95): surgery booked on the home', () => {
  it('the next-step card shows with only the operation set: the date and the hospital by name', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const step = text(card(page(lang, 'portal-patient-home-surgery'), 'h-step'))
      expect(step).toContain(t.nextStep)
      expect(step).toContain(t.surgery)
      expect(step).toContain(lang === 'fa' ? 'بیمارستان چشم‌پزشکی نگاه' : 'Negah Eye Hospital')
      expect(step).toContain(lang === 'fa' ? '۱۴۰۵' : '20 January 2027')
      // No check-up date: no check-up line and no "Book this check-up".
      expect(step).not.toContain(t.bookCheckup)
      expect(step).not.toContain('negah')
    }
  })
  it('the stage line is read from portal.stage_lines (none configured in the sample: none shown)', () => {
    const src = readFileSync(join(import.meta.dirname, '../src/pages/portal/patient.tsx'), 'utf8')
    expect(src).toContain('cfg.stage_lines[n.stage]')
  })
})

describe('bugs cr-8-sit9-accessibility-1, -mobile-1 (WCAG 3.3.1; 1.17.0): a refused message from the record', () => {
  it('the record section again: the summary takes focus, the error beside "To", the text kept', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang)
      const m = page(lang, 'record-messages-refused-typed')
      expect(m).toContain('data-focus="summary"')
      expect(m).toContain('<a href="#sm-to">')
      expect(m).toMatch(/id="sm-to"[^>]*aria-invalid="true"[^>]*aria-describedby="sm-to-e"/)
      expect(m).toContain(`id="sm-to-e"`)
      expect(text(m)).toContain(w.to.required)
      expect(m).toContain(
        lang === 'fa' ? 'لطفاً با بیمار تماس بگیرید.' : 'Please phone the patient.',
      )
      expect(m).toContain(`name="patient" value="`)
      expect(m).not.toContain('not built yet')
    }
  })
})

describe('bug cr-8-sit9-accessibility-2 (WCAG 3.3.1; 1.17.0): a refused edit is shown on its entry', () => {
  for (const [id, entry, box] of [
    ['record-care-edit-refused', 'cn-302', 'cn-text'],
    ['record-talk-edit-refused', 'tk-331', 'tk-text'],
  ] as const)
    it(`${id}: the entry's edit form open with the error and the summary link; the new box clean`, () => {
      for (const lang of LANGS) {
        const m = page(lang, id)
        expect(m).toContain(`<a href="#${entry}-text">`)
        expect(m).toMatch(
          new RegExp(
            `id="${entry}-text"[^>]*aria-invalid="true"[^>]*aria-describedby="[^"]*${entry}-text-e"`,
          ),
        )
        expect(m).toContain(`id="${entry}-text-e"`)
        // Its disclosure is open; the new-entry box has no error and no typed text.
        const at = m.indexOf(`id="${entry}-text"`)
        expect(m.lastIndexOf('<details class="more" open=""', at)).toBeGreaterThan(-1)
        expect(m).not.toMatch(new RegExp(`id="${box}"[^>]*aria-invalid`))
        expect(m).not.toContain(`id="${box}-e"`)
        expect(m.match(/data-focus="summary"/g)?.length).toBe(1)
      }
    })
})

describe('bug cr-8-sit9-accessibility-3 (WCAG 3.3.1): one person, no time chosen', () => {
  it('the summary link leads to the group of times, which carries the error; one time is asked', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = page(lang, 'portal-patient-book-time-refused')
      expect(m).toContain(`<a href="#bk-slot">${t.booking.slotOne}</a>`)
      expect(m).toMatch(
        /<div role="group" id="bk-slot" tabindex="-1"[^>]*aria-describedby="bk-slot-e"/,
      )
      expect(m).toContain(`id="bk-slot-e"`)
      expect(text(m)).not.toContain(t.errors.slot?.required ?? 'x')
    }
  })
})

describe('bugs cr-8-sit9-accessibility-4, -mobile-3: the time step puts focus on its heading', () => {
  it('the h1 is the focus target when nothing was refused, and not when a summary is shown', () => {
    for (const lang of LANGS) {
      expect(page(lang, 'portal-patient-book-time')).toMatch(
        /<h1 tabindex="-1" data-focus="heading" autofocus="">/,
      )
      expect(page(lang, 'portal-patient-book-time-two')).toMatch(
        /<h1 tabindex="-1" data-focus="heading" autofocus="">/,
      )
      expect(page(lang, 'portal-patient-book-time-refused')).not.toContain('data-focus="heading"')
    }
  })
})

describe('bug cr-8-sit9-mobile-4 items 1 and 2: the booking steps as the mockup', () => {
  it('"Book these times" is the filled button; the separate times button is the outlined one', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = page(lang, 'portal-patient-book-time-two')
      expect(m).toMatch(new RegExp(`<button class="btn" type="submit"[^>]*>${t.booking.takePair}<`))
      expect(m).toMatch(
        new RegExp(`<button class="btn btn--line btn--wide"[^>]*>${t.booking.bookEach}<`),
      )
    }
  })
  it('the steps keep the stack space under the heading (no margin: 0 on the step bar)', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/styles/portal.css'), 'utf8')
    const rule = /\.portal-main \.steps \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).not.toMatch(/\bmargin:\s*0;/)
    expect(rule).toContain('margin-block-end: 0')
  })
})

describe('bug cr-8-sit9-accessibility-5: forms.js keeps the place of a record entry', () => {
  it('swap() restores focus for a record li.entry as for a li.row', () => {
    const js = readFileSync(join(import.meta.dirname, '../src/scripts/forms.js'), 'utf8')
    // (cr-8 cycle 16) and a table row or a form named by `data-row`
    expect(js).toContain("const ROW = 'li.row, li.entry, [data-row]'")
    expect(js).toContain('form.closest(ROW)')
  })
})

describe('contract 1.17.0: visits form.values.booking and the follow-ups "Book" link', () => {
  it('a refused payment opens the form of the visit the server names, not the first', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'record-visits-refused-booking')
      expect(m).toContain('id="pay-112817-amount"')
      expect(m).toMatch(/id="pay-112817-amount"[^>]*aria-invalid="true"/)
      expect(m).not.toMatch(/id="pay-121216-amount"[^>]*aria-invalid="true"/)
    }
  })
  it('each follow-up not booked links to /staff/follow-ups/{fid}/book/', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'staff-follow-ups')
      expect(m).toMatch(new RegExp(`href="${portalPaths.staff.followUps(lang)}\\d+/book/"`))
    }
  })
})
