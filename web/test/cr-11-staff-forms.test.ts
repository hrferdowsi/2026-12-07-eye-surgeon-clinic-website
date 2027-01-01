// (cr-11-T50; BA-97, BA-123, BA-125, DS-100, DS-145, DS-158; openapi Q1, Q2, Q16; bug
// cr-8-functional-p3-01) The phone booking, the correction and the call requests, in Persian and
// English, from the gallery states. The page checks and 200% text run on the same states in
// e2e/cr-8-staff-frame.spec.ts; the look-up and the menu in e2e/cr-11-staff-forms.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { paths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-staff-forms-'))
const LANGS: CoreLang[] = ['fa', 'en']
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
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
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-staff-${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return (/<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? '').replace(
    /<template\b[\s\S]*?<\/template>/g,
    '',
  )
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
const input = (html: string, name: string) =>
  new RegExp(`<input\\b[^>]*\\sname="${name}"[^>]*>`).exec(html)?.[0] ?? ''

describe('cr-11-T50, bug cr-8-functional-p3-01: the reason of a phone booking', () => {
  it('starts with an empty choice when the server names no reason, and none is chosen', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'booking-new')
      const at = m.indexOf('name="reason"')
      const select = m.slice(at, m.indexOf('</select>', at))
      const [first = ''] = /<option[^>]*>[^<]*/.exec(select) ?? []
      expect(first).toContain('value=""')
      expect(first).toContain(dict(lang).record.choose)
      const chosen = [...select.matchAll(/<option[^>]*selected=""[^>]*>/g)].map((x) => x[0])
      expect(chosen.filter((o) => !o.includes('value=""'))).toEqual([])
      expect(main(lang, 'booking-request')).toMatch(
        /<option(?=[^>]*value="eyelids")(?=[^>]*selected="")/,
      )
    }
  })
})

describe('cr-11-T50, DS-100, DS-158: the names and the phone on #add and #edit', () => {
  it('two names and the phone in three parts; no full-name field; the stored values in them', () => {
    for (const lang of LANGS)
      for (const id of ['booking-new', 'booking-taken', 'edit-booking', 'edit-request']) {
        const m = main(lang, id)
        expect(m, id).not.toMatch(/name="name"/)
        for (const f of ['first', 'last', 'tel_cc', 'tel', 'tel_was'])
          expect(input(m, f), `${id} ${f}`).not.toBe('')
        expect(m).toContain('name="tel_country"')
        expect(input(m, 'tel')).toContain('autoComplete="off"')
        // The forms do not ask for the English spelling.
        expect(m).not.toContain('name="first_en"')
      }
    const m = main('fa', 'edit-booking')
    expect(input(m, 'first')).not.toContain('value=""')
    expect(input(m, 'tel')).toMatch(/value="0912 000 00\d\d"/)
  })
  it('a refused part has its own sentence beside it and in the summary', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'edit-invalid')
      const { errors } = dict(lang).edit
      for (const words of [
        errors.first?.required,
        errors.last?.chars,
        errors.tel_cc?.mismatch,
        errors.tel?.required,
      ]) {
        expect(words).toBeDefined()
        expect(m.split((words ?? '').replace(/'/g, '&#x27;')).length - 1, words).toBe(2)
      }
      for (const [, id = ''] of m.matchAll(/<li><a href="#([^"]+)">/g))
        expect(m, id).toContain(` id="${id}"`)
    }
  })
})

describe('cr-11-T50, DS-145, BA-125: the patient of a phone booking', () => {
  it('the look-up stands above the names, optional; the form’s own button is the first (Q16)', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'booking-new')
      const w = portalDict(lang).combo
      expect(text(m)).toContain(`${w.pick.label} ${dict(lang).bookingForm.optional}`)
      expect(text(m)).toContain(w.pick.hint)
      expect(m.indexOf('name="patient_q"')).toBeGreaterThan(0)
      expect(m.indexOf('name="patient_q"')).toBeLessThan(m.indexOf('name="first"'))
      const [first = ''] = /<button[^>]*type="submit"[^>]*>/.exec(m) ?? []
      expect(first).not.toContain('name=')
      expect(m).toContain('data-place="visit"')
    }
  })
  it('text typed and nobody chosen is refused beside the field; a chosen one stands with name and phone', () => {
    for (const lang of LANGS) {
      const w = portalDict(lang).combo
      const refused = main(lang, 'booking-found')
      expect(refused).toContain(`>${w.choose}</a>`)
      expect(refused).toContain(`</svg>${w.choose}</p>`)
      expect(refused).toContain('href="#n-patient"')
      expect(input(refused, 'patient_q')).toContain('aria-invalid="true"')
      expect(refused).toMatch(/<input type="radio" name="patient" value="11"/)
      const chosen = main(lang, 'booking-chosen')
      expect(input(chosen, 'patient')).toContain('value="11"')
      expect(input(chosen, 'first')).toContain('value="مریم"')
      expect(input(chosen, 'tel')).toContain('value="0912 000 0012"')
      expect(text(chosen)).toContain(w.change)
      expect(text(main(lang, 'booking-nobody'))).toContain(w.none.patients('کریمیان'))
      expect(text(main(lang, 'booking-limited'))).toContain(dict(lang).patients.limited)
    }
  })
})

describe('cr-11-T50, BA-97, staff.*.html#requests: a call request’s row', () => {
  const rows = (lang: CoreLang) =>
    main(lang, 'requests').split('<li class="row row--call">').slice(1)
  it('name, phone, whom to see, reason, days, promise day, reference and note', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const [first = '', abroad = '', mail = ''] = rows(lang)
      expect(first).toContain('href="tel:+98')
      expect(text(first)).toContain(t.row.whom.doctor)
      expect(text(first)).toContain(t.row.nameCheck)
      expect(text(first)).toContain(`${t.requests.days} ${t.weekdays.sat}`)
      expect(text(first)).toContain(t.requests.callBy)
      expect(text(first)).toContain(t.visit.facts.reference)
      expect(text(first)).toContain(t.row.note)
      expect(text(abroad)).toContain(t.row.abroad)
      expect(text(abroad)).not.toContain(t.requests.callBy)
      expect(abroad).toContain(`<b>${t.row.langs.en}</b>`)
      expect(text(mail)).toContain('patient@example.com')
    }
  })
  it('one filled button at most; correct and close are in a named menu; a doctor has none', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const all = rows(lang)
      expect(all).toHaveLength(5)
      const filled = all.map((r) => (r.match(/class="btn btn--s"/g) ?? []).length)
      expect(filled).toEqual([1, 1, 1, 0, 0])
      const [first = ''] = all
      const menu = /<details class="vmenu"[\s\S]*?<\/details>/.exec(first)?.[0] ?? ''
      expect(menu).toMatch(/<summary aria-label="[^"]+">/)
      expect(text(menu)).toContain(t.requests.edit)
      expect(text(menu)).toContain(t.requests.close)
      expect(first).toMatch(/href="[^"]*\/staff\/requests\/\d+\/book\/"/)
      const last = all[4] ?? ''
      expect(last).not.toContain('/closed/')
      expect(last).not.toContain('/book/')
      const doctor = pages.get(`${lang}/portal-doctor-requests`) ?? ''
      expect(doctor).toContain('row--call')
      expect(doctor).not.toContain('class="vmenu"')
      expect(doctor).not.toContain(paths.staff.markRequest(1, 'called'))
    }
  })
})

describe('cr-11-T48 to T50, standards 13h: the weight of the pages', () => {
  it('HTML with its styles within 28 kB (Brotli)', () => {
    for (const lang of LANGS)
      for (const id of ['patients', 'booking-taken', 'edit-invalid', 'requests']) {
        const html = pages.get(`${lang}/portal-staff-${id}`) ?? ''
        expect(html).not.toBe('')
        expect(brotliCompressSync(html).length, `${lang}/${id}`).toBeLessThanOrEqual(28_000)
      }
    for (const lang of LANGS)
      expect(
        brotliCompressSync(pages.get(`${lang}/record-new-errors`) ?? '').length,
      ).toBeLessThanOrEqual(28_000)
  })
})
