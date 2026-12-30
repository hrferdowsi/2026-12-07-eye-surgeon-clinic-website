// (cr-8-T14b) The patient search on every staff page (R62, DS-61; design-spec F12, S47;
// mockups/staff.fa.html .psearch and #patients), in Persian and English, from the gallery states:
// the labelled search under the sections, sent by POST so the term never reaches an address; the
// results with name, number (3+4, page digits, left to right), birth year, phone and the marks;
// "include archived" as a labelled tick; nothing found offers a new record (not to a doctor).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates, PATIENT_ROWS } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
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
    states: false,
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

describe('cr-11-T37, cr-11-43, MK-71: the search is on the Patients page and nowhere else', () => {
  it('no staff or patient page has a search field or a search button outside its main region', () => {
    for (const [key, html] of pages) {
      if (!html.includes('class="ptop')) continue
      const whole = body(html)
      const chrome = whole.slice(0, whole.indexOf('<main'))
      expect(chrome, key).not.toMatch(/type="search"|role="search"|name="q"/)
      expect(html, key).not.toContain('psearch')
    }
  })

  it('the day page has no find form of its own in the portal; the Patients page has one', () => {
    for (const lang of LANGS) {
      for (const id of ['portal-staff-day', 'portal-doctor-day', 'portal-staff-day-empty'])
        expect(page(lang, id), `${lang}/${id}`).not.toContain('role="search"')
      expect(page(lang, 'portal-staff-patients').match(/role="search"/g)?.length).toBe(1)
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
  it('each row: the name as a link to the record, the number in one run, left to right, in page digits', () => {
    const shown = { fa: '۲۰۰۰۰۱۱', en: '2000011' }
    for (const lang of LANGS) {
      const list = rows(page(lang, 'portal-staff-patients'))
      expect(list.length, lang).toBe(PATIENT_ROWS.filter((p) => !p.archived).length)
      const first = list[0] ?? ''
      expect(first).toContain(`href="${portalPaths.staff.patient(lang, 11)}"`)
      expect(first).toContain(`<bdi class="code" dir="ltr">${shown[lang]}</bdi>`)
      expect(text(first)).toContain(dict(lang).patients.number)
      // No other digits than the page's.
      if (lang === 'fa') expect(text(first)).not.toMatch(/[0-9]/)
      else expect(text(first)).not.toMatch(/[۰-۹]/)
    }
  })
  it('cr-11-T48, DS-116, Q17: birth year and the last four digits where known, never the whole phone; the marks in words', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const [a = '', b = '', c = ''] = rows(page(lang, 'portal-staff-patients'))
      expect(text(a)).toContain(t.patients.born(lang === 'fa' ? '۱۳۶۷' : '1988'))
      const end = `${portalDict(lang).combo.tel} ${lang === 'fa' ? '۰۰۱۱' : '0011'}`
      expect(text(a)).toContain(end)
      expect(page(lang, 'portal-staff-patients')).not.toMatch(/tel:\+98|912[ \d]*0011/)
      expect(text(a)).toContain(t.patients.verified)
      expect(text(a)).toContain(`${t.patients.stage}: ${t.patients.stages.surgery_booked}`)
      expect(text(b)).toContain(t.patients.unverified)
      expect(text(b)).toContain(t.patients.duplicate)
      expect(text(b)).not.toContain(t.patients.stage)
      expect(text(c)).not.toContain(portalDict(lang).combo.tel)
      expect(text(c)).not.toContain(t.patients.born(''))
    }
  })
  it('the count is announced (role=status) and nothing found offers a new record', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      expect(page(lang, 'portal-staff-patients')).toMatch(
        new RegExp(
          `<h2 id="find-p"[^>]*role="status"[^>]*>${t.patients.found(lang === 'fa' ? '۳' : '3', 'نمونه', false)}`,
        ),
      )
      const none = page(lang, 'portal-staff-patients-none')
      expect(text(none)).toContain(t.patients.none)
      expect(none).toContain(`href="${portalPaths.staff.newPatient(lang)}"`)
      // A doctor creates no record.
      if (pages.has(`${lang}/portal-doctor-patients-none`))
        // (cr-11-T48) The look-up's own `hidden` button aside: combo.js presses it only for the
        // line "create" of the suggestions, which the server never sends to a doctor.
        expect(
          page(lang, 'portal-doctor-patients-none').replace(/<button hidden=""[^>]*>/g, ''),
        ).not.toContain(portalPaths.staff.newPatient(lang))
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
  it('cr-11-T48, DS-116, DS-135: the look-up of the design system, the button to create level with the heading, combo.js on this page only', () => {
    for (const lang of LANGS) {
      const w = portalDict(lang).combo
      const html = page(lang, 'portal-staff-patients')
      expect(html).toContain(`data-combo="${portalPaths.staff.suggest(lang, 'patients')}"`)
      expect(html).toContain('data-place="find"')
      expect(html).toContain(
        `data-open="${portalPaths.staff.patient(lang, 0).replace('/0/', '/*/')}"`,
      )
      expect(html).toContain(`<label class="label" for="f-q">${w.patients.label}</label>`)
      expect(html).toContain(`<p class="hint" id="f-q-h">${w.patients.hint}</p>`)
      expect(html).toMatch(/<script[^>]*combo\.[0-9a-f]+\.js/)
      expect(page(lang, 'record-new')).not.toMatch(/<script[^>]*combo\./)
      const bar = /<div class="vbar">([\s\S]*?)<form/.exec(html)?.[1] ?? ''
      expect(bar).toContain(`href="${portalPaths.staff.newPatient(lang)}"`)
      if (pages.has(`${lang}/portal-doctor-patients-none`))
        expect(page(lang, 'portal-doctor-patients-none')).not.toContain(dict(lang).patients.create)
    }
  })
  it('cr-11-T48, BA-126: nothing found sends the typed name to the new record by POST', () => {
    for (const lang of LANGS) {
      const form = forms(page(lang, 'portal-staff-patients-none')).find((m) =>
        (m[2] ?? '').includes('name="start"'),
      )
      const made = forms(page(lang, 'portal-staff-patients-none')).filter((m) =>
        (m[1] ?? '').includes(`action="${portalPaths.staff.newPatient(lang)}"`),
      )
      expect(form).toBeDefined()
      expect(made).toHaveLength(1)
      expect(made[0]?.[1]).toContain('method="post"')
      expect(made[0]?.[2]).toContain('name="start" value="on"')
      expect(made[0]?.[2]).toContain('name="q" value="ناشناس"')
    }
  })
  it('cr-11-T48, Q17: too many searches: said once, taking focus; no rows, not "nobody", the text kept', () => {
    for (const lang of LANGS) {
      const t = dict(lang).patients
      const html = page(lang, 'portal-staff-patients-limited')
      expect(html).toMatch(/class="notice notice--danger" role="alert" tabindex="-1"/i)
      expect(text(html)).toContain(t.limited)
      expect(text(html)).not.toContain(t.none)
      expect(rows(html)).toHaveLength(0)
      expect(html).toMatch(/<input[^>]*name="q"[^>]*value="نمونه"/)
    }
  })
})
