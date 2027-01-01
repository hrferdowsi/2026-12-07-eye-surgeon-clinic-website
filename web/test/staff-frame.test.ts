// (cr-8-T14a) The cr-7 staff pages in the portal chrome, Persian and English, from the fixtures:
// every renderer takes either chrome; the English pages are left to right with Gregorian dates,
// Latin digits and /en/ paths; a doctor gets no book, cancel, edit, delete, closure or
// call-request control (change request cr7-staff-route-actions); the requests page has its
// three tabs; the cr-7 chrome still renders the cr-7 frame; the portal page budget.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite, type BuildResult } from '../src/build/build.js'
import {
  portalStaffChromeOf,
  type ChromeOf,
  portalStaffStates,
  staffStates,
} from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-staff-frame-'))
const LANGS: CoreLang[] = ['fa', 'en']
let renderer: WebRenderer
let outDir: string
let build: BuildResult
const pages = new Map<string, string>()

beforeAll(async () => {
  outDir = tmp()
  build = await buildSite({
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
const body = (html: string) => html.slice(html.indexOf('<body'))
/** Every link but the language switch (hreflang), which leads to the other language's page. */
const hrefs = (html: string) =>
  [...body(html).matchAll(/<a\b([^>]*)>/g)]
    .map((m) => m[1] ?? '')
    .filter((attrs) => !/\shreflang=/i.test(attrs))
    .map((attrs) => /\shref="([^"]+)"/.exec(attrs)?.[1] ?? '')
    .filter((h) => h !== '')
/** The labels of every button and link. */
const controls = (html: string) =>
  [...body(html).matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) =>
    (m[2] ?? '').replace(/<[^>]+>/g, '').trim(),
  )
const actions = (html: string) =>
  [...body(html).matchAll(/<form\b[^>]*\saction="([^"]+)"/g)].map((m) => m[1] ?? '')
const text = (html: string) =>
  body(html)
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/g, ' ')
const br = (s: string) =>
  brotliCompressSync(Buffer.from(s), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length

const CR7_STATES = staffStates(testConfig('sample'))
  .map((s) => s.id.replace(/^staff-/, ''))
  .filter((id) => !id.startsWith('signin'))

describe('cr-8-T14a: every cr-7 staff state in the portal chrome', () => {
  it('has each cr-7 state (sign-in aside) as an assistant in both languages', () => {
    for (const lang of LANGS)
      for (const id of CR7_STATES) expect(pages.has(`${lang}/portal-staff-${id}`), id).toBe(true)
  })

  it('is a portal document in chrome.lang: direction, the portal header and sections, forms.js and session.js', () => {
    for (const lang of LANGS)
      for (const id of CR7_STATES) {
        const html = page(lang, `portal-staff-${id}`)
        expect(html, id).toContain(`<html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}"`)
        expect(html, id).toContain('class="staff portal"')
        expect(html, id).toContain('<details class="me"')
        expect(html, id).toContain(`aria-label="${portalDict(lang).navStaff}"`)
        expect(html, id).toMatch(/<script[^>]+src="\/assets\/forms\.[^"]+\.js"/)
        expect(html, id).toMatch(/<script[^>]+src="\/assets\/session\.[^"]+\.js"/)
        expect(html, id).toContain('data-staff-main=""')
        expect(html, id).toContain('data-notice="staff-failed"')
        // The cr-7 frame's own header is gone.
        expect(html, id).not.toContain('class="staff-who"')
      }
  })

  it('marks the section of each page: visits, requests, office hours', () => {
    const current = (html: string) =>
      /<nav class="tabs"[^>]*>[\s\S]*?<a href="([^"]+)" aria-current="page"/.exec(html)?.[1]
    for (const lang of LANGS) {
      expect(current(page(lang, 'portal-staff-day'))).toBe(portalPaths.staff.today(lang))
      expect(current(page(lang, 'portal-staff-requests'))).toBe(portalPaths.staff.requests(lang))
      expect(current(page(lang, 'portal-staff-closures'))).toBe(portalPaths.staff.doctors(lang))
      expect(current(page(lang, 'portal-staff-week'))).toBe(portalPaths.staff.doctors(lang))
    }
  })

  it('English: Gregorian dates, Latin digits only, the English words and /en/ staff paths', () => {
    const day = page('en', 'portal-staff-day')
    expect(text(day)).toContain('Saturday 12 December 2026')
    expect(text(day)).toContain(staffEn.day.free)
    expect(text(day)).toContain('+98 912 000 0011')
    for (const id of CR7_STATES) {
      const html = page('en', `portal-staff-${id}`)
      // Patients' names and notes are Persian in the fixtures; no digit of the page is.
      expect(text(html), id).not.toMatch(/[۰-۹]/)
      expect(text(html), id).not.toContain('ساعت')
      for (const href of [...hrefs(html), ...actions(html)].filter((h) => h.includes('/staff/')))
        expect(href, `${id}: ${href}`).toMatch(/^\/en\/staff\//)
    }
  })

  it('Persian: the Persian calendar and digits and root paths, as in cr-7', () => {
    const day = page('fa', 'portal-staff-day')
    expect(text(day)).toContain('شنبه ۲۱ آذر ۱۴۰۵')
    expect(text(day)).toContain(staffFa.day.free)
    for (const href of [...hrefs(day), ...actions(day)].filter((h) => h.includes('/staff/')))
      expect(href).toMatch(/^\/staff\//)
  })

  it('shows the ceilings', () => {
    for (const lang of LANGS) {
      const paused = page(lang, 'portal-staff-day-paused')
      const t = lang === 'fa' ? staffFa : staffEn
      expect(paused).toContain(t.bookingsPaused)
      expect(paused).toContain(t.requestsPaused)
    }
  })
})

describe('cr-8-T14a, W13 (design-spec "Staff", bug cr-7-sit1-regression-1): the cr-7 notice after an action under the portal chrome', () => {
  /** The text of every role="status" element in main, outside templates. */
  const statuses = (html: string) => {
    const main = /<main\b[\s\S]*?<\/main>/.exec(html)?.[0] ?? ''
    return [
      ...main
        .replace(/<template\b[\s\S]*?<\/template>/g, '')
        .matchAll(/<(p|div)\b[^>]*role="status"[^>]*>([\s\S]*?)<\/\1>/g),
    ].map((m) =>
      (m[2] ?? '')
        // (cr-11-T117) the hidden word of the message's kind
        .replace(/<span class="vh">[^<]*<\/span>/, '')
        .replace(/<[^>]+>/g, '')
        .trim(),
    )
  }
  it('the fixture chrome is as the backend sends it: both StaffChromeVM and PortalChromeVM, with done set', () => {
    const chrome = portalStaffChromeOf('en', 'assistant')({ done: 'deleted' })
    expect('me' in chrome && 'lang' in chrome).toBe(true)
    expect('done' in chrome && chrome.done).toBe('deleted')
  })
  it('after a correction: the cr-7 sentence in one role=status notice, in the page language', () => {
    for (const lang of LANGS) {
      const t = lang === 'fa' ? staffFa : staffEn
      expect(statuses(page(lang, 'portal-staff-day-corrected')), lang).toEqual([t.done.corrected])
    }
  })
  it('after a booking is deleted: the booking sentence, never the generic portal one', () => {
    for (const lang of LANGS) {
      const t = lang === 'fa' ? staffFa : staffEn
      expect(statuses(page(lang, 'portal-staff-day-deleted')), lang).toEqual([t.done.deleted])
    }
  })
  it('after a request is deleted, on the requests tab: the request sentence', () => {
    for (const lang of LANGS) {
      const t = lang === 'fa' ? staffFa : staffEn
      expect(statuses(page(lang, 'portal-staff-requests-deleted')), lang).toEqual([
        t.done.requestDeleted,
      ])
    }
  })
  it('a portal notice that is not a cr-7 done still shows (the generic notice is kept for others)', () => {
    const saved: ChromeOf = (extra) => ({
      ...portalStaffChromeOf('fa', 'assistant')(extra),
      notice: 'saved',
    })
    const state = staffStates(testConfig('sample'), saved, 'saved').find(
      (x) => x.id === 'saved-day',
    )
    const html = state?.render(renderer) ?? ''
    expect(statuses(html)).toEqual([portalDict('fa').notices.saved])
  })
})

describe('cr-8-T14a criterion 3: the requests page has three tabs', () => {
  const tabs = (html: string) => {
    const nav = /<nav class="tabs tabs--sub" aria-label="([^"]+)">([\s\S]*?)<\/nav>/.exec(html)
    return {
      label: nav?.[1] ?? '',
      links: [...(nav?.[2] ?? '').matchAll(/<a href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/g)].map(
        (m) => ({ href: m[1], current: (m[2] ?? '').includes('aria-current'), text: m[3] ?? '' }),
      ),
    }
  }
  it('call requests (current), change requests and requests to the admin, in each language and role', () => {
    for (const lang of LANGS)
      for (const id of [
        'portal-staff-requests',
        'portal-doctor-requests',
        'portal-admin-requests',
      ]) {
        const t = lang === 'fa' ? staffFa : staffEn
        const { label, links } = tabs(page(lang, id))
        expect(label, id).toBe(t.requestTabs.label)
        expect(
          links.map((l) => l.href),
          id,
        ).toEqual([
          portalPaths.staff.requests(lang),
          portalPaths.staff.changeRequests(lang),
          portalPaths.staff.adminRequests(lang),
        ])
        expect(links.map((l) => l.current)).toEqual([true, false, false])
        expect(links[2]?.text, id).toContain(
          id === 'portal-admin-requests' ? t.requestTabs.admin : t.requestTabs.adminOwn,
        )
      }
  })
  it('counts the call and change requests beside their tabs (DS-76)', () => {
    const { links } = tabs(page('en', 'portal-staff-requests'))
    expect(links[0]?.text).toContain('class="count"')
    expect(links[1]?.text).toContain('class="count"')
  })
  it('the closures and week pages have the Office hours tabs, not for a doctor', () => {
    expect(tabs(page('en', 'portal-staff-closures')).label).toBe(staffEn.hoursTabs.label)
    expect(tabs(page('fa', 'portal-staff-week')).label).toBe(staffFa.hoursTabs.label)
    expect(tabs(page('en', 'portal-doctor-week')).label).toBe('')
  })
})

describe('cr-8-T14a criterion 2: a doctor sees no book, cancel, edit, delete, closure or call-request control', () => {
  const DOCTOR = ['day', 'day-empty', 'requests', 'find', 'week', 'closures']
  it('has the doctor states in both languages', () => {
    for (const lang of LANGS)
      for (const id of DOCTOR) expect(pages.has(`${lang}/portal-doctor-${id}`), id).toBe(true)
  })
  it('no link or form to a booking, closure or request action, no dialog link, no action words', () => {
    for (const lang of LANGS) {
      const t = lang === 'fa' ? staffFa : staffEn
      const words = [
        t.day.add,
        t.day.closeTime,
        t.day.confirm,
        t.day.reopenTime,
        t.day.reopenSpan,
        t.requests.markCalled,
        t.requests.toBooking,
        t.requests.close,
        t.closures.submit,
        t.closures.reopen,
      ]
      for (const id of DOCTOR) {
        const html = page(lang, `portal-doctor-${id}`)
        const all = [...hrefs(html), ...actions(html)]
        expect(
          all.filter((h) =>
            /\/staff\/(bookings|closures|requests\/\d+)\b|\/staff\/(bookings|requests)\/\d+\/(edit|delete|cancel|confirm|book|called|closed)\//.test(
              h,
            ),
          ),
          `${lang}/${id}`,
        ).toEqual([])
        expect(html, `${lang}/${id}`).not.toContain('data-dialog-link')
        expect(html, `${lang}/${id}`).not.toContain('class="row__act"')
        const labels = controls(html)
        for (const w of words) expect(labels, `${lang}/${id}: ${w}`).not.toContain(w)
      }
    }
  })
  it('the same states as an assistant do have those controls (the test can fail)', () => {
    const html = page('en', 'portal-staff-day')
    expect(html).toContain('data-dialog-link')
    expect(actions(html).some((a) => a.startsWith('/en/staff/closures/'))).toBe(true)
    expect(hrefs(html).some((h) => h.startsWith('/en/staff/bookings/new/'))).toBe(true)
    expect(actions(page('en', 'portal-staff-requests')).some((a) => a.endsWith('/called/'))).toBe(
      true,
    )
  })
})

describe('cr-8-T14a: StaffChromeVM keeps the cr-7 Persian frame until the type switch', () => {
  it('the cr-7 day is unchanged: the staff document, the cr-7 tabs and sign-out', () => {
    const state = staffStates(testConfig('sample')).find((s) => s.id === 'staff-day')
    const html = state?.render(renderer) ?? ''
    expect(html).toContain('<html lang="fa" dir="rtl"')
    expect(html).toContain('class="staff"')
    expect(html).toContain('class="staff-who"')
    expect(html).toContain(`aria-label="${staffFa.tabsLabel}"`)
    expect(html).toContain('action="/staff/sign-out/"')
    expect(html).not.toContain('staff-top__me')
  })
})

describe('bug cr-11-sit2-functional-3-01: every look-up of patients says where it stands', () => {
  it('data-place, one of the contract’s, on every state: without it the server answers 422', () => {
    const places = new Set<string>()
    for (const [id, html] of pages)
      for (const [root] of html.matchAll(
        /<div[^>]*data-combo="[^"]*\/suggest\/patients\/"[^>]*>/g,
      )) {
        const place = / data-place="([^"]*)"/.exec(root)?.[1] ?? ''
        expect(['find', 'visit', 'check_in', 'message', 'merge'], id).toContain(place)
        places.add(place)
      }
    expect(places).toContain('message')
  })
})

describe('cr-8-T14a: budgets (standards section 10; a portal page)', () => {
  // (cr-8-T45) Brotli at the highest level on every state takes about 17 s alone and passed 30 s
  // when the whole suite ran in parallel: the time limit is the test's, the budget is unchanged.
  // (cr-11, standards 13h, architecture section 8) 28 kB for portal and staff pages, in place of
  // section 10's 25; tools/perf-budgets.mjs holds the built pages to the same number.
  it('HTML with its inlined stylesheet under 28 kB Brotli on every state', () => {
    for (const [id, html] of pages) expect(br(html), id).toBeLessThan(28_000)
  }, 300_000)
  it('forms.js and session.js together under 5 kB Brotli', () => {
    const js = (name: string) => {
      const served = build.manifest.assets[name]
      if (served === undefined) throw new Error(`no asset ${name}`)
      return br(readFileSync(join(outDir, 'public', served), 'utf8'))
    }
    expect(js('forms.js') + js('session.js')).toBeLessThan(5_000)
  })
})
