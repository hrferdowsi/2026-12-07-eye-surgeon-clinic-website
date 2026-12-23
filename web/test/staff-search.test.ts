// (cr-8-T14b) The patient search on every staff page (R62, DS-61; design-spec F12, S47;
// mockups/staff.fa.html .psearch and #patients), in Persian and English, from the gallery states:
// the labelled search under the sections, sent by POST so the term never reaches an address; the
// results with name, number (3+4, page digits, left to right), birth year, phone and the marks;
// "include archived" as a labelled tick; nothing found offers a new record (not to a doctor).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PATIENT_NUMBERS, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates, PATIENT_ROWS } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { portalDict } from '../src/i18n/portal.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-staff-search-'))
const LANGS: CoreLang[] = ['fa', 'en']
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
let renderer: WebRenderer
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
  renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
const forms = (html: string) => [...body(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)]
/** The search form under the sections: the one with class psearch. */
const psearch = (html: string) => forms(html).find((m) => (m[1] ?? '').includes('class="psearch'))
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
/** The rows of the patients list: each li of the section labelled by the found heading. */
const rows = (html: string) => {
  const sec = /<section[^>]*aria-labelledby="find-p"[^>]*>([\s\S]*?)<\/section>/.exec(body(html))
  return [...(sec?.[1] ?? '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '')
}

/** Pages that carry the search under the sections (the mockup leaves it off the search page). */
const WITH_SEARCH = [
  'day',
  'day-empty',
  'requests',
  'closures',
  'week',
  'booking-new',
  'edit-booking',
  'cancel',
]

describe('cr-8-T14b, DS-61: the patient search under the sections on every staff page', () => {
  it('a labelled search field, sent by POST to the find path of the page language', () => {
    for (const lang of LANGS)
      for (const who of ['portal-staff', 'portal-doctor'])
        for (const id of WITH_SEARCH) {
          const key = `${lang}/${who}-${id}`
          if (!pages.has(key)) continue
          const html = page(lang, `${who}-${id}`)
          const form = psearch(html)
          expect(form, key).toBeDefined()
          const attrs = form?.[1] ?? ''
          const inner = form?.[2] ?? ''
          expect(attrs, key).toContain('role="search"')
          expect(attrs, key).toContain('method="post"')
          expect(attrs, key).toContain(`action="${portalPaths.staff.find(lang)}"`)
          expect(inner, key).toContain('name="csrf"')
          const input = /<input\b[^>]*name="q"[^>]*>/.exec(inner)?.[0] ?? ''
          expect(input, key).toContain('type="search"')
          const idAttr = /\sid="([^"]+)"/.exec(input)?.[1] ?? ''
          expect(inner, key).toContain(`<label class="label small" for="${idAttr}"`)
          expect(text(inner), key).toContain(portalDict(lang).search.label)
        }
  })

  it('the search sits between the sections and main, once', () => {
    const html = body(page('en', 'portal-staff-day'))
    const nav = html.indexOf('class="tabs"')
    const search = html.indexOf('class="psearch')
    const main = html.indexOf('<main')
    expect(nav).toBeGreaterThan(0)
    expect(search).toBeGreaterThan(nav)
    expect(main).toBeGreaterThan(search)
    expect(html.match(/class="psearch/g)?.length).toBe(1)
  })
})

describe('cr-8-T14b, staff.fa.html#day: one search on the day page', () => {
  it('in the portal chrome the day has no find form of its own; the cr-7 day keeps it', () => {
    for (const lang of LANGS)
      for (const id of ['portal-staff-day', 'portal-doctor-day', 'portal-staff-day-empty']) {
        const html = page(lang, id)
        expect(html.match(/role="search"/g)?.length, `${lang}/${id}`).toBe(1)
        expect(html, id).not.toContain(dict(lang).day.findLabel)
      }
  })
})

describe('cr-8-T14b criterion 2: searching never puts the term in the address', () => {
  it('every form that takes q, on every staff state, is POST to an address with no query', () => {
    for (const [key, html] of pages)
      for (const m of forms(html)) {
        if (!(m[2] ?? '').includes('name="q"')) continue
        expect(m[1], key).toContain('method="post"')
        expect(/action="([^"]*)"/.exec(m[1] ?? '')?.[1] ?? '', key).not.toContain('?')
      }
  })
  it('no link on a results page carries the term', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-patients'))
      for (const href of [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? ''))
        expect(decodeURIComponent(href), href).not.toContain('نمونه')
    }
  })
})

describe('cr-8-T14b criterion 1 (DS-61): the results', () => {
  it('each row: the name as a link to the record, the number 3+4 left to right in page digits', () => {
    const grouped = { fa: '۲۰۰ ۰۰۱۱', en: '200 0011' }
    for (const lang of LANGS) {
      const list = rows(page(lang, 'portal-staff-patients'))
      expect(list.length, lang).toBe(PATIENT_ROWS.filter((p) => !p.archived).length)
      const first = list[0] ?? ''
      expect(first).toContain(`href="${portalPaths.staff.patient(lang, 11)}"`)
      expect(first).toContain(`<bdi dir="ltr">${grouped[lang]}</bdi>`)
      expect(text(first)).toContain(dict(lang).patients.number)
      // No other digits than the page's (the Latin name aside).
      if (lang === 'fa') expect(text(first)).not.toMatch(/[0-9]/)
      else expect(text(first)).not.toMatch(/[۰-۹]/)
      expect(first).not.toContain(PATIENT_NUMBERS.mother)
    }
  })
  it('birth year and phone where known; the marks in words', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const [a = '', b = '', c = ''] = rows(page(lang, 'portal-staff-patients'))
      expect(text(a)).toContain(t.patients.born(lang === 'fa' ? '۱۹۸۹' : '1989'))
      expect(a).toContain('href="tel:+989120000011"')
      expect(text(a)).toContain(t.patients.verified)
      expect(text(a)).toContain(`${t.patients.stage}: ${t.patients.stages.surgery_booked}`)
      expect(text(b)).toContain(t.patients.unverified)
      expect(text(b)).toContain(t.patients.duplicate)
      expect(text(b)).not.toContain(t.patients.stage)
      expect(c).not.toContain('href="tel:')
      expect(text(c)).not.toContain(t.patients.born(''))
    }
  })
  it('the count is announced (role=status) and nothing found offers a new record', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      expect(page(lang, 'portal-staff-patients')).toMatch(
        new RegExp(
          `<h2 id="find-p"[^>]*role="status"[^>]*>${t.patients.found(lang === 'fa' ? '۳' : '3')}`,
        ),
      )
      const none = page(lang, 'portal-staff-patients-none')
      expect(text(none)).toContain(t.patients.none)
      expect(none).toContain(`href="${portalPaths.staff.newPatient(lang)}"`)
      // A doctor creates no record.
      if (pages.has(`${lang}/portal-doctor-patients-none`))
        expect(page(lang, 'portal-doctor-patients-none')).not.toContain(
          portalPaths.staff.newPatient(lang),
        )
    }
  })
  it('"include archived" is a labelled tick, kept when sent; archived rows are marked', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const tick = (html: string) =>
        /<label class="choice choice--plain">(<input\b[^>]*name="archived"[^>]*>)\s*<span>([^<]+)<\/span><\/label>/.exec(
          body(html),
        )
      const off = tick(page(lang, 'portal-staff-patients'))
      expect(off?.[2], lang).toBe(t.patients.withArchived)
      expect(off?.[1]).toContain('type="checkbox"')
      expect(off?.[1]).toContain('value="on"')
      expect(off?.[1]).not.toContain('checked')
      const on = tick(page(lang, 'portal-staff-patients-archived'))
      expect(on?.[1]).toContain('checked')
      const list = rows(page(lang, 'portal-staff-patients-archived'))
      expect(list.filter((r) => text(r).includes(t.patients.archived)).length).toBe(1)
    }
  })
  it('a term too short is said beside the field', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'portal-staff-patients-short')
      expect(text(html)).toContain(dict(lang).patients.errors.too_short ?? '')
      expect(html).toMatch(/name="q"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*name="q"/)
    }
  })
})
