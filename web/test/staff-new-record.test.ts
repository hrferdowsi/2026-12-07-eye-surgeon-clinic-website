// (cr-8-T15a) The new record, the similar patient and the staff one-time password slip
// (S44 to S46; R60, R61, R70; DS-62; mockups/staff.fa.html#new, #similar, #otp), in Persian and
// English, from the gallery states. The page checks (axe) and 200% text at 360 px run on the same
// states in e2e/cr-8-staff-frame.spec.ts; focus and keyboard in e2e/cr-8-new-record.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PATIENT_NUMBERS, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-new-record-'))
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
  for (const lang of LANGS) {
    for (const s of portalStaffStates(testConfig('sample'), lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(Math.max(0, html.indexOf('<body'))).replace(/<template\b[\s\S]*?<\/template>/g, '')
const main = (html: string) => /<main\b[\s\S]*<\/main>/.exec(body(html))?.[0] ?? ''
/** The attributes of the first form whose action is `action`. */
const formTo = (html: string, action: string) =>
  [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].find((m) =>
    (m[1] ?? '').includes(`action="${action}"`),
  )
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
const input = (html: string, name: string) =>
  new RegExp(`<input\\b[^>]*\\sname="${name}"[^>]*>`).exec(html)?.[0] ?? ''
const legends = (html: string) =>
  [...main(html).matchAll(/<legend\b[^>]*>([\s\S]*?)<\/legend>/g)].map((m) =>
    text(m[1] ?? '').trim(),
  )

describe('cr-8-T15a criterion 1 (#new): the create form as staff.fa.html#new', () => {
  it('posts to the new-record path with the CSRF and form token; no search under the sections', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'record-new')
      const form = formTo(main(html), portalPaths.staff.newPatient(lang))
      expect(form?.[1], lang).toContain('method="post"')
      expect(input(html, 'csrf')).not.toBe('')
      expect(input(html, 'form_token')).toContain('value="fixture-token-new-record"')
      expect(html).not.toContain('class="psearch')
      expect(text(main(html))).toContain(dict(lang).record.heading)
    }
  })
  it('the three required fields first, then identity, contact and address, insurance and referral marked optional, then the account', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const html = page(lang, 'record-new')
      expect(input(html, 'first')).toContain('required')
      expect(input(html, 'last')).toContain('required')
      // Mobile or email: neither is required alone; the hint says one of the two.
      expect(input(html, 'tel')).not.toContain('required')
      expect(input(html, 'tel')).toMatch(/aria-describedby="[^"]* p-one"/)
      expect(input(html, 'email')).toContain('aria-describedby="p-one"')
      const l = legends(html)
      const groups = [r.identity, r.contact, r.insurance].map((g) => `${g} ${r.optional}`)
      for (const g of groups) expect(l, lang).toContain(g)
      expect(l).toContain(r.account)
      const order = [r.identity, r.contact, r.insurance, r.account].map((g) =>
        l.findIndex((x) => x.startsWith(g)),
      )
      expect([...order].sort((a, b) => a - b)).toEqual(order)
      expect(main(html).indexOf('name="first"')).toBeLessThan(main(html).indexOf(r.identity))
    }
  })
  it('the birth date is three labelled fields (P16): day, month (a list of the months), year', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const html = main(page(lang, 'record-new'))
      expect(legends(html)).toContain(r.birth)
      for (const [name, label] of [
        ['birth_day', r.day],
        ['birth_year', r.year],
      ] as const) {
        expect(input(html, name)).toContain('inputMode="numeric"')
        expect(html).toContain(`<label class="label small" for="p-${name}">${label}</label>`)
      }
      const month = /<select[^>]*name="birth_month"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? ''
      expect([...month.matchAll(/<option value="(\d+)"/g)].map((m) => m[1])).toEqual(
        Array.from({ length: 12 }, (_, i) => String(i + 1)),
      )
      expect(month).toContain(r.months[0])
    }
  })
  it('at check-in the form posts to the booking and is filled from it (the names, the phone in its parts)', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'record-new-desk')
      expect(main(html)).toMatch(/action="(\/en)?\/staff\/bookings\/\d+\/new-patient\/"/)
      expect(input(html, 'first')).toContain('value="سارا"')
      expect(input(html, 'last')).toContain('value="نادری"')
      expect(input(html, 'tel')).toContain('value="0912 000 0013"')
      expect(input(html, 'tel_cc')).toContain('value="98"')
    }
  })
  it('sent back: the summary, each message beside its field, the values kept', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const html = main(page(lang, 'record-new-errors'))
      expect(html).toContain('class="errsum"')
      expect(text(html)).toContain(r.errors.nid?.checksum ?? 'x')
      expect(text(html)).toContain(r.errors.birth?.invalid ?? 'x')
      expect(input(html, 'nid')).toContain('aria-invalid="true"')
      expect(input(html, 'nid')).toContain('value="0012345670"')
      expect(input(html, 'birth_year')).toContain('value="1368"')
      expect(html).toContain('href="#p-birth"')
      expect(html).toContain('href="#p-landline_cc"')
    }
  })
})

describe('cr-11-T48, MK-59, DS-119: no agreement tick; one line on what is kept', () => {
  it('no field named consent; the sentence directly above the buttons, with the notice as a link', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      for (const id of ['record-new', 'record-new-errors', 'record-similar'])
        expect(page(lang, id), id).not.toContain('name="consent"')
      const html = main(page(lang, 'record-new'))
      const line = /<p class="small">([\s\S]*?)<\/p>\s*<div class="btn-row">/.exec(html)?.[1] ?? ''
      const shown = lang === 'fa' ? 'drferdousi.com/privacy' : 'drferdousi.com/en/privacy'
      expect(text(line).trim()).toBe(
        lang === 'fa' ? `${r.kept[0]} ${shown} ${r.kept[1]}` : `${r.kept[0]} ${shown} .`,
      )
      expect(line).toContain(`href="${lang === 'fa' ? '' : '/en'}/privacy/"`)
      expect(html.indexOf(line)).toBeLessThan(html.indexOf(`>${r.submit}</button>`))
    }
  })
})

describe('cr-11-T48, DS-100, DS-158, Q1, Q2: the names in two fields and the phones in three parts', () => {
  const PHONES = ['tel', 'landline', 'em_tel'] as const
  it('each phone posts its own four names, and each part has a label of its own', () => {
    for (const lang of LANGS) {
      const html = main(page(lang, 'record-new'))
      for (const f of PHONES) {
        expect(html.match(new RegExp(`name="${f}_country"`, 'g')), f).toHaveLength(1)
        for (const k of ['cc', 'was'])
          expect(html.match(new RegExp(`name="${f}_${k}"`, 'g'))).toHaveLength(1)
        for (const id of [`p-${f}`, `p-${f}_cc`, `p-${f}_country`]) {
          expect(html.match(new RegExp(` id="${id}"`, 'g')), id).toHaveLength(1)
          expect(html.match(new RegExp(` for="${id}"`, 'g')), id).toHaveLength(1)
        }
        // Nothing of the staff member's own is filled in by the browser.
        expect(input(html, f)).toContain('autoComplete="off"')
        // Every id a control is described by is on the page.
        for (const id of (/aria-describedby="([^"]*)"/.exec(input(html, f))?.[1] ?? '').split(' '))
          expect(html, id).toContain(` id="${id}"`)
      }
      expect(html).not.toContain('name="em_name"')
      expect(input(html, 'em_first')).not.toBe('')
      expect(input(html, 'em_last')).not.toBe('')
      expect(page(lang, 'record-new')).toMatch(/<script[^>]*fields\.[0-9a-f]+\.js/)
    }
  })
  it('the English spelling is behind a closed control on the Persian page, open when it is written; an English page shows it only then', () => {
    const box = (lang: CoreLang, id: string) =>
      /<details class="addname"[^>]*>/.exec(main(page(lang, id)))?.[0]
    expect(box('fa', 'record-new')).not.toContain('open')
    expect(box('en', 'record-new')).toBeUndefined()
    for (const lang of LANGS) {
      expect(box(lang, 'record-new-desk')).toContain('open')
      expect(input(main(page(lang, 'record-new-desk')), 'first_en')).toContain('value="Sara"')
    }
  })
  it('a refused part: the staff words beside it and in the summary, each link to a field on the page', () => {
    for (const lang of LANGS) {
      const { errors } = dict(lang).record
      const html = main(page(lang, 'record-new-errors'))
      const links = [...html.matchAll(/<li><a href="#([^"]+)">([^<]+)<\/a><\/li>/g)]
      expect(links).toHaveLength(8)
      for (const [, id = '', words = ''] of links) {
        expect(html, id).toContain(` id="${id}"`)
        expect(html.split(words).length - 1, words).toBeGreaterThan(1)
      }
      expect(input(html, 'landline_cc')).toContain('aria-describedby="p-landline_cc-e"')
      expect(text(html)).toContain(errors.landline_cc?.mismatch)
      expect(input(html, 'em_tel')).toContain('aria-invalid="true"')
      expect(input(html, 'em_tel')).toContain('p-em_tel-e')
      expect(html).toMatch(/<option value="AE"[^>]*selected/)
      expect(text(html)).not.toContain('{phone}')
    }
  })
  it('BA-126: opened with a name typed in the look-up, a new account is still the choice', () => {
    for (const lang of LANGS) {
      const html = main(page(lang, 'record-new-started'))
      expect(input(html, 'first')).toContain('value="سارا"')
      expect(html).toMatch(/<input type="radio" name="login"[^>]*checked=""[^>]*value="new"/)
    }
  })
})

describe('cr-8-T15a criterion 2 (DS-62): the similar-patient page', () => {
  it('a page with its heading focused, the warning, and no search under the sections', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const html = page(lang, 'record-similar')
      expect(main(html)).toContain(
        `<h1 tabindex="-1" data-focus="heading">${r.similarHeading}</h1>`,
      )
      expect(main(html)).toMatch(/class="notice notice--warn" role="status"/)
      expect(text(main(html))).toContain(r.similarWarning)
      expect(html).not.toContain('class="psearch')
      expect(body(html)).not.toContain('<dialog')
    }
  })
  it('each similar record: what matched and "It is this patient: open the record" to it', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const rows = [
        ...main(page(lang, 'record-similar')).matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g),
      ].map((m) => m[1] ?? '')
      expect(rows.length).toBe(2)
      expect(text(rows[0] ?? '')).toContain(
        `${r.matched} ${r.matchedWhat.name}${dict(lang).sep.trimEnd()} ${r.matchedWhat.tel}`.replace(
          /\s+/g,
          ' ',
        ),
      )
      expect(text(rows[1] ?? '')).toContain(`${r.matched} ${r.matchedWhat.name}`)
      expect(text(rows[1] ?? '')).toContain(dict(lang).patients.archived)
      expect(rows[0]).toContain(`href="${portalPaths.staff.patient(lang, 11)}"`)
      expect(rows[1]).toContain(`href="${portalPaths.staff.patient(lang, 16)}"`)
      for (const row of rows) expect(text(row)).toContain(r.open)
      expect(rows[0]).toContain(lang === 'fa' ? '۲۰۰۰۰۱۱' : '2000011')
    }
  })
  it('"It is someone else: create a new record" below the list, outlined, sending the same fields with anyway=yes', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const html = main(page(lang, 'record-similar'))
      const form = formTo(html, portalPaths.staff.newPatient(lang))
      expect(form?.[1]).toContain('method="post"')
      const inner = form?.[2] ?? ''
      expect(inner).toContain(`<button class="btn btn--line" type="submit">${r.anyway}</button>`)
      expect(input(inner, 'anyway')).toContain('value="yes"')
      expect(input(inner, 'first')).toContain('type="hidden"')
      // (cr-11-T48) The new fields go on with the rest.
      for (const [k, v] of [
        ['first_en', 'Maryam'],
        ['tel_country', 'IR'],
        ['tel_cc', '98'],
        ['tel_was', 'IR'],
        ['tel', '0912 000 0011'],
        ['em_last', 'نمونه'],
      ] as const)
        expect(input(inner, k), k).toContain(`value="${v}"`)
      expect(text(html)).toContain('+98 912 000 0011')
      expect(input(inner, 'csrf')).not.toBe('')
      expect(html.indexOf('</ol>')).toBeLessThan(html.indexOf(r.anyway))
    }
  })
})

describe('cr-8-T15a criterion 1 (#otp): the staff one-time password page and its slip', () => {
  it('the password page for staff: heading focused, the slip in both languages, no search under the sections', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'portal-otp-desk')
      const a = portalDict(lang).account
      expect(html).toContain(a.otpHeadingStaff)
      expect(html).toContain('class="slip slip--sign-in"')
      expect(html).toContain('data-print=""')
      expect(html).not.toContain('class="psearch')
      expect(html).toContain(lang === 'fa' ? '۲۰۰۰۰۱۲' : PATIENT_NUMBERS.son)
    }
  })
})
