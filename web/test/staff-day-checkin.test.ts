// (cr-8-T19) The day list, check-in linking and the doctors' hours, from the gallery states in
// Persian and English: DS-67 (six status words; "Not linked to a record" beside a plain name; at
// most one filled button a row), DS-60 (a doctor's rows have no check-in, cancel, booking,
// closing or payment control), DS-68 (the link page), DS-69 ("another date or doctor"), the
// move control (openapi 1.9.0), the problem sentences, and bug cr-8-sit2-mobile-2.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates, staffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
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
    states: false,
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
/** (cr-11-T72) The day's bookings: each `li.visit` of the list, with both its drawings. */
const rows = (html: string) =>
  [...body(html).matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '')
/** The two drawings of one booking: the line from 64rem, and the row that opens below it. */
const drawings = (row: string): [string, string] => {
  const at = row.indexOf('<details class="v v--narrow')
  return [row.slice(0, at), row.slice(at)]
}
/** Filled buttons: class "btn btn--s" exactly (not line, quiet or danger). `row` is one drawing. */
const filled = (row: string) => [...row.matchAll(/class="btn btn--s"/g)].length

describe('cr-8-T19 criterion 2, DS-67: every status is a word', () => {
  it('the six words, arrived with its time; cancelled as before', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit.status
      const t = text(page(lang, 'portal-staff-visits'))
      const time = lang === 'fa' ? '۱۶:۰۸' : '16:08'
      expect(t).toContain(dict(lang).visit.arrivedAt(time))
      for (const w of [v.booked, v.arrived, v.in_exam, v.seen, v.no_show]) expect(t).toContain(w)
      expect(t).toContain(dict(lang).day.cancelled)
    }
  })
  it('a booking with no record: "Likely record" (cr-11-T129), its name not a link, the typed number marked as not checked', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const r = rows(page(lang, 'portal-staff-visits')).find((x) => x.includes('سارا نادری'))
      expect(r).toBeDefined()
      expect(r).toContain(v.match.likely)
      expect(r).not.toContain(v.notLinked)
      expect(r).not.toMatch(/<a href="[^"]*\/staff\/patients\/\d+\/"[^>]*><bdi[^>]*>سارا نادری/)
      expect(text(r ?? '')).toContain(`${lang === 'fa' ? '۲۰۰۰۰۱۵' : '2000015'} ${v.notChecked}`)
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
      for (const r of all) for (const d of drawings(r)) expect(filled(d)).toBeLessThanOrEqual(1)
      const next = (needle: string) => all.find((r) => r.includes(needle)) ?? ''
      expect(next(v.status.in_exam)).toMatch(new RegExp(`class="btn btn--s"[^>]*>${v.seenDo}<`))
      expect(next(`>${v.status.arrived}<`)).toMatch(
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
  it('only an unconfirmed booking carries the mark "Not confirmed yet" (BA-108, MK-58)', () => {
    for (const lang of LANGS) {
      const d = dict(lang).day
      expect(at1715(lang)).not.toBe('')
      expect(text(at1715(lang))).not.toContain(d.confirmed)
      expect(at1715(lang)).not.toContain('tag--new')
      const loose = rows(page(lang, 'portal-staff-visits')).find((x) => x.includes('سارا نادری'))
      expect(loose).toContain(`<span class="tag tag--new">${d.newTag}</span>`)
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
  it('DS-69, DS-115: the toolbar beside the heading holds the date and the doctor, always in view: a POST to /staff/day/go/', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-visits'))
      const bar = html.slice(html.indexOf('<div class="vbar"'), html.indexOf('<div class="vhead"'))
      expect(bar).toContain('<h1')
      expect(bar).not.toContain('<details')
      expect(bar).toContain(`action="${portalPaths.staff.dayGo(lang)}"`)
      for (const n of ['year', 'month', 'day', 'doctor']) expect(bar).toContain(`name="${n}"`)
      expect(bar).toContain('value="all"')
      // Persian pages give the Persian calendar's date (P16): 21 Azar 1405.
      if (lang === 'fa') expect(bar).toContain('value="۱۴۰۵"')
      // Nothing stands between the heading and the list.
      expect(html).toMatch(/<\/form><\/div><\/div><div class="vhead" aria-hidden="true">/)
    }
  })
  it('a refused date: the summary stands above the heading, the field invalid and described', () => {
    const html = body(page('en', 'portal-staff-visits-go-invalid'))
    expect(html.indexOf('class="errsum"')).toBeGreaterThan(0)
    expect(html.indexOf('class="errsum"')).toBeLessThan(html.indexOf('<div class="vbar"'))
    expect(html).toContain('<a href="#g-month">')
    expect(html).toMatch(/id="g-month"[^>]*aria-invalid="true"/)
    expect(html).toContain('value="13"')
  })
  it('the problem sentence (openapi 1.9.0) is an alert that takes focus', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-visits-problem'))
      expect(html).toMatch(
        /<div class="notice notice--danger" role="alert" tabindex="-1" data-focus="summary" autofocus="">/,
      )
      expect(text(html)).toContain(dict(lang).visit.problems.not_linked)
    }
  })
  it('the list of every doctor names each row’s doctor; one doctor’s day names the doctor in the heading and links to its own days', () => {
    const all = rows(page('en', 'portal-staff-visits'))
    expect(all.some((r) => r.includes('v__with"><bdi>Sample Optometrist'))).toBe(true)
    for (const r of all) expect(r).toContain('class="v__with"')
    const one = body(page('en', 'portal-staff-visits-doctor'))
    expect(one).toContain('href="/en/staff/day/2026-12-09/1/"')
    expect(/<h1[\s\S]*?<\/h1>/.exec(one)?.[0]).toContain('Dr Ahmadali Ferdousi')
    expect(rows(one).some((r) => r.includes('v__with"><bdi>Sample Optometrist'))).toBe(false)
  })
})

describe('cr-11-T39, T72 (R100, BA-108, BA-117, DS-115): one booking, one item, two drawings', () => {
  const STATES = ['portal-staff-visits', 'portal-staff-visits-busy', 'portal-doctor-visits']
  it('each booking is one <li> that holds both drawings, with the same name, time and status', () => {
    for (const lang of LANGS)
      for (const id of STATES) {
        const all = rows(page(lang, id))
        expect(all.length).toBe(id.endsWith('busy') ? 60 : 7)
        for (const r of all) {
          expect(r.match(/class="v v--wide/g)).toHaveLength(1)
          expect(r.match(/class="v v--narrow/g)).toHaveLength(1)
          const [w, n] = drawings(r)
          for (const what of [/v__time">([^<]+)/, /<bdi class="name-wrap">([^<]+)/])
            expect(what.exec(w)?.[1]).toBe(what.exec(n)?.[1])
          // Exactly one status tag in each drawing, the same one.
          const status = (d: string) => {
            const v = dict(lang)
            return [...Object.values(v.visit.status), v.day.cancelled].filter((x) =>
              text(d.replace(/<div class="v__act">[\s\S]*/, '')).includes(` ${x} `),
            )
          }
          expect(status(w)).toHaveLength(1)
          expect(status(n)).toEqual(status(w))
        }
      }
  })
  it('no id is on the page twice, and every label and aria reference points to one that exists', () => {
    for (const lang of LANGS)
      for (const id of [...STATES, 'portal-staff-visits-go-invalid']) {
        const html = page(lang, id)
        const ids = [...body(html).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] ?? '')
        expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([])
        const refs = [
          ...body(html).matchAll(/\s(?:for|aria-labelledby|aria-describedby)="([^"]+)"/g),
        ].flatMap((m) => (m[1] ?? '').split(' '))
        expect(refs.filter((x) => !ids.includes(x))).toEqual([])
      }
  })
  it('only the visit in examination stands open below 64rem', () => {
    for (const lang of LANGS)
      for (const r of rows(page(lang, 'portal-staff-visits')))
        expect(/v--narrow[^>]* open=""/.test(r)).toBe(r.includes('v--now'))
  })
  it('free times that follow one another are one folded line with their count and span', () => {
    const html = body(page('en', 'portal-staff-visits-busy'))
    expect(text(html)).toContain('3 open times (20:00 to 20:30)')
    expect(html.match(/class="vfold"/g)).toHaveLength(1)
    expect(text(page('en', 'portal-staff-visits'))).toContain('1 open time (17:00)')
    expect(text(page('fa', 'portal-staff-visits'))).toContain('۱ زمان خالی (۱۷:۰۰)')
  })
  it('the menu names the patient, and the seven words of the key are on the page', () => {
    const html = page('en', 'portal-staff-visits')
    expect(html).toContain('aria-label="More for سارا نادری"')
    const key = text(/<p class="tagkey noprint">[\s\S]*?<\/p>/.exec(html)?.[0] ?? '')
    for (const w of [...Object.values(staffEn.visit.status), staffEn.visit.key.notLinked])
      expect(key).toContain(w)
  })
  it('60 bookings with both drawings stay within 28 kB of HTML with its CSS (Brotli)', () => {
    for (const lang of LANGS) {
      const size = brotliCompressSync(page(lang, 'portal-staff-visits-busy')).length
      expect(size).toBeLessThanOrEqual(28_000)
    }
  })
})

describe('cr-8-T19, DS-68: which record is this booking?', () => {
  it('the booking, the likely records with what matched, "check in" as POST with the patient id, a search and "create"', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const html = body(page(lang, 'link'))
      expect(html).toContain(`<h1 tabindex="-1" data-focus="heading">${v.linkHeading}</h1>`)
      expect(text(html)).toContain('سارا نادری')
      expect(text(html)).toContain(v.match.same)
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
      // (cr-11-T89) "Create a new record" goes by POST.
      expect(html).toMatch(
        /<form class="btn-row" action="[^"]*\/staff\/bookings\/\d+\/new-patient\/" method="post"><input type="hidden" name="csrf"[^>]*\/><input type="hidden" name="start" value="on"\/><button class="btn btn--line"/,
      )
    }
  })
  it('with nothing likely and nothing found: the sentences, and "create" becomes the filled button', () => {
    for (const lang of LANGS) {
      const v = dict(lang).visit
      const html = body(page(lang, 'link-none'))
      expect(text(html)).toContain(v.likelyNone)
      expect(text(html).replaceAll('&quot;', '"')).toContain(
        portalDict(lang).combo.none.patients('ناشناس'),
      )
      expect(html).toMatch(/name="start" value="on"\/><button class="btn" type="submit"/)
    }
  })
  it('cr-11-T89, DS-145, BA-130: the look-up is this page’s search, filled from the booking, after the notice; without script it chooses nobody', () => {
    for (const lang of LANGS) {
      const w = portalDict(lang).combo
      const html = body(page(lang, 'link'))
      const form = /<form class="stack narrow" role="search"[\s\S]*?<\/form>/.exec(html)?.[0] ?? ''
      expect(form).toMatch(/action="[^"]*\/link\/" method="post"/)
      expect(form).toContain(`<label class="label" for="ci-q">${w.pick.label}</label>`)
      expect(form).toContain(w.pick.hint)
      expect(form).toMatch(/<input class="input" id="ci-q"[^>]*name="q" value="سارا نادری"/)
      expect(form).toMatch(/data-combo="[^"]*\/staff\/suggest\/patients\/" data-place="check_in"/)
      expect(form).toMatch(/data-picked="" hidden=""/)
      expect(form).toMatch(/<input type="hidden" disabled="" name="patient"[^>]*\/>/)
      // Enter without script runs the search: its button is the form's first submit button.
      expect(/<button[^>]*type="submit"[^>]*>/.exec(form)?.[0]).toContain('data-find=""')
      expect(form).toMatch(
        /value="on" data-do="create" name="start" formAction="[^"]*\/new-patient\/"/i,
      )
      expect(html.indexOf('class="notice')).toBeLessThan(html.indexOf('id="ci-q"'))
    }
  })
  it('cr-11-T89: the plain search keeps what was typed and lists the records; over the limit it says so', () => {
    for (const lang of LANGS) {
      const found = body(page(lang, 'link-results'))
      expect(found).toMatch(/id="ci-q"[^>]*name="q" value="نمونه"/)
      expect([...found.matchAll(/<form class="act"/g)]).toHaveLength(5)
      const limited = body(page(lang, 'link-limited'))
      expect(text(limited)).toContain(dict(lang).patients.limited)
      expect(limited).toMatch(/id="ci-q"[^>]*name="q" value="نمونه"/)
      expect(limited).not.toContain('id="ci-r"')
    }
  })
  it('a problem (409) is an alert that takes focus in place of the heading', () => {
    const html = body(page('en', 'link-problem'))
    expect(text(html)).toContain(staffEn.visit.linkProblems.already_linked)
    expect(html).toContain('data-focus="summary"')
    expect(html).not.toContain('data-focus="heading"')
  })
})

describe('cr-8-T19, cr-11-T145: the doctors’ hours (staff.fa.html#hours)', () => {
  it('a table with a header row; doctor 1 has no control (R20a); each other row leads to its page', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'doctors'))
      expect(html).toContain('<table class="tbl">')
      expect(html).toContain('<th scope="col">')
      expect(text(html)).toContain(dict(lang).visit.noHours)
      expect(html).not.toContain(portalPaths.staff.hours(lang, 1))
      for (const id of [2, 3]) expect(html).toContain(`href="${portalPaths.staff.hours(lang, id)}"`)
      expect(/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html).not.toContain('name="slot_minutes"')
      // The hours section and its tab are current.
      expect(html).toMatch(
        new RegExp(`href="${portalPaths.staff.doctors(lang)}" aria-current="page"`),
      )
    }
  })
})

describe('bug cr-8-sit2-mobile-2: the cancel dialog’s notice in the staff stylesheet', () => {
  it('the staff stylesheet has a padded, rounded, flex .notice, and keeps the danger colours after it', () => {
    const css = page('cr7', 'staff-cancel')
    expect(css).toMatch(
      /\.notice \{\s*display: flex;[^}]*padding: 14px 16px;[^}]*border-radius: 14px;/,
    )
    expect(css).toMatch(/\.notice--danger \{\s*background: var\(--danger-wash\)/)
    expect(css.indexOf('.notice--danger {')).toBeGreaterThan(css.indexOf('.notice {\n'))
  })
})
