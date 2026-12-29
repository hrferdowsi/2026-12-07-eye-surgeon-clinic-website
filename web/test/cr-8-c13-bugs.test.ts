// (cr-8 cycle 13) The web bugs of SIT round 7 and change request row-fee-reason, each with the
// test that would have caught it, in Persian and English: test/bugs/<id>.md names the criterion.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { patientDict } from '../src/i18n/patient.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c13-'))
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
  for (const lang of LANGS) {
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of portalStates())
      if (s.id.startsWith('portal-patient-')) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
const scripts = (html: string) => [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1])

describe('bug cr-8-sit7-accessibility-1 (R66, R51): "Make an account for the patient"', () => {
  it('is a plain POST, so the one-time password page it answers with is shown, script or not', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-none'))
      const form =
        /<form[^>]*>(?:(?!<\/form>)[\s\S])*name="op" value="own_login"[\s\S]*?<\/form>/.exec(m)?.[0]
      expect(form).toBeDefined()
      expect(form).not.toContain('data-staff-action')
      expect(form).toContain('method="post"')
      // "Unlink", which answers with this page again, stays in place.
      expect(main(page(lang, 'record-links'))).toMatch(
        /<form class="act" data-staff-action=""[^>]*>(?:(?!<\/form>)[\s\S])*value="remove"/,
      )
    }
  })
})

describe('bug cr-8-sit7-functional-1 (R91): the portal names the routine check and the check-up after an operation', () => {
  it('as the staff pages do, on the past list', () => {
    for (const lang of LANGS) {
      const m = text(main(page(lang, 'portal-patient-visits')))
      expect(m).toContain(dict(lang).row.routine)
      expect(m).toContain(dict(lang).row.postOp)
    }
  })
})

describe('bugs cr-8-T37-regression-1, cr-8-sit7-functional-4, -accessibility-7 (BA-75, DS-78): the details lines', () => {
  it('a line for landline, passport number, nationality and sex; empty ones say "Not given"', () => {
    for (const lang of LANGS) {
      const r = dict(lang).record
      const m = main(page(lang, 'portal-patient-details'))
      const terms = [...m.matchAll(/<dt>([^<]*)<\/dt>/g)].map((x) => x[1])
      for (const term of [r.landline, r.passport, r.nationality, r.sex])
        expect(terms).toContain(term)
      expect(patientDict(lang).notSet).toBe(lang === 'fa' ? 'ثبت نشده' : 'Not given')
    }
  })
  it('a waiting change to the empty landline is marked on its line', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'portal-patient-details'))
      const line = new RegExp(
        `<dt>${dict(lang).record.landline}</dt><dd[^>]*>([\\s\\S]*?)</dd>`,
      ).exec(m)?.[1]
      expect(line).toContain(t.notSet)
      expect(line).toContain(t.waitingTag)
    }
  })
})

describe('bugs cr-8-sit7-accessibility-2, -regression-1, -mobile-1 (WCAG 3.3.1): focus on the portal pages', () => {
  it('every signed-in patient page loads session.js, and session.js acts on data-focus', () => {
    for (const lang of LANGS)
      for (const id of ['add-refused', 'change-refused', 'cancel']) {
        const html = page(lang, `portal-patient-${id}`)
        expect(html).toContain('data-focus=')
        expect(scripts(html).some((s) => /session[^/]*\.js$/.test(s ?? ''))).toBe(true)
      }
    const js = readFileSync(join(import.meta.dirname, '../src/scripts/session.js'), 'utf8')
    expect(js).toContain('[data-focus="summary"]')
    expect(js).toContain('.focus()')
  })
})

describe('bug cr-8-sit7-accessibility-3 (WCAG 3.3.1): the record’s account forms refused', () => {
  it('the password form without the tick: a summary that takes focus, linking to the box', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-tick-one'))
      expect(m).toMatch(
        /<div class="errsum" role="alert" tabindex="-1" data-focus="summary">[\s\S]*?href="#issue-42-checked"/,
      )
      expect([...m.matchAll(/class="errsum"/g)].length).toBe(1)
    }
  })
  it('the link form refused: a summary, the field tied to its error; the link field not refilled by another form', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'record-links-unknown'))
      expect(m).toMatch(/class="errsum" role="alert" tabindex="-1" data-focus="summary"/)
      expect(m).toContain('href="#l-login"')
      expect(m).toMatch(/id="l-login"[^>]*aria-invalid="true"/)
      const tick = main(page(lang, 'record-links-tick-one'))
      expect(tick).toMatch(/id="l-login"[^>]*value=""/)
    }
  })
})

describe('bug cr-8-sit7-accessibility-4 (1.15.0 422): a login no patient account has', () => {
  it('the add form open, the typed login kept, the words beside the field and in the summary', () => {
    for (const lang of LANGS) {
      const w = dict(lang).rec
      const m = main(page(lang, 'record-links-unknown'))
      expect(m).toMatch(/<details class="more" open="">/)
      expect(m).toMatch(/id="l-login"[^>]*value="9999999"/)
      expect(m).toContain(`<p class="error" id="l-login-e">`)
      expect([...m.matchAll(new RegExp(w.linkUnknown, 'g'))].length).toBe(2)
    }
    expect(staffEn.rec.linkUnknown).toBe('No patient account has this number or email.')
  })
})

describe('change request row-fee-reason (R80, BA-73): the doctor and the reason on the day row', () => {
  it('"(Dr X: reason)" from fee.by and fee.why; the booking’s doctor alone when they are absent', () => {
    for (const lang of LANGS) {
      const f = dict(lang).visit.fee
      const html = main(page(lang, 'portal-staff-visits'))
      const reason = lang === 'fa' ? 'معاینهٔ پس از عمل' : 'check-up after an operation'
      const name = lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi'
      expect(text(html)).toContain(f.by(name, reason))
      expect(f.by(name)).toBe(`(${name})`)
    }
  })
})

describe('bug cr-8-sit7-functional-5 (DS-82): the latest shared entry on the home', () => {
  it('"Latest:" with the heading, the author and the date on the record card', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'portal-patient-home'))
      const card = /<section class="pcard" aria-labelledby="h-rec">([\s\S]*?)<\/section>/.exec(
        m,
      )?.[1]
      expect(card).toBeDefined()
      const words = text(card ?? '')
      expect(words).toContain(t.latest)
      // (bugs cr-8-sit9-functional-1, -mobile-2) the heading is a key, drawn as its word.
      expect(words).toContain(lang === 'fa' ? 'داروها' : 'Medications')
      expect(words).toContain(lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi')
      expect(words).toMatch(lang === 'fa' ? /۱۴۰۵/ : /2026/)
      // Without one, the card has only its link.
      const empty = main(page(lang, 'portal-patient-home-empty'))
      expect(text(empty)).not.toContain(t.latest)
    }
  })
})

describe('bug cr-8-sit7-mobile-4: the differences from the mockups', () => {
  it('"Phone the office" is an outlined button; the birth date has no weekday; the record’s two openers are outlined buttons; the password form has "Cancel"', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const s = dict(lang)
      const home = main(page(lang, 'portal-patient-home'))
      expect(home).toMatch(
        new RegExp(
          `<a class="btn btn--line btn--wrap" href="tel:[^"]+"><svg[\\s\\S]*?</svg>${t.phone}`,
        ),
      )
      const details = main(page(lang, 'portal-patient-details'))
      const birth =
        new RegExp(`<dt>${s.record.birth}</dt><dd>([^<]*)</dd>`).exec(details)?.[1] ?? ''
      expect(birth).not.toBe('')
      for (const day of lang === 'fa' ? ['شنبه', 'جمعه'] : ['day']) expect(birth).not.toContain(day)
      const rec = main(page(lang, 'record-details'))
      expect(rec).toContain(`<summary class="btn btn--line btn--s">${s.rec.edit}</summary>`)
      const links = main(page(lang, 'record-links'))
      expect(links).toContain(
        `<summary class="btn btn--line btn--s">${s.rec.linkAnother}</summary>`,
      )
      expect(links).toMatch(
        new RegExp(`class="btn btn--line btn--s" href="[^"]*/links/">${s.record.cancel}</a>`),
      )
    }
  })
})
