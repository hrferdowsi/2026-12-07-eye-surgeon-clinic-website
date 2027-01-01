// (cr-9-T4, cr-9-7) The cr-8 suggestions left for "Later", web half, and DS-88 to DS-92, each with
// the test that would have caught it, in Persian and English: test/bugs/<id>.md names the
// criterion. What the script and focus do with them is tested in e2e/cr-9-t4.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PORTAL_NAMES, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffChromeOf, portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { adminDict } from '../src/i18n/admin.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { portalDict } from '../src/i18n/portal.js'
import { notesDict } from '../src/i18n/notes.js'
import { homeDict } from '../src/i18n/home.js'
import { patientDict } from '../src/i18n/patient.js'
import { staffDict } from '../src/i18n/staff.js'
import { visitsDict } from '../src/i18n/visits.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-cr9t4-'))
const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const pages = new Map<string, string>()
const config = testConfig('sample')
let renderer: ReturnType<typeof createRenderer>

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
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  }
}, 300_000)

const whole = (lang: L, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
}
const page = (lang: L, id: string) => {
  const body = whole(lang, id)
  return body.slice(body.indexOf('<main'), body.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')

describe('bug cr-8-sit11-mobile-6 (admin.fa.html#history): the audit "What" column in words', () => {
  it('prints a decision and a raised kind in the page language, never the stored code', () => {
    for (const lang of LANGS) {
      const t = text(page(lang, 'admin-audit'))
      const ad = adminDict(lang)
      expect(t).toContain(`(${ad.requestStatus.declined})`)
      expect(t).toContain(`(${ad.requestStatus.done}`)
      expect(t).toContain(`(${ad.kinds.delete})`)
      expect(t).not.toMatch(/\((declined|done|delete)[),،]/)
    }
  })
})

/** The number in a link's count mark, read from Persian or Latin digits; 0 without one. */
const countIn = (link: string) => {
  const m = /<span class="count">([0-9۰-۹]+)/.exec(link)
  return m?.[1] ? Number(m[1].replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) : 0
}
describe('bug cr-8-audience-1-p1-6 (DS-76; contract 1.20.0 counts.adminRequests): the Requests counts add up', () => {
  it('each sub-tab shows its own count and the three make the section count, for each role', () => {
    for (const lang of LANGS)
      for (const id of [
        'portal-admin-requests',
        'own-requests',
        'change-requests',
        'portal-staff-requests',
        'portal-doctor-requests',
      ]) {
        const html = whole(lang, id)
        const sub = /<nav class="tabs tabs--sub"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1]
        expect(sub, `${lang}/${id}`).toBeDefined()
        const parts = (sub ?? '').match(/<a\b[\s\S]*?<\/a>/g) ?? []
        expect(parts).toHaveLength(3)
        const section = /<a\b[^>]*href="[^"]*\/staff\/requests\/"[^>]*>[\s\S]*?<\/a>/.exec(
          html.slice(0, html.indexOf('tabs--sub')),
        )?.[0]
        const sum = parts.reduce((n, a) => n + countIn(a), 0)
        expect(sum, `${lang}/${id}`).toBe(countIn(section ?? ''))
        expect(sum).toBeGreaterThan(0)
      }
  })
  it('the admin sees the admin requests count on its own sub-tab', () => {
    for (const lang of LANGS) {
      const sub = /<nav class="tabs tabs--sub"[^>]*>([\s\S]*?)<\/nav>/.exec(
        whole(lang, 'portal-admin-requests'),
      )?.[1]
      const last = (sub ?? '').match(/<a\b[\s\S]*?<\/a>/g)?.[2] ?? ''
      expect(countIn(last)).toBe(1)
    }
  })
})

it('bug cr-8-audience-1-p1-6: a non-zero adminRequests is drawn on the sub-tab too, whoever reads it', () => {
  for (const lang of LANGS) {
    const base = portalStaffChromeOf(lang, 'assistant')()
    const chrome = { ...base, counts: base.counts && { ...base.counts, adminRequests: 4 } }
    const html = renderer.staffPortal.adminRequests({
      chrome,
      items: [],
      filter: { kind: '', status: '', raisedBy: '' },
      form: { token: 't', values: {}, errors: [], problem: null },
    })
    const sub = /<nav class="tabs tabs--sub"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? ''
    const parts = sub.match(/<a\b[\s\S]*?<\/a>/g) ?? []
    expect(countIn(parts[2] ?? '')).toBe(4)
    expect(parts.reduce((n, a) => n + countIn(a), 0)).toBe(2 + 2 + 4)
  }
})

describe('bug cr-8-audience-1-p2-2 (1.20.0 StaffAdminRequestsVM.subject): a refused raise form names the patient', () => {
  it('the delete and merge forms sent back name the record by name and patient number', () => {
    for (const lang of LANGS)
      for (const id of ['own-requests-delete-refused', 'own-requests-raise-refused']) {
        const m = page(lang, id)
        const form = /<details class="more raise" open=""[\s\S]*?<\/details>/.exec(m)?.[0] ?? ''
        expect(form, `${lang}/${id}`).toContain('raise__subject')
        const t = text(form)
        expect(t).toContain(`${PORTAL_NAMES.mother.first} ${PORTAL_NAMES.mother.last}`)
        // the patient number, one run, in the page's digits
        expect(form).toMatch(/<bdi class="code" dir="ltr">[0-9۰-۹]{7}<\/bdi>/)
      }
  })
  it('a general request names no record', () => {
    for (const lang of LANGS) expect(page(lang, 'own-requests')).not.toContain('raise__subject')
  })
})

describe('bug cr-8-accessibility-p3-1 (Keyboard order; 1.20.0 StaffChromeVM.notice): the day list after a staff booking', () => {
  it('draws the notice with role="status" and marks its h1 for focus', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-staff-day-booked')
      expect(m).toMatch(
        new RegExp(`role="status"[^>]*>[\\s\\S]{0,400}${portalDict(lang).notices.booked}`),
      )
      expect(m).toMatch(/<h1 tabindex="-1" data-focus="heading">/)
    }
  })
  it('a plain day list keeps its h1 out of the focus order', () => {
    for (const lang of LANGS)
      expect(page(lang, 'portal-staff-day')).not.toContain('data-focus="heading"')
  })
})

describe('bug cr-8-audience-1-p3-1 (WCAG 3.3.1, 3.3.3): a guardian account that is not found', () => {
  it('says so beside the field and in the summary, naming the field, with the text kept', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'record-new-guardian-invalid')
      const words = staffDict(lang).record.errors.guardian?.invalid ?? ''
      expect(words).not.toBe('')
      const sum = /<div class="errsum"[\s\S]*?<\/div>/.exec(m)?.[0] ?? ''
      expect(text(sum)).toContain(text(words).trim())
      expect(sum).toContain('href="#p-guardian"')
      expect(m).toMatch(/<p class="error" id="p-guardian-e">[\s\S]*?<\/p>/)
      expect(text(/<p class="error" id="p-guardian-e">[\s\S]*?<\/p>/.exec(m)?.[0] ?? '')).toContain(
        text(words).trim(),
      )
      expect(m).toMatch(/id="p-guardian"[^>]*value="Maryam"|value="Maryam"[^>]*id="p-guardian"/)
      expect(text(m)).not.toContain(staffDict(lang).required)
    }
  })
})

describe('bugs cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2 (WCAG 3.3.1, 3.3.3; 1.20.0): the merge choose step refused', () => {
  it('keeps the numbers, focuses a summary and says beside each box what is wrong', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'admin-merge-choose-refused')
      const e = admin2Dict(lang).merge.errors
      const sum =
        /<div class="errsum" role="alert" tabindex="-1" data-focus="summary" autofocus="">[\s\S]*?<\/div>/.exec(
          m,
        )?.[0] ?? ''
      expect(sum).toContain('href="#mg-keep"')
      expect(sum).toContain('href="#mg-other"')
      expect(text(/<p class="error" id="mg-keep-e">[\s\S]*?<\/p>/.exec(m)?.[0] ?? '')).toContain(
        portalDict(lang).combo.choose,
      )
      expect(text(/<p class="error" id="mg-other-e">[\s\S]*?<\/p>/.exec(m)?.[0] ?? '')).toContain(
        e.other?.invalid,
      )
      expect(e.other?.invalid).toMatch(
        lang === 'fa' ? /پرونده‌ای با این شمارهٔ پرونده نیست/ : /No record has this patient number/,
      )
      const other = /<input[^>]*id="mg-other"[^>]*>/.exec(m)?.[0] ?? ''
      expect(other).toContain('value="9999999"')
      expect(other).toContain('aria-invalid="true"')
      expect(/<input[^>]*id="mg-keep"[^>]*>/.exec(m)?.[0]).toContain('aria-invalid="true"')
    }
  })
})

describe('bug cr-8-accessibility-p1-5 (S2; WCAG 3.3.1; 1.20.0): a refused reply in a conversation', () => {
  it('is drawn beside the reply box of the same thread, the text kept and the summary focusable', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'staff-thread-refused-typed')
      const reply = /<form class="thread__reply"[\s\S]*?<\/form>/.exec(m)?.[0] ?? ''
      expect(reply).toContain('name="thread" value=')
      expect(reply).toMatch(
        /<div class="errsum" role="alert" tabindex="-1" data-focus="summary" autofocus="">/,
      )
      expect(reply).toContain('href="#th-text"')
      expect(reply).toMatch(/<textarea[^>]*id="th-text"[^>]*aria-invalid="true"[^>]*>REPLY-KEPT/)
      expect(text(reply)).toContain(notesDict(lang).text.too_long)
      // never the new-message form of the list
      expect(m).not.toContain('name="to"')
    }
  })
})

describe('DS-88, BA-57 (bug cr-8-audience-2-p2-1; patient.fa.html#add-person, state P13): the relationship is asked', () => {
  it('opens with no relationship chosen, and each choice is required', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-patient-add')
      const radios = m.match(/<input[^>]*name="rel"[^>]*>/g) ?? []
      expect(radios).toHaveLength(4)
      for (const r of radios) {
        expect(r).not.toContain('checked')
        expect(r).toContain('required')
      }
    }
  })
  it('P13: the message under the choices, joined to the group, focus on the first, typed name and date kept', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-patient-add-no-rel')
      const words = patientDict(lang).errors.rel?.required ?? ''
      expect(words).toBe(
        lang === 'fa'
          ? 'نسبت این فرد با خودتان را انتخاب کنید.'
          : 'Choose how this person is related to you.',
      )
      const group = /<fieldset[^>]*id="a-rel-g"[^>]*>[\s\S]*?<\/fieldset>/.exec(m)?.[0] ?? ''
      expect(group).toMatch(/^<fieldset[^>]*aria-describedby="a-rel-e"/)
      expect(text(/<p class="error" id="a-rel-e">[\s\S]*?<\/p>/.exec(group)?.[0] ?? '')).toContain(
        words,
      )
      const radios = group.match(/<input[^>]*name="rel"[^>]*>/g) ?? []
      expect(radios[0]).toContain('id="a-rel"')
      expect(radios[0]).toContain('data-focus="field"')
      for (const r of radios) expect(r).toContain('aria-invalid="true"')
      expect(m).toContain('href="#a-rel"')
      expect(m).toMatch(
        new RegExp(
          `name="first"[^>]*value="${PORTAL_NAMES.son.first}"|value="${PORTAL_NAMES.son.first}"[^>]*name="first"`,
        ),
      )
      expect(m).toMatch(
        /name="birth_year"[^>]*value="(1342|1963)"|value="(1342|1963)"[^>]*name="birth_year"/,
      )
    }
  })
})

describe('bug cr-8-audience-2-p1-4 (F17 P11, F10 A11): patient forms sent offline keep the page', () => {
  it('every patient page loads account.js, holds the P11 notice once, and its forms are marked for it', () => {
    for (const lang of LANGS)
      for (const id of [
        'portal-patient-record',
        'portal-patient-change',
        'portal-patient-add',
        'portal-patient-book-time',
        'portal-patient-home',
        'portal-patient-visits',
      ]) {
        const html = whole(lang, id)
        const all = pages.get(`${lang}/${id}`) ?? ''
        expect(all, id).toMatch(/<script[^>]*src="[^"]*account[^"]*\.js"/)
        expect(all.match(/<template data-notice="offline">/g) ?? [], id).toHaveLength(1)
        expect(all).toContain(patientDict(lang).offline)
        const forms = (html.match(/<form\b[^>]*>/g) ?? []).filter(
          (f) =>
            !f.includes('role="search"') && !f.includes('/sign-out/') && !f.includes('signout'),
        )
        for (const f of forms.filter((x) => /action="[^"]*\/portal\//.test(x)))
          expect(f, `${id}: ${f}`).toContain('data-account=""')
      }
  })
})

describe('bug cr-8-audience-2-p1-6 (DS-66; patient.fa.html#book-time): the portal time step by week', () => {
  it('draws one block per week with earlier and later links that work without script', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-patient-book-time')
      const form = /<form[^>]*data-weeks=""[^>]*>[\s\S]*?<\/form>/.exec(m)?.[0] ?? ''
      const weeks = form.match(/data-week="\d+"/g) ?? []
      expect(weeks.length).toBeGreaterThan(1)
      expect(form).toContain('href="#week-2" data-pager="next"')
      expect(form).toContain('href="#week-1" data-pager="prev"')
      // without script nothing is hidden: every week is in the page
      expect(form).not.toMatch(/data-week="\d+"[^>]*hidden/)
    }
  })
})

/** The patient sections bar: the link to the record section. */
const recordTab = (html: string) =>
  /<nav class="tabs"[^>]*>[\s\S]*?<\/nav>/
    .exec(html)?.[0]
    .match(/<a\b[^>]*\/portal\/record\/"[\s\S]*?<\/a>/)?.[0] ?? ''
describe('DS-89, BA-70, BA-89 (bug cr-8-sit9-mobile-4 item 3; P2, P14): the waiting question', () => {
  it('counts the questions on the record tab of every patient page, and shows no mark at none', () => {
    for (const lang of LANGS) {
      expect(countIn(recordTab(whole(lang, 'portal-patient-home')))).toBe(1)
      expect(countIn(recordTab(whole(lang, 'portal-patient-record')))).toBe(1)
      expect(countIn(recordTab(whole(lang, 'portal-patient-home-questions')))).toBe(3)
      for (const id of [
        'portal-patient-home-surgery',
        'portal-patient-visits',
        'portal-patient-details',
      ])
        expect(recordTab(whole(lang, id)), id).not.toContain('class="count"')
    }
  })
  it('quotes a doctor’s question by title and surname, with the count and "Write an answer"', () => {
    for (const lang of LANGS) {
      const card =
        /<section class="pcard pcard--key" aria-labelledby="h-q">[\s\S]*?<\/section>/.exec(
          page(lang, 'portal-patient-home'),
        )?.[0] ?? ''
      const t = patientDict(lang)
      expect(countIn(card)).toBe(1)
      expect(text(card)).toContain(t.asked(lang === 'fa' ? 'دکتر فردوسی' : 'Dr Ferdousi'))
      expect(text(card)).toContain(lang === 'fa' ? 'سوزش یا قرمزی' : 'stinging or redness')
      expect(text(card)).not.toContain(t.andMore('').trim().slice(0, 2))
      expect(card).toContain(`>${t.answer}</a>`)
    }
  })
  it('P14: the office by name, the first 200 characters and "…", and "And {n-1} more."', () => {
    for (const lang of LANGS) {
      const card =
        /<section class="pcard pcard--key" aria-labelledby="h-q">[\s\S]*?<\/section>/.exec(
          page(lang, 'portal-patient-home-questions'),
        )?.[0] ?? ''
      const t = patientDict(lang)
      const v = (n: number) =>
        lang === 'fa' ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d) : String(n)
      expect(text(card)).toContain(
        t.asked(lang === 'fa' ? 'شیرین مرادی (مطب)' : 'Shirin Moradi (office)'),
      )
      const quoted = /<bdi dir="auto">([\s\S]*?)<\/bdi>/.exec(card)?.[1] ?? ''
      expect(quoted.startsWith('QSTART')).toBe(true)
      expect(quoted.endsWith('…')).toBe(true)
      expect(Array.from(quoted)).toHaveLength(201)
      expect(card).not.toContain('QEND')
      expect(text(card)).toContain(t.andMore(v(2)))
    }
  })
  it('with none waiting the card is the plain P2 one, and the text never reaches the title or an address', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-patient-home-surgery')
      expect(m).not.toContain('pcard--key')
      expect(text(m)).toContain(homeDict(lang).patient.messages.none)
      const all = pages.get(`${lang}/portal-patient-home-questions`) ?? ''
      expect(/<title>[^<]*<\/title>/.exec(all)?.[0]).not.toContain('QSTART')
      expect(all).not.toMatch(/(href|action)="[^"]*QSTART/)
    }
  })
})

describe('DS-90, BA-85, MK-50 (bug cr-8-sit10-mobile-7; staff.fa.html#rec-path, #followups): which check-up it is', () => {
  const rowOf = (m: string, n: number) => (m.match(/<li class="row"[\s\S]*?<\/li>/g) ?? [])[n] ?? ''
  it('"Check-ups due": the interval with the operation’s date, its year only in another year of that calendar', () => {
    const want = {
      fa: [
        'یک هفته پس از عمل\u0650 ۲۸ آذر',
        'یک هفته پس از عمل\u0650 ۷ دی',
        'یک ماه پس از عمل\u0650 ۲۴ اسفند ۱۴۰۴',
      ],
      en: [
        'One week after the operation of 19 December',
        'One week after the operation of 28 December 2025',
        'One month after the operation of 15 March',
      ],
    }
    for (const lang of LANGS) {
      const m = page(lang, 'staff-follow-ups-names')
      const w = visitsDict(lang).path
      want[lang].forEach((name, i) => {
        const t = text(rowOf(m, i))
        expect(t, `${lang} row ${String(i)}`).toContain(`${name} `)
      })
      // no year where the calendar's year is the same
      expect(text(rowOf(m, 0))).not.toMatch(/۱۴۰۵|2026/)
      expect(text(rowOf(m, 1))).not.toContain(lang === 'fa' ? '۱۴۰۴' : '2026')
      expect(text(rowOf(m, 2))).not.toContain(lang === 'fa' ? '۱۴۰۵' : '2026 ')
      // the plain label and the doctor's check-up never take a date; no operation date, no date
      expect(text(rowOf(m, 3))).toContain(w.kinds.post_op)
      expect(text(rowOf(m, 3))).not.toContain(w.ofOperation(w.kinds.post_op, '').trim())
      expect(text(rowOf(m, 4))).toContain(w.intervals.month_3)
      expect(text(rowOf(m, 4))).not.toContain(w.ofOperation(w.intervals.month_3, '').trim())
      expect(text(rowOf(m, 5))).toContain(w.kinds.requested)
      // the name stands after the phone in the row's second line
      const meta = /<p class="row__meta">[\s\S]*?<\/p>/.exec(rowOf(m, 0))?.[0] ?? ''
      expect(meta.indexOf('tel:')).toBeGreaterThan(-1)
      expect(meta.indexOf(w.intervals.week_1)).toBeGreaterThan(meta.indexOf('tel:'))
    }
  })
  it('the pathway names each check-up without a date; "Asked for by the doctor" replaces "Next step"', () => {
    for (const lang of LANGS) {
      const w = visitsDict(lang).path
      expect(w.kinds.requested).toBe(lang === 'fa' ? 'به درخواست پزشک' : 'Asked for by the doctor')
      const m = page(lang, 'record-path')
      const list =
        /<section class="stack" aria-labelledby="fu-h">[\s\S]*?<\/section>/.exec(m)?.[0] ?? ''
      const t = text(list)
      expect(t).toContain(w.intervals.day_1)
      expect(t).toContain(w.intervals.week_1)
      expect(t).toContain(w.kinds.requested)
      expect(t).not.toContain(w.ofOperation(w.intervals.week_1, '').trim())
    }
  })
})

describe('DS-92, BA-90 (architecture D43; staff.fa.html#rec-talk, #states8 S13): the record conversation by 50 lines', () => {
  const talk = (m: string) =>
    /<section class="stack" aria-labelledby="tk-h">[\s\S]*?<\/section>/.exec(m)?.[0] ?? ''
  it('with 50 lines or fewer there is no "Earlier messages" link', () => {
    for (const lang of LANGS) {
      const sec = talk(page(lang, 'record-talk'))
      expect(sec).not.toContain('/talk/before/')
      expect(text(sec)).not.toContain(notesDict(lang).talk.latest)
    }
  })
  it('with more: the line above the first entry links to the earlier page, ending at the heading', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang).talk
      const sec = talk(page(lang, 'record-talk-more'))
      const line = /<p class="small talkpage">[\s\S]*?<\/p>/.exec(sec)?.[0] ?? ''
      expect(text(line).trim()).toBe(`${w.latest} ${w.earlier}`)
      expect(line).toMatch(
        new RegExp(
          `href="${lang === 'fa' ? '' : '/en'}/staff/patients/\\d+/talk/before/400/#tk-h">${w.earlier}</a>`,
        ),
      )
      expect(sec.indexOf('talkpage')).toBeLessThan(sec.indexOf('<ol class="entries"'))
      expect(sec).toMatch(/<h2 id="tk-h" tabindex="-1">/)
      expect(sec.match(/<li /g) ?? []).toHaveLength(50)
      expect(sec).toContain('<form class="write"')
    }
  })
  it('an earlier page: its heading with focus, the dates, both links, no writing box, back after the last entry', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang).talk
      const sec = talk(page(lang, 'record-talk-older'))
      expect(sec).toMatch(
        new RegExp(`<h2 id="tk-h" tabindex="-1" data-focus="heading">${w.olderHeading}</h2>`),
      )
      expect(sec).not.toContain('<form class="write"')
      expect(sec).not.toContain('name="question"')
      expect(sec).toContain('/talk/before/350/#tk-h')
      const back =
        sec.match(
          new RegExp(`href="${lang === 'fa' ? '' : '/en'}/staff/patients/\\d+/talk/#tk-h"`, 'g'),
        ) ?? []
      expect(back).toHaveLength(2)
      expect(sec.lastIndexOf(w.back)).toBeGreaterThan(sec.lastIndexOf('</ol>'))
      expect(sec).toMatch(
        new RegExp(`<a class="btn btn--line btn--s" href="[^"]*/talk/#tk-h">${w.back}</a>`),
      )
      // across the Persian new year: both Persian dates carry the year; the English ones once
      const range = text(/<p class="small talkpage">[\s\S]*?<\/p>/.exec(sec)?.[0] ?? '')
      if (lang === 'fa') expect(range).toContain('از ۱۲ بهمن ۱۴۰۴ تا ۲ فروردین ۱۴۰۵.')
      else expect(range).toContain('From 1 February to 22 March 2026.')
    }
  })
  it('the earliest page: one date when all lines are of one day, and no "Earlier messages"', () => {
    for (const lang of LANGS) {
      const w = notesDict(lang).talk
      const sec = talk(page(lang, 'record-talk-oldest'))
      const range = text(/<p class="small talkpage">[\s\S]*?<\/p>/.exec(sec)?.[0] ?? '')
      expect(range).toContain(lang === 'fa' ? '۳ مهر ۱۴۰۵.' : '25 September 2026.')
      expect(range).not.toContain(lang === 'fa' ? 'از ' : 'From ')
      expect(sec).not.toContain('/talk/before/')
      expect(text(sec)).toContain(w.back)
    }
  })
  it('within one year the year stands once, at the end (marketing string 8)', () => {
    for (const lang of LANGS) {
      const range = text(
        /<p class="small talkpage">[\s\S]*?<\/p>/.exec(
          talk(page(lang, 'record-talk-older-year')),
        )?.[0] ?? '',
      )
      expect(range).toContain(
        lang === 'fa' ? 'از ۳ مهر تا ۳ آذر ۱۴۰۵.' : 'From 25 September to 24 November 2026.',
      )
    }
  })
})

describe('bug cr-8-audience-1-p1-2 (design-spec "Row buttons", "Who sees which control"; staff.fa.html#day): record payment from the day list', () => {
  it('arrived, in-examination and seen rows link to that visit’s payment form on the record, for the assistant', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'portal-staff-visits')
      const w = visitsDict(lang).payment
      const rows = m.match(/<li class="visit"[^>]*>[\s\S]*?<\/li>/g) ?? []
      const pays = rows.filter((r) => /\/visits\/#pay-\d+"/.test(r))
      expect(pays).toHaveLength(3)
      for (const r of pays)
        expect(r).toMatch(
          new RegExp(
            `href="${lang === 'fa' ? '' : '/en'}/staff/patients/\\d+/visits/#pay-\\d+">(${w.record}|${w.correct})</a>`,
          ),
        )
      // the seen row, already paid, says "Correct the payment"; the others "Record payment"
      expect(pays.some((r) => r.includes(`>${w.correct}</a>`))).toBe(true)
      expect(pays.some((r) => r.includes(`>${w.record}</a>`))).toBe(true)
      // booked, no-show and cancelled rows have none
      expect(rows.filter((r) => r.includes('#pay-')).length).toBe(3)
    }
  })
  it('a doctor’s day list has no payment control (DS-60)', () => {
    for (const lang of LANGS) expect(page(lang, 'portal-doctor-visits')).not.toContain('#pay-')
  })
  it('the summary of the record’s payment disclosure carries the id the link names', () => {
    for (const lang of LANGS)
      expect(page(lang, 'record-visits')).toMatch(
        /<summary class="btn btn--quiet btn--s" id="pay-\d+">/,
      )
  })
})

describe('DS-64 (bug cr-8-sit11-mobile-5; admin.fa.html#archive): archive and delete ask once more', () => {
  it('a button each, whose question names the record, says nothing is erased, asks a reason and "I am sure"', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      const m = page(lang, 'record-details-admin')
      const asks =
        m.match(
          /<details class="more ask" data-ask="" id="ad-(archive|delete)"[\s\S]*?<\/details>/g,
        ) ?? []
      expect(asks).toHaveLength(2)
      const [archive = '', del = ''] = asks
      expect(archive).toMatch(new RegExp(`<summary class="btn btn--line">${w.archive}</summary>`))
      expect(text(archive)).toContain(w.archiveText)
      expect(archive).toContain('name="reason"')
      expect(archive).toContain('name="sure"')
      expect(archive).toContain('data-ask-close="" hidden=""')
      expect(text(del)).toContain(w.deleteText)
      expect(text(del)).toContain(w.undo)
      // closed until asked
      expect(archive).not.toMatch(/^<details[^>]*open/)
    }
  })
  it('an archived record’s head has the notice, and "Bring the record back" for the admin only', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      const m = page(lang, 'record-details-admin-archived')
      const head = m.slice(0, m.indexOf('tabs--rec'))
      expect(text(head)).toContain(w.archivedNotice)
      expect(head).toMatch(/action="[^"]*\/restore\/"/)
      expect(head).toContain(`>${w.restoreNow}</button>`)
      // no archive question on an archived record; delete stays
      expect(m).not.toContain('id="ad-archive"')
      expect(m).toContain('id="ad-delete"')
      const other = page(lang, 'record-details-archived')
      expect(text(other.slice(0, other.indexOf('tabs--rec')))).toContain(w.archivedNotice)
      expect(other).not.toContain('/restore/')
    }
  })
})

describe('bug cr-8-sit11-functional-2 (WCAG 3.3.1; 1.20.0 request 422 with op): a refused request', () => {
  it('opens that action’s question with the message, the summary pointing at an element that exists', () => {
    for (const lang of LANGS) {
      const w = admin2Dict(lang).record
      const m = page(lang, 'record-details-admin-request-refused')
      const archive =
        /<details class="more ask" data-ask="" id="ad-archive" open=""[\s\S]*?<\/details>/.exec(
          m,
        )?.[0] ?? ''
      expect(archive).not.toBe('')
      expect(text(archive)).toContain(w.requestInvalid)
      const links = [...archive.matchAll(/<div class="errsum"[\s\S]*?href="#([^"]+)"/g)].map(
        (x) => x[1],
      )
      expect(links).toEqual(['ad-archive-request'])
      expect(m).toContain('id="ad-archive-request"')
      // the refused request is not sent again; the typed reason stays
      expect(archive).not.toContain('name="request"')
      expect(archive).toMatch(/<textarea[^>]*>x y<\/textarea>/)
      // never the details form's "fill in this field", never a link to #d-request
      expect(m).not.toContain('#d-request')
      expect(m).not.toMatch(/<form[^>]*id="d-form"[^>]*>[\s\S]*?class="errsum"/)
    }
  })
})

describe('bug cr-8-accessibility-p2-1 (Keyboard order): a send that keeps the page lands on its notice', () => {
  it('the notes, the conversation, "Send" to the admin and the patient’s reply post with #done', () => {
    const ends = (m: string, path: RegExp) =>
      (m.match(/<form\b[^>]*>/g) ?? []).filter((t) => path.test(t))
    for (const lang of LANGS) {
      for (const [id, path] of [
        ['record-care', /action="[^"]*\/care\/(#done)?"/],
        ['record-private', /action="[^"]*\/private\/(#done)?"/],
        ['record-talk', /action="[^"]*\/talk\/(#done)?"/],
        ['own-requests', /action="[^"]*\/admin-requests\/(#done)?"/],
        ['portal-patient-record', /action="[^"]*\/portal\/record\/reply\/(#done)?"/],
      ] as const) {
        const tags = ends(page(lang, id), path)
        expect(tags.length, id).toBeGreaterThan(0)
        for (const t of tags) expect(t, id).toContain('#done"')
      }
    }
  })
  it('the one-shot notice is the #done target, focusable, with role="status"', () => {
    for (const lang of LANGS)
      expect(page(lang, 'portal-patient-home-added')).toMatch(
        /<p class="notice notice--ok" role="status" id="done" tabindex="-1">/,
      )
  })
})

it('bug cr-8-audience-2-p1-3 (1.20.0 notice account_linked): linking an account says so, never the check-in words', () => {
  expect(portalDict('fa').notices.account_linked).toBe('حساب به پرونده وصل شد.')
  expect(portalDict('en').notices.account_linked).toBe('The account was linked to the record.')
  for (const lang of LANGS) {
    const n = portalDict(lang).notices
    expect(n.account_linked).not.toBe(n.linked)
    const base = portalStaffChromeOf(lang, 'assistant')()
    const html = renderer.staff.day({
      chrome: { ...base, notice: 'account_linked' },
      doctor: null,
      doctors: [],
      date: '2026-12-12',
      today: '2026-12-12',
      previous: '2026-12-11',
      next: '2026-12-13',
      officeDay: true,
      rows: [],
      counts: { booked: 0, free: 0, unconfirmed: 0 },
      problem: null,
      form: { token: '', values: {}, errors: [], problem: null },
    })
    expect(html).toMatch(new RegExp(`role="status"[^>]*>[\\s\\S]{0,300}${n.account_linked}`))
  }
})

describe('bug cr-9-functional-1 (MK-50, DS-90; StaffFollowUpsVM.today): the operation’s year against today', () => {
  const rowOf = (m: string, n: number) =>
    text((m.match(/<li class="row"[\s\S]*?<\/li>/g) ?? [])[n] ?? '')
  it('this year’s operation has no year, last year’s has it, and the two calendars can differ', () => {
    const want = {
      fa: [
        'یک هفته پس از عمل\u0650 ۴ دی ',
        'یک روز پس از عمل\u0650 ۲۰ اسفند ۱۴۰۳',
        'یک ماه پس از عمل\u0650 ۲۴ اسفند ۱۴۰۴',
      ],
      en: [
        'One week after the operation of 25 December ',
        'One day after the operation of 10 March 2025',
        'One month after the operation of 15 March ',
      ],
    }
    for (const lang of LANGS) {
      const m = page(lang, 'staff-follow-ups-today')
      want[lang].forEach((name, i) => {
        expect(`${rowOf(m, i)} `, `${lang} ${String(i)}`).toContain(name)
      })
      expect(rowOf(m, 0)).not.toMatch(/2026|۱۴۰۵/)
      if (lang === 'en') expect(rowOf(m, 2)).not.toContain('March 2026')
    }
  })
})
