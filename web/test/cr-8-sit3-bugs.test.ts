// (cr-8 cycle 7) The web bugs of SIT rounds 2 and 3, each with the test that would have caught
// it, from the gallery states in Persian and English: test/bugs/<id>.md names the criterion.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { birthYearOf } from '../src/pages/staff/parts.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-sit3-'))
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
  const main = galleryStates(config).find((s) => s.id === 'booking')
  for (const lang of LANGS) {
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    // The routine page: the booking state with `calendar: 'routine'` (not a gallery state: the
    // preview has no rule for its form).
    const routine = main?.render(
      { ...renderer, booking: (vm, l) => renderer.booking({ ...vm, calendar: 'routine' }, l) },
      lang,
    )
    if (routine !== undefined) pages.set(`${lang}/booking-routine`, routine)
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of galleryStates(config)) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
const title = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const tag = (html: string, re: RegExp) => re.exec(body(html))?.[0] ?? ''

describe('bug cr-8-sit3-regression-2 (BA-48, openapi 1.11.0 P13): no password link while acting', () => {
  it('the acting chrome has no link to /password/; the plain chrome keeps it', () => {
    for (const lang of LANGS) {
      const href = `href="${portalPaths.password(lang)}"`
      expect(body(page(lang, 'portal-chrome-acting'))).not.toContain(href)
      expect(body(page(lang, 'portal-chrome-acting-patient'))).not.toContain(href)
      expect(text(page(lang, 'portal-chrome-acting'))).not.toContain(
        portalDict(lang).changePassword,
      )
      expect(body(page(lang, 'portal-chrome-assistant'))).toContain(href)
    }
  })
})

describe('bug cr-8-sit3-functional-1 (R60, P16): the birth year in the page calendar', () => {
  it('birth 1988-04-02 is 1367 on a Persian page and 1988 on an English one; birthYear only without birth', () => {
    expect(birthYearOf({ birth: '1988-04-02', birthYear: 1988 }, 'fa')).toBe(1367)
    expect(birthYearOf({ birth: '1988-04-02', birthYear: 1988 }, 'en')).toBe(1988)
    expect(birthYearOf({ birth: '1988-03-19', birthYear: 1988 }, 'fa')).toBe(1366)
    expect(birthYearOf({ birthYear: 2000 }, 'fa')).toBe(2000)
    expect(birthYearOf({ birth: null, birthYear: null }, 'en')).toBe(null)
  })
  it('the results and the similar step show «متولد ۱۳۶۷» and "Born 1988"', () => {
    for (const lang of LANGS) {
      const born = dict(lang).patients.born(lang === 'fa' ? '۱۳۶۷' : '1988')
      const wrong = dict(lang).patients.born('۱۹۸۸')
      for (const id of ['portal-staff-patients', 'record-similar']) {
        expect(text(page(lang, id))).toContain(born)
        expect(text(page(lang, id))).not.toContain(wrong)
      }
    }
  })
})

describe('bugs cr-8-sit3-accessibility-1, -2, -3: the Patients page', () => {
  it('-3: before a search, the Patients page: h1, the search, "Create a new record", the section current', () => {
    for (const lang of LANGS) {
      const t = dict(lang).patients
      const html = page(lang, 'portal-staff-patients-start')
      expect(body(html)).toMatch(new RegExp(`<h1[^>]*>${t.heading}</h1><p>[^<]+</p>`))
      expect(body(html)).toContain(`action="${portalPaths.staff.find(lang)}"`)
      expect(body(html)).toContain(`href="${portalPaths.staff.newPatient(lang)}"`)
      expect(body(html)).toMatch(
        new RegExp(`href="${portalPaths.staff.find(lang)}" aria-current="page"`),
      )
      // Nothing was searched: no results heading, no "nobody found", and no focus to move.
      expect(body(html)).not.toContain('id="find-p"')
      expect(text(html)).not.toContain(t.none)
      expect(body(html)).not.toContain('data-focus')
      // Not for a doctor (DS-60): the doctor's empty page has no create link.
      expect(body(page(lang, 'portal-doctor-patients-none'))).not.toContain(
        `href="${portalPaths.staff.newPatient(lang)}"`,
      )
    }
  })
  it('-2: the title is "Patients" in every state; the cr-7 chrome keeps "Find a booking"', () => {
    for (const lang of LANGS)
      for (const id of [
        'patients',
        'patients-none',
        'patients-short',
        'patients-start',
        'find',
        'find-invalid',
      ])
        expect(title(page(lang, `portal-staff-${id}`))).toMatch(
          new RegExp(`^${dict(lang).patients.heading} \\|`),
        )
  })
  it('-1: after a search the h1 takes focus; a refused search puts focus on its summary, the field invalid and described', () => {
    for (const lang of LANGS) {
      for (const id of ['patients', 'patients-none', 'find']) {
        const h1 = tag(page(lang, `portal-staff-${id}`), /<h1[^>]*>/)
        expect(h1).toContain('data-focus="heading"')
        expect(h1).toContain('tabindex="-1"')
      }
      const short = page(lang, 'portal-staff-patients-short')
      expect(tag(short, /<h1[^>]*>/)).not.toContain('data-focus')
      const sum = tag(short, /<div class="errsum"[^>]*>[\s\S]*?<\/div>/)
      expect(sum).toContain('data-focus="summary"')
      expect(sum).toContain('role="alert"')
      expect(sum).toContain('href="#f-q"')
      const input = tag(short, /<input[^>]*id="f-q"[^>]*>/)
      expect(input).toContain('aria-invalid="true"')
      expect(input).toMatch(/aria-describedby="[^"]*f-q-e/)
      expect(body(short)).toContain('id="f-q-e"')
      // The server's words, not the browser's bubble.
      expect(tag(short, /<form class="filters filters--lookup"[^>]*>/)).toContain('noValidate=""')
    }
  })
})

describe('bugs cr-8-sit3-accessibility-4, mobile-1, mobile-3: the new record', () => {
  it('-4: the Back link has the class that gives it 24 by 24 px; mobile-3: the form is noValidate', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'record-new')
      expect(tag(html, /<a class="backlink"[^>]*>/)).not.toBe('')
      expect(tag(html, /<form class="form staff-form new-record"[^>]*>/)).toContain('noValidate=""')
      expect(html).toMatch(/a\.backlink[^{]*\{[^}]*min-height: 44px/)
    }
  })
  it('mobile-1: the "record you want to create" line wraps; an email is shown as typed', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'record-similar-long')
      expect(body(html)).toContain('<p class="creating">')
      expect(html).toMatch(/\.creating bdi \{[^}]*overflow-wrap: anywhere/)
      expect(body(html)).toContain('maryam.hosseini.tehrani1368.sample@example.com')
    }
  })
  it('mobile-2: the staff main region has 16 px above its first line, as .portal-main', () => {
    expect(page('fa', 'record-new')).toMatch(/\.staff-main \{\s*padding-block-start: 16px/)
  })
})

describe('bug cr-8-sit2-accessibility-2: the sign-in refusal takes focus', () => {
  it('wrong, locked and expired: the message is focusable and marked for account.js; ended is not', () => {
    for (const lang of LANGS) {
      for (const id of ['portal-signin-wrong', 'portal-signin-locked', 'portal-signin-expired']) {
        const n = tag(page(lang, id), /<p class="notice notice--danger"[^>]*>/)
        expect(n).toContain('tabindex="-1"')
        expect(n).toContain('data-focus="summary"')
      }
      expect(body(page(lang, 'portal-signin-ended'))).not.toContain('data-focus')
    }
  })
})

describe('bug cr-8-sit2-functional-2: a staff login reissued (kind reset) reads as a staff login', () => {
  it('labelled as the sign-in email, the address as typed, the staff notice and slip line', () => {
    for (const lang of LANGS) {
      const a = portalDict(lang).account
      const html = page(lang, 'portal-otp-staff-reset')
      const sheet = tag(html, /<div class="otp"[\s\S]*?<\/dl>/)
      expect(text(sheet)).toContain(a.signInName)
      expect(text(sheet)).not.toContain(a.number)
      expect(sheet.replaceAll('<wbr/>', '')).toContain('doctor2@example.com')
      expect(text(html)).toContain(a.giveItStaff)
      expect(text(html)).not.toContain(a.giveIt)
      // (cr-11-T132, R51a) The paper names the email without giving it.
      const slip = tag(html, /<div class="slip slip--sign-in">[\s\S]*$/)
      expect(slip).not.toContain('@example.com')
      for (const l of LANGS) {
        const own = portalDict(l).account
        expect(text(slip)).toContain(own.slip.page)
        expect(text(slip)).toContain(own.slip.ownEmail)
        expect(text(slip)).not.toContain(own.number)
      }
      // A patient's reset keeps the patient wording.
      expect(text(page(lang, 'portal-otp-desk'))).toContain(a.number)
    }
  })
})

describe('bug cr-8-sit2-functional-3: the routine booking form posts to /booking/routine/', () => {
  it('fa and en post to their routine path; the main page still posts to /booking/', () => {
    for (const lang of LANGS) {
      expect(tag(page(lang, 'booking-routine'), /<form class="booking"[^>]*>/)).toContain(
        `action="${portalPaths.bookingRoutine(lang)}"`,
      )
      expect(tag(page(lang, 'booking'), /<form class="booking"[^>]*>/)).toContain(
        `action="${lang === 'fa' ? '' : '/en'}/booking/"`,
      )
    }
  })
})

describe('bug cr-8-sit2-mobile-1: sign-in is a centred column (account.fa.html)', () => {
  it('the sign-in column has auto inline margins in the portal stylesheet', () => {
    expect(page('fa', 'portal-signin')).toMatch(
      /\.portal-main > \.signin \{\s*width: 100%;\s*margin-inline: auto/,
    )
  })
})
