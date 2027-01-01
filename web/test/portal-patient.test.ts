// (cr-8-T27) The patient page from the gallery states, in Persian and English: DS-65 (people on
// the account first; the open one marked and announced; a switch is a POST with `back`; the
// heading names the open person), DS-82 (the home's order; no payment, private note, colleague
// message or pathway word), DS-83 (the safety line with the office number beside every box),
// DS-86 (the question after a visit), DS-87 (past visits: checked-in only, "Visited"), DS-78
// (the waiting change marked, the declined reason), P6 and P7 (cancel), R82 and R65 (forms).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { homeDict } from '../src/i18n/home.js'
import { patientDict } from '../src/i18n/patient.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-patient-'))
const LANGS: CoreLang[] = ['fa', 'en']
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
  for (const lang of LANGS)
    for (const s of portalStates())
      if (s.id.startsWith('portal-patient-')) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-patient-${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const NAME = 'مریم نمونه‌زاده'
const ALL = [
  'home',
  'home-empty',
  'visits',
  'visits-empty',
  'cancel',
  'details',
  'change',
  'add',
] as const

describe('cr-8-T27, DS-65: people on this account', () => {
  it('every page starts with the people (the home after its heading, cr-11-T38); the open one has a tick and is announced as open', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      for (const id of ALL) {
        const m = main(page(lang, id))
        const nav = m.indexOf(`<nav aria-label="${t.people}" id="people" tabindex="-1">`)
        expect(m.indexOf('<nav'), id).toBe(nav)
        expect(nav, id).toBeGreaterThan(-1)
        if (id.startsWith('home')) expect(m.indexOf('<h1'), id).toBeLessThan(nav)
        else expect(nav, id).toBeLessThan(m.indexOf('<h1'))
        expect(m).toMatch(/<p class="people__card" aria-current="true">/)
        expect(m).toContain(`<span class="vh">${t.openHidden}</span>`)
      }
    }
  })
  it('another person is a POST to /portal/switch/ with the patient and the page to come back to', () => {
    for (const lang of LANGS)
      for (const [id, back] of [
        ['home', 'home'],
        ['visits', 'visits'],
        ['details', 'details'],
      ] as const) {
        const m = main(page(lang, id))
        const form = /<form[^>]*\/portal\/switch\/[^>]*>[\s\S]*?<\/form>/.exec(m)?.[0] ?? ''
        expect(form).toContain('method="post"')
        expect(form).toMatch(/name="patient" value="12"|value="12"[^>]*name="patient"/)
        expect(form).toContain(`value="${back}"`)
        expect(form).toContain('name="csrf"')
        expect(form).toContain('<button')
      }
  })
  it('the card says the relationship, the number and, for an unchecked record, that the office has not checked it', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const words = text(main(page(lang, 'home')))
      expect(words).toContain(t.rels.self)
      expect(words).toContain(t.rels.child)
      expect(words).toContain(t.unverified)
    }
  })
  it('every heading names the open person (the home beside its heading); no page title holds a name or number', () => {
    for (const lang of LANGS)
      for (const id of ALL) {
        const html = page(lang, id)
        const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>(<p>[\s\S]*?<\/p><\/div>)?/.exec(html)?.[0] ?? ''
        if (id !== 'add') expect(text(h1), id).toContain(NAME)
        const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? ''
        expect(title).not.toContain('مریم')
        expect(title).not.toMatch(/\d{7}/)
      }
  })
})

describe('cr-8-T27, DS-82: the home', () => {
  it('in order: the open record, people, next visit, what waits, the other cards, then the question, next step, satisfaction, record and phone', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const w = homeDict(lang)
      const m = main(page(lang, 'home'))
      const at = (x: string) => m.indexOf(x)
      const order = [
        at('class="phead-p"'),
        at('id="people"'),
        at(`<b>${w.patient.next}`),
        at(`<b>${w.patient.messages.name}`),
        at(`<b>${w.patient.book.name}`),
        at(`<b>${w.patient.visits.name}`),
        at(`<b>${w.patient.details.name}`),
        at('id="h-q"'),
        at('id="h-step"'),
        at(t.satisfaction.box),
        at('id="h-rec"'),
        m.lastIndexOf(t.phone),
      ]
      for (const i of order) expect(i).toBeGreaterThan(-1)
      expect([...order].sort((a, b) => a - b)).toEqual(order)
      // one card for the record page, though the server sends `messages` and `records`
      expect(
        m.match(new RegExp(`class="card[^"]*" href="${portalPaths.portal.record(lang)}"`, 'g')),
      ).toHaveLength(1)
    }
  })
  it('P1, P2: no visit with a booking button; no question in plain words; no next-step card', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'home-empty'))
      expect(text(m)).toContain(t.noVisit)
      expect(text(m)).toContain(homeDict(lang).patient.messages.none)
      expect(m).not.toContain('pcard--key')
      expect(text(m)).not.toContain(t.nextStep)
      expect(m).toContain(`href="${portalPaths.portal.book(lang)}"`)
    }
  })
  it('no payment, private note, colleague message or pathway word on any patient page', () => {
    const refused = [
      'پرداخت',
      'یادداشت خصوصی',
      'پیام به همکار',
      'مسیر جراحی',
      'Payment',
      'Private note',
      'colleague',
      'Surgical pathway',
      'Operated',
    ]
    for (const lang of LANGS)
      for (const id of ALL) {
        const words = text(main(page(lang, id)))
        for (const w of refused) expect(words, `${lang}/${id}: ${w}`).not.toContain(w)
      }
  })
})

describe('cr-8-T27, DS-83, DS-86: where a patient writes', () => {
  it('the safety line with the office number beside every box', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      for (const id of ['home', 'change']) {
        const m = main(page(lang, id))
        const boxes = [...m.matchAll(/<textarea\b/g)].length
        expect(boxes, id).toBeGreaterThan(0)
        const lines = [...m.matchAll(/<p class="safety"[^>]*>([\s\S]*?)<\/p>/g)]
        expect(lines.length, id).toBeGreaterThan(0)
        for (const l of lines) {
          expect(text(l[1] ?? '')).toContain(t.safety)
          expect(l[1]).toContain('href="tel:')
        }
      }
    }
  })
  it('the question after a visit: three labelled radios in words, an optional box, the private line', () => {
    for (const lang of LANGS) {
      const w = patientDict(lang).satisfaction
      const form =
        /<form[^>]*\/portal\/satisfaction\/[^>]*>[\s\S]*?<\/form>/.exec(
          main(page(lang, 'home')),
        )?.[0] ?? ''
      expect([...form.matchAll(/type="radio"/g)].length).toBe(3)
      for (const v of ['good', 'could_be_better', 'poor']) expect(form).toContain(`value="${v}"`)
      for (const x of [w.good, w.could_be_better, w.poor, w.private, w.optional])
        expect(text(form)).toContain(x)
      expect(form).toContain('maxLength="300"')
      expect(form).toContain('name="booking"')
    }
  })
})

describe('cr-8-T27, DS-87: visits', () => {
  it('past visits: checked-in only, newest first, each "Visited"; no cancelled or not-attended word', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'visits'))
      const past = m.slice(m.indexOf('id="v-past"'))
      expect([...past.matchAll(/<li class="row"/g)].length).toBe(2)
      expect([...past.matchAll(new RegExp(t.visited, 'g'))].length).toBe(2)
      const words = text(past)
      for (const w of ['لغو', 'مراجعه نشد', 'Cancelled', 'Not attended', 'did not attend'])
        expect(words).not.toContain(w)
      expect(words.indexOf(lang === 'fa' ? '۷ آذر' : '28 November')).toBeLessThan(
        words.indexOf(lang === 'fa' ? '۱۲ مهر' : '4 October'),
      )
    }
  })
  it('none yet: the heading stays with its line', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const words = text(main(page(lang, 'visits-empty')))
      expect(words).toContain(t.past)
      expect(words).toContain(t.noPast)
      expect(words).toContain(t.noVisit)
    }
  })
  it('a cancellable visit has "Cancel this visit" (a POST without confirm); within 2 hours, the phone line instead (P7)', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'visits'))
      const forms = [...m.matchAll(/<form[^>]*\/portal\/visits\/cancel\/[^>]*>[\s\S]*?<\/form>/g)]
      expect(forms.length).toBe(1)
      expect(forms[0]?.[0]).toContain('value="201"')
      expect(forms[0]?.[0]).not.toContain('name="confirm"')
      expect(text(m)).toContain(t.tooLate)
    }
  })
  it('P6: the cancel page asks once and sends confirm=yes; P7: no cancel button, the office number', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const ask = main(page(lang, 'cancel'))
      expect(ask).toContain('name="confirm" value="yes"')
      expect(text(ask)).toContain(t.cancelDo)
      expect(text(ask)).toContain(t.keep)
    }
  })
})

describe('cr-8-T27, DS-78, R82, R65: details and forms', () => {
  it('details: the waiting change marked on its line, the notice, the declined reason, the change button', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'details'))
      expect(m).toContain('role="status"')
      expect(text(m)).toContain(t.waiting)
      // address and landline (bug cr-8-T37-regression-1), and the English name (cr-11)
      expect([...m.matchAll(new RegExp(t.waitingTag, 'g'))].length).toBe(3)
      expect(text(m)).toContain(t.declined(''))
      expect(m).toContain(`href="${portalPaths.portal.change(lang)}"`)
    }
  })
  it('the change form: filled in from the record, posting to /portal/details/change/, with who sees it', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'change'))
      expect(m).toContain(`action="${portalPaths.portal.change(lang)}#done"`)
      expect(m).toMatch(/name="first"[^>]*value="مریم"|value="مریم"[^>]*name="first"/)
      expect(text(m)).toContain(t.sees)
      const refused = main(page(lang, 'change-refused'))
      expect(refused).toContain('class="errsum"')
      expect(text(refused)).toContain(t.changeProblems.already_waiting)
      // A field the refused form did not send keeps the stored value.
      expect(refused).toMatch(
        /name="email"[^>]*value="mother@example.com"|value="mother@example.com"[^>]*name="email"/,
      )
    }
  })
  it('adding a person: name, date of birth and the relationship as radios; refused with its summary', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const m = main(page(lang, 'add'))
      expect(m).toContain(`action="${portalPaths.portal.addPerson(lang)}#done"`)
      expect(text(m)).toContain(t.relLegend)
      expect([...m.matchAll(/name="rel"/g)].length).toBe(4)
      expect(m).toContain('name="form_token"')
      const refused = main(page(lang, 'add-refused'))
      expect(refused).toContain('class="errsum"')
      expect(refused).toContain('id="a-birth-e"')
    }
  })
})

describe('bug cr-8-audience-2-p3-1 (MK-47): "Book this check-up" carries its reason', () => {
  it('the button sends step 1 for the open record with the check-up reason; the times page names it and keeps it', () => {
    for (const lang of LANGS) {
      const t = patientDict(lang)
      const home = main(page(lang, 'home'))
      const step = home.slice(home.indexOf('id="h-step"'))
      const form = /<form\b[\s\S]*?<\/form>/.exec(step)?.[0] ?? ''
      expect(form).toContain('method="post"')
      expect(form).toContain(`action="${portalPaths.portal.book(lang)}"`)
      expect(form).toMatch(/name="csrf" value="[^"]+"/)
      expect(form).toContain('<input type="hidden" name="who" value="11"/>')
      expect(form).toContain('<input type="hidden" name="reason" value="post-op"/>')
      expect(text(form)).toContain(t.bookCheckup)
      expect(form).toContain('<button class="btn btn--s" type="submit"')

      const times = main(page(lang, 'book-time-checkup'))
      expect(times).toContain(t.booking.reasonPostOp)
      expect(times).toContain('<input type="hidden" name="reason" value="post-op"/>')
    }
  })
})
