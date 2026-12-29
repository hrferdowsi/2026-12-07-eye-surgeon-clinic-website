// (cr-8 cycle 12) The web bugs of SIT rounds 5 and 6, each with the test that would have caught
// it, in Persian and English: test/bugs/<id>.md names the criterion.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c12-'))
const LANGS: CoreLang[] = ['fa', 'en']
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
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
  const renderer = createRenderer(outDir)
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(Math.max(0, html.indexOf('<body'))).replace(/<template\b[\s\S]*?<\/template>/g, '')
const text = (html: string) =>
  body(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
const details = (html: string, id: string) =>
  new RegExp(`<details class="more" id="${id}"[\\s\\S]*?</details>`).exec(body(html))?.[0] ?? ''
/** The day's booking rows by their time. */
const row = (html: string, hhmm: string) =>
  [...body(html).matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g)]
    .map((m) => m[1] ?? '')
    .find((r) => r.includes(`v__time">${hhmm}<`)) ?? ''
const faTime = (hhmm: string) => hhmm.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
const rowOf = (lang: CoreLang, html: string, hhmm: string) =>
  row(html, lang === 'fa' ? faTime(hhmm) : hhmm)

describe('bugs cr-8-sit5-accessibility-1, cr-8-sit6-accessibility-1, -mobile-1 (R68, WCAG 3.3.1): the hours refill', () => {
  it('only the form of values.doctor is open and refilled; the other doctor’s form shows its saved hours', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'doctors-invalid')
      const opt = details(html, 'h-3')
      const other = details(html, 'h-2')
      expect(opt).toContain('open=""')
      expect(opt).toContain('value="25:99"')
      expect(opt).toContain('value="1600"')
      expect(opt).toMatch(/id="h3-slot"[^>]*value="7"/)
      expect(other).not.toBe('')
      expect(other).not.toContain('open=""')
      expect(other).not.toContain('25:99')
      expect(other).toMatch(/id="h2-sat-o"[^>]*value="16:00"/)
      expect(other).toMatch(/id="h2-slot"[^>]*value="15"/)
      expect(other).not.toContain('aria-invalid')
    }
  })
  it('each error sits beside its own field, tied to it; the summary names the doctor and links to each field', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'doctors-invalid')
      const opt = details(html, 'h-3')
      const he = dict(lang).visit.hoursErrors
      const sat = dict(lang).weekdays.sat
      const fri = dict(lang).weekdays.fri
      for (const [id, words] of [
        ['h3-sat-o', he.opens(sat)],
        ['h3-fri-c', he.required(fri)],
        ['h3-slot', he.slot_minutes],
      ] as const) {
        expect(opt).toMatch(
          new RegExp(`id="${id}"[^>]*aria-invalid="true" aria-describedby="${id}-e"`),
        )
        expect(opt).toContain(`id="${id}-e"`)
        expect(text(opt)).toContain(words)
        expect(body(html)).toContain(`<a href="#${id}">`)
      }
      const name = lang === 'fa' ? 'بینایی‌سنج نمونه' : 'Sample Optometrist'
      expect(text(html)).toContain(he.of(name))
      // The old one-sentence-for-all is gone.
      expect(text(html)).not.toContain(he.hours)
    }
  })
})

describe('bugs cr-8-sit6-functional-1, -regression-1 (R80, BA-73): the doctor’s mark on the day row', () => {
  it('"No charge" and "Fee adjusted" with the doctor and the percentage, in both languages', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'portal-staff-visits')
      const f = dict(lang).visit.fee
      const free = text(rowOf(lang, html, '16:15'))
      expect(free).toContain(f.free)
      expect(free).toContain(lang === 'fa' ? '(دکتر احمدعلی فردوسی' : '(Dr Ahmadali Ferdousi')
      const adj = text(rowOf(lang, html, '16:00'))
      expect(adj).toContain(f.adjust)
      expect(adj).toContain(lang === 'fa' ? '۳۰٪' : '30%')
    }
  })
})

describe('bugs cr-8-sit6-functional-2, -regression-3 (R79, DS-77): the payment words', () => {
  it('unpaid is "Not paid", part is "Partly paid", as in the design’s word table', () => {
    expect(staffFa.visit.payment.unpaid).toBe('پرداخت نشد')
    expect(staffEn.visit.payment.unpaid).toBe('Not paid')
    expect(staffEn.visit.payment.part).toBe('Partly paid')
  })
  it('a recorded "not paid" reads so; a checked-in row with no payment says that none is recorded', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'portal-staff-visits')
      const v = dict(lang).visit
      const none = `${v.facts.payment} ${v.notRecorded}`
      expect(text(rowOf(lang, html, '16:30'))).toContain(v.payment.unpaid)
      expect(text(rowOf(lang, html, '16:30'))).not.toContain(none)
      expect(text(rowOf(lang, html, '16:15'))).toContain(none)
      // A booked row has no payment words.
      expect(text(rowOf(lang, html, '16:45'))).not.toContain(none)
    }
  })
})

describe('bug cr-8-sit5-functional-1 (R70, 1.14.0): link before the day', () => {
  it('the button reads "link" when arrives is false, and "check in" otherwise', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      expect(text(page(lang, 'link-before-day'))).toContain(v.thisOneLink)
      expect(text(page(lang, 'link-before-day'))).not.toContain(v.thisOne)
      expect(text(page(lang, 'link'))).toContain(v.thisOne)
    }
  })
  it('the notice `linked` says the booking stays booked', () => {
    expect(portalDict('en').notices.linked).toContain('Booked')
    expect(portalDict('fa').notices.linked).toContain('«ثبت شده»')
  })
})

describe('bugs cr-8-sit5-functional-2, -regression-1 (R31, WCAG 2.4.4): no phone, no phone link', () => {
  it('the day row of a person with no phone has no tel: link and no "From outside Iran"', () => {
    for (const lang of LANGS) {
      const r = rowOf(lang, page(lang, 'portal-staff-visits'), '17:30')
      expect(r).not.toBe('')
      expect(r).not.toContain('href="tel:')
      expect(text(r)).not.toContain(dict(lang).row.abroad)
    }
  })
  it('the link page leaves the phone out', () => {
    for (const lang of LANGS)
      expect(body(page(lang, 'link-long-name'))).not.toContain('class="tel"></bdi>')
  })
})

describe('bug cr-8-sit5-regression-4 (DS-52): a long name on the link page wraps', () => {
  it('the booking’s name may break, and a notice’s text may shrink', () => {
    for (const lang of LANGS)
      expect(body(page(lang, 'link-long-name'))).toMatch(/<b><bdi class="name-wrap">/)
    const css = readFileSync(join(import.meta.dirname, '../src/styles/parts.css'), 'utf8')
    expect(css).toMatch(
      /\.notice > :not\(\.icon, \.vh\) \{\s*min-width: 0;\s*overflow-wrap: anywhere;/,
    )
  })
})

describe('suggestions of SIT round 5', () => {
  it('cr-8-sit5-accessibility-4: a refused "go to date" has a summary that takes focus and links to the field', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-visits-go-invalid'))
      expect(html).toMatch(/<div class="errsum" role="alert" tabindex="-1" data-focus="summary">/)
      expect(html).toContain('<a href="#g-month">')
    }
  })
  it('cr-8-sit5-accessibility-5: "Give to another doctor" is 44 px high', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/styles/portal.css'), 'utf8')
    expect(css).toMatch(/\.move > summary \{[^}]*min-height: 44px;/)
  })
  it('cr-8-sit5-accessibility-6: the date and doctor form is not printed', () => {
    for (const lang of LANGS)
      expect(body(page(lang, 'portal-staff-visits'))).toContain('<div class="vctl noprint">')
  })
  it('cr-8-sit5-accessibility-3, -mobile-3, -regression-2: a row action uses the answer it fetched', () => {
    const js = readFileSync(join(import.meta.dirname, '../src/scripts/forms.js'), 'utf8')
    const act = /const act = async[\s\S]*?\n {4}\}\n/.exec(js)?.[0] ?? ''
    // The page is not fetched a second time when it is the same page, and a 409 is shown.
    expect(act).toContain('swap(')
    // (cr-8 cycle 16, bug cr-8-sit10-accessibility-2) a 422 is shown in place too
    expect(act).toContain('/^4(09|22)$/.test(res.status)')
  })
})
