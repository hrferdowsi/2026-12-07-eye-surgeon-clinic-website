// (cr-8-T19) The day list, check-in linking and the doctors' hours, from the gallery states in
// Persian and English: DS-67 (six status words; "Not linked to a record" beside a plain name; at
// most one filled button a row), DS-60 (a doctor's rows have no check-in, cancel, booking,
// closing or payment control), DS-68 (the link page), DS-69 ("another date or doctor"), the
// move control (openapi 1.9.0), the problem sentences, and bug cr-8-sit2-mobile-2.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates, staffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-day-checkin-'))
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
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  for (const s of staffStates(config)) pages.set(`cr7/${s.id}`, s.render(renderer))
})

const page = (lang: CoreLang | 'cr7', id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
/** The day's rows: each li of the list, booking rows only (they have a row__name). */
const rows = (html: string) =>
  [...body(html).matchAll(/<li class="row[^"]*">([\s\S]*?)<\/li>/g)]
    .map((m) => m[1] ?? '')
    .filter((r) => r.includes('row__name'))
/** Filled buttons: class "btn btn--s" exactly (not line, quiet or danger). */
const filled = (row: string) => [...row.matchAll(/class="btn btn--s"/g)].length

describe('cr-8-T19 criterion 2, DS-67: every status is a word', () => {
  it('the six words, arrived with its time; cancelled as before', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit.status
      const t = text(page(lang, 'portal-staff-visits'))
      const time = lang === 'fa' ? '۱۶:۰۸' : '16:08'
      for (const w of [v.booked, v.arrived(time), v.in_exam, v.seen, v.no_show])
        expect(t).toContain(w)
      expect(t).toContain(dict(lang).day.cancelled)
    }
  })
  it('a booking with no record: "Not linked to a record", its name not a link, the typed number marked as not checked', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const r = rows(page(lang, 'portal-staff-visits')).find((x) => x.includes('سارا نادری'))
      expect(r).toBeDefined()
      expect(r).toContain(v.notLinked)
      expect(r).not.toMatch(/<a href="[^"]*\/staff\/patients\/\d+\/"[^>]*><bdi[^>]*>سارا نادری/)
      expect(text(r ?? '')).toContain(v.typedNumber(lang === 'fa' ? '۲۰۰۰۰۱۵' : '2000015'))
      // The note holding markup shows as text.
      expect(r).not.toContain('<script>')
    }
  })
  it('a linked booking: the name is a link to the record, with its patient number', () => {
    for (const lang of LANGS) {
      const r = rows(page(lang, 'portal-staff-visits'))[0] ?? ''
      expect(r).toMatch(new RegExp(`href="${portalPaths.staff.patient(lang, 11)}"`))
      expect(text(r)).toContain(dict(lang).visit.number)
    }
  })
  it('at most one filled button a row, and it is the next step for the status', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const all = rows(page(lang, 'portal-staff-visits'))
      for (const r of all) expect(filled(r)).toBeLessThanOrEqual(1)
      const next = (needle: string) => all.find((r) => r.includes(needle)) ?? ''
      expect(next(v.status.in_exam)).toMatch(new RegExp(`class="btn btn--s"[^>]*>${v.seenDo}<`))
      expect(next(v.status.arrived(lang === 'fa' ? '۱۶:۰۸' : '16:08'))).toMatch(
        new RegExp(`class="btn btn--s"[^>]*>${v.toExam}<`),
      )
      expect(next('سارا نادری')).toMatch(new RegExp(`class="btn btn--s"[^>]*>${v.checkIn}<`))
    }
  })
  it('check-in, state and move are POST forms with the csrf value and a back path to the day', () => {
    const html = body(page('en', 'portal-staff-visits'))
    for (const what of ['check-in', 'state', 'move'])
      expect(html).toMatch(
        new RegExp(`<form\\b[^>]*action="/en/staff/bookings/\\d+/${what}/" method="post"`),
      )
    expect(html).toContain('name="back" value="/en/staff/day/2026-12-12/"')
    expect(html).toContain('name="state" value="no_show"')
  })
})

describe('cr-8-T19: what the cr-7 day row showed stays (R31, R34 criterion 6, R35, BA-13, BA-18)', () => {
  const at1715 = (lang: CoreLang) =>
    rows(page(lang, 'portal-staff-visits')).find((r) =>
      text(r).includes(lang === 'fa' ? '۱۷:۱۵' : '17:15'),
    ) ?? ''
  it('a confirmed booking says "Confirmed", not "New"; an unconfirmed one says "New"', () => {
    for (const lang of LANGS) {
      const d = dict(lang).day
      expect(text(at1715(lang))).toContain(d.confirmed)
      expect(at1715(lang)).not.toContain('tag--new')
      const loose = rows(page(lang, 'portal-staff-visits')).find((x) => x.includes('سارا نادری'))
      expect(loose).toContain(`<span class="tag tag--new">${d.newTag}</span>`)
      expect(text(loose ?? '')).not.toContain(d.confirmed)
    }
  })
  it('the booking language, in bold when not Persian, and the desk source', () => {
    for (const lang of LANGS) {
      const r = dict(lang).row
      expect(at1715(lang)).toContain(`<b>${r.langs.ar}</b>`)
      expect(text(at1715(lang))).toContain(r.byOffice)
      const loose = rows(page(lang, 'portal-staff-visits')).find((x) => x.includes('سارا نادری'))
      expect(text(loose ?? '')).toContain(r.langs.fa)
      expect(text(loose ?? '')).not.toContain(r.byOffice)
    }
  })
})

describe('cr-8-T19 criterion 4, DS-60: a doctor’s day', () => {
  it('no check-in, no-show, cancel, phone-booking, closing, move or edit control; in for examination and seen remain', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const html = body(page(lang, 'portal-doctor-visits'))
      expect(html).not.toMatch(/\/check-in\/"/)
      expect(html).not.toMatch(/\/move\/"/)
      expect(html).not.toContain('value="no_show"')
      expect(html).not.toContain('data-dialog-link')
      expect(html).not.toMatch(/\/staff\/bookings\/new\//)
      expect(html).not.toMatch(/\/staff\/closures\/"/)
      expect(html).not.toMatch(/\/edit\/"/)
      expect(html).not.toMatch(/\/payment\/"/)
      expect(text(html)).toContain(v.toExam)
      expect(text(html)).toContain(v.seenDo)
    }
  })
})

describe('cr-8-T19: the day page around the list', () => {
  it('DS-69: "another date or doctor" is folded, a POST to /staff/day/go/ with three date fields and the doctor', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-visits'))
      const more = /<details class="more noprint">[\s\S]*?<\/details>/.exec(html)?.[0] ?? ''
      expect(more).toContain(`<summary>${dict(lang).visit.another}</summary>`)
      expect(more).toContain(`action="${portalPaths.staff.dayGo(lang)}"`)
      for (const n of ['year', 'month', 'day', 'doctor']) expect(more).toContain(`name="${n}"`)
      expect(more).toContain('value="all"')
      // Persian pages give the Persian calendar's date (P16): 21 Azar 1405.
      if (lang === 'fa') expect(more).toContain('value="۱۴۰۵"')
    }
  })
  it('a refused date opens the form, with the field invalid and described', () => {
    const html = body(page('en', 'portal-staff-visits-go-invalid'))
    expect(html).toContain('<details class="more noprint" open="">')
    expect(html).toMatch(/id="g-month"[^>]*aria-invalid="true"/)
    expect(html).toContain('value="13"')
  })
  it('the problem sentence (openapi 1.9.0) is an alert that takes focus', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-visits-problem'))
      expect(html).toMatch(
        /<div class="notice notice--danger" role="alert" tabindex="-1" data-focus="summary">/,
      )
      expect(text(html)).toContain(dict(lang).visit.problems.not_linked)
    }
  })
  it('the list of every doctor names each row’s doctor; one doctor’s day names the doctor once and links to its own days', () => {
    const all = text(page('en', 'portal-staff-visits'))
    expect(all).toContain('Doctor: Sample Optometrist')
    const one = body(page('en', 'portal-staff-visits-doctor'))
    expect(one).toContain('href="/en/staff/day/2026-12-09/1/"')
    expect(text(one)).not.toContain('Doctor: Sample Optometrist')
  })
})

describe('cr-8-T19, DS-68: which record is this booking?', () => {
  it('the booking, the likely records with what matched, "check in" as POST with the patient id, a search and "create"', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const html = body(page(lang, 'link'))
      expect(html).toContain(`<h1 tabindex="-1" data-focus="heading">${v.linkHeading}</h1>`)
      expect(text(html)).toContain('سارا نادری')
      expect(text(html)).toContain(v.matched)
      const checks = [
        ...html.matchAll(/<form class="act" action="([^"]+)" method="post">([\s\S]*?)<\/form>/g),
      ]
      expect(checks.length).toBe(2)
      for (const c of checks) {
        expect(c[1]).toMatch(/\/staff\/bookings\/\d+\/link\/$/)
        expect(c[2]).toMatch(/name="patient" value="\d+"/)
        expect(c[2]).toContain('name="csrf"')
      }
      expect(filled(html.slice(html.indexOf('ci-found'), html.indexOf('ci-s')))).toBe(1)
      expect(html).toMatch(/role="search"[^>]*action="[^"]*\/link\/" method="post"/)
      expect(html).toMatch(/href="[^"]*\/staff\/bookings\/\d+\/new-patient\/"/)
    }
  })
  it('with nothing likely and nothing found: the sentences, and "create" becomes the filled button', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const html = body(page(lang, 'link-none'))
      expect(text(html)).toContain(v.likelyNone)
      expect(text(html)).toContain(v.resultsNone)
      expect(html).toMatch(/<a class="btn" href="[^"]*\/new-patient\/"/)
    }
  })
  it('a problem (409) is an alert that takes focus in place of the heading', () => {
    const html = body(page('en', 'link-problem'))
    expect(text(html)).toContain(staffEn.visit.linkProblems.already_linked)
    expect(html).toContain('data-focus="summary"')
    expect(html).not.toContain('data-focus="heading"')
  })
})

describe('cr-8-T19: the doctors’ hours (staff.fa.html#hours)', () => {
  it('a table with a header row; doctor 1 read-only; another doctor’s form posts its weekdays and slot length', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'doctors'))
      expect(html).toContain('<table class="tbl">')
      expect(html).toContain('<th scope="col">')
      expect(text(html)).toContain(dict(lang).visit.fixed)
      expect(text(html)).toContain(dict(lang).visit.noHours)
      expect(html).not.toContain(`action="${portalPaths.staff.hours(lang, 1)}"`)
      const form = new RegExp(
        `<form class="form hours"[^>]*action="${portalPaths.staff.hours(lang, 3)}" method="post"`,
      )
      expect(html).toMatch(form)
      for (const n of ['sat_opens', 'sat_closes', 'fri_opens', 'fri_closes', 'slot_minutes'])
        expect(html).toContain(`name="${n}"`)
      // The hours section and its tab are current.
      expect(html).toMatch(
        new RegExp(`href="${portalPaths.staff.doctors(lang)}" aria-current="page"`),
      )
    }
  })
  it('a refused form: its summary first, taking focus; the form open', () => {
    const html = body(page('en', 'doctors-invalid'))
    expect(html).toMatch(/<div class="errsum" role="alert" tabindex="-1" data-focus="summary">/)
    expect(text(html)).toContain(staffEn.visit.hoursErrors.slot_minutes)
    expect(html).toMatch(/<details class="more" id="h-3" open="">/)
  })
})

describe('bug cr-8-sit2-mobile-2: the cancel dialog’s notice in the staff stylesheet', () => {
  it('the staff stylesheet has a padded, rounded, flex .notice, and keeps the danger colours after it', () => {
    const css = page('cr7', 'staff-cancel')
    expect(css).toMatch(
      /\.notice \{\s*display: flex;[^}]*padding: 14px 16px;[^}]*border-radius: 14px;/,
    )
    expect(css).toMatch(/\.notice\.notice--danger \{\s*background: var\(--danger-wash\)/)
    expect(css.indexOf('.notice.notice--danger {')).toBeGreaterThan(css.indexOf('.notice {\n'))
  })
})
