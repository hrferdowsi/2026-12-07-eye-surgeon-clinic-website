// (cr-8-T28) Booking from the patient page and the messages and medical record page, from the
// gallery states, in Persian and English: patient.fa.html #book, #book-time, #book-done, #record;
// DS-66 (two people: the nearest times in a row as one button, and a time for each), DS-72
// (never a name or phone field; the confirmation names each person, no "keep this page"), every
// step a plain form POST (works with script off), the `failed` sentence (cr-8-sit5-pen-01), DS-83.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PORTAL_NAMES, PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { dict } from '../src/i18n/index.js'
import { patientDict } from '../src/i18n/patient.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-t28-'))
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
      if (s.id.startsWith('portal-patient-book') || s.id.startsWith('portal-patient-record'))
        pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
}, 300_000)

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-patient-${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
/** The page's own forms: not the person cards' switch forms (DS-65). */
const forms = (html: string) =>
  [...html.matchAll(/<form[\s\S]*?<\/form>/g)]
    .map((m) => m[0])
    .filter((f) => !f.includes('/portal/switch/'))
const full = (p: { first: string; last: string }) => `${p.first} ${p.last}`

describe('cr-8-T28, #book: step 1, who and why', () => {
  it('a tick box per person (the open one ticked), the reasons, the optional question; no name or phone (DS-72)', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book')
      const b = patientDict(lang).booking
      const f = forms(m).find((x) => x.includes(`action="${portalPaths.portal.book(lang)}"`)) ?? ''
      expect(f).toContain('method="post"')
      expect(f).toMatch(/<input type="checkbox" name="who" checked="" value="11"/)
      expect(f).toMatch(/<input type="checkbox" name="who" value="12"\/>/)
      expect(text(f)).toContain(b.whoHint)
      for (const r of ['post-op', 'other']) expect(f).toContain(`value="${r}"`)
      for (const o of ['yes', 'no', 'unsure']) expect(f).toContain(`name="op" value="${o}"`)
      expect(f).not.toMatch(/name="op"[^>]*required/)
      expect(f).not.toMatch(/name="(name|tel|first|last|phone)"/)
      expect(text(m)).toContain(b.heading)
      expect(m).toMatch(/<li aria-current="step">/)
    }
  })
  it('refused: the summary links to who and to the reason; the question’s answer stays', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-refused')
      expect(m).toContain('data-focus="summary"')
      expect(m).toContain('<a href="#bk-who">')
      expect(m).toContain('<a href="#bk-reason">')
      expect(m).toContain('id="bk-who-e"')
      expect(m).toMatch(/name="op" checked="" value="yes"/)
      // Nobody is ticked once the form came back.
      expect(m).not.toMatch(/name="who" checked="" value="11"/)
    }
  })
  it('BA-99: no optometrist hours: the office phone, taking focus', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-routine-phone')
      expect(text(m)).toContain(dict(lang).cant.portalOptometrist ?? dict(lang).cant.optometrist)
      // (cr-11-T117) a warning, not an error of the form: a status
      expect(m).toMatch(/notice--warn callus" role="status" tabindex="-1" data-focus="problem"/)
      expect(m).toMatch(/href="tel:\+98/)
    }
  })
})

describe('cr-8-T28, #book-time: step 2', () => {
  it('one person: the doctor named, the next free time as one button, every free time a choice; each form carries step 1', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-time')
      const fs = forms(m)
      expect(fs.length).toBe(2)
      for (const f of fs) {
        expect(f).toContain(`action="${portalPaths.portal.bookConfirm(lang)}"`)
        expect(f).toContain('name="who" value="12"')
        expect(f).toContain('name="reason" value="strabismus"')
        expect(f).toContain('name="op" value="unsure"')
        expect(f).toContain('name="form_token" value="fixture-token-book"')
        expect(f).not.toMatch(/name="(name|tel)"/)
      }
      expect(fs[0]).toMatch(
        /<button[^>]*name="slot"[^>]*value="[^"]+"|<button[^>]*value="[^"]+"[^>]*name="slot"/,
      )
      expect(fs[1]).toMatch(/type="radio"[^>]*name="slot"/)
      expect(text(m)).toContain(
        patientDict(lang).withDoctor(
          lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi',
        ),
      )
      expect(text(m)).toContain(patientDict(lang).booking.timeHeading(full(PORTAL_NAMES.son)))
    }
  })
  it('DS-66, two people: the nearest times in a row as one button, and a time to choose for each', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-time-two')
      const b = patientDict(lang).booking
      const [pair, each] = forms(m)
      expect([...(pair ?? '').matchAll(/type="hidden" name="slot"/g)].length).toBe(2)
      expect(text(pair ?? '')).toContain(b.takePair)
      expect([...(each ?? '').matchAll(/<select[^>]*name="slot"/g)].length).toBe(2)
      expect(each).toContain('<label class="label" for="bk-slot">')
      expect(each).toContain('id="bk-slot"')
      expect(each).toContain('for="bk-slot-1"')
      expect(each).toContain('id="bk-slot-1"')
      expect(text(each ?? '')).toContain(b.timeFor(full(PORTAL_NAMES.mother)))
      expect(text(each ?? '')).toContain(b.timeFor(full(PORTAL_NAMES.son)))
      // No weeks of radio choices for two people.
      expect(m).not.toMatch(/type="radio"[^>]*name="slot"/)
    }
  })
  it('P8: the person whose limit was reached is named', () => {
    for (const lang of LANGS)
      expect(text(main(lang, 'book-time-limit'))).toContain(
        patientDict(lang).booking.problems.phone_limit(full(PORTAL_NAMES.son)),
      )
  })
  it('bug cr-8-sit5-pen-01 (1.14.0 `failed`): the sentence on step 2, taking focus', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-time-failed')
      expect(text(m)).toContain(patientDict(lang).booking.problems.failed)
      expect(m).toMatch(/role="alert" tabindex="-1" data-focus="problem"/)
    }
  })
})

describe('cr-8-T28, #book-done, DS-72', () => {
  it('names each person, the record line for each, no "keep this page" line', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-done')
      const b = patientDict(lang).booking
      const names = `${full(PORTAL_NAMES.mother)}${lang === 'fa' ? '، ' : ', '}${full(PORTAL_NAMES.son)}`
      expect(text(m)).toContain(b.doneHeading(names, true))
      expect(text(m)).toContain(b.doneIn(full(PORTAL_NAMES.mother)))
      expect(text(m)).toContain(b.doneIn(full(PORTAL_NAMES.son)))
      expect(text(m)).toContain(b.noSms)
      expect(text(m)).not.toMatch(/keep this page|این صفحه را نگه/i)
      expect(m).toContain(`href="${portalPaths.portal.visits(lang)}"`)
    }
  })
})

describe('cr-8-T28, #record (R77, R78)', () => {
  it('the waiting question marked; yours and withdrawn ones shown so; the reply form with the safety line', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record')
      const r = patientDict(lang).rec
      expect(m).toMatch(/<li class="entry entry--ask">[\s\S]*?tag tag--new/)
      expect(text(m)).toContain(r.waiting)
      expect(m).toContain('<li class="entry entry--mine">')
      expect(text(m)).toContain(r.you)
      expect(text(m)).toContain(r.withdrawn)
      expect(text(m)).toContain(r.edited)
      const f = forms(m).find((x) => x.includes(portalPaths.portal.reply(lang))) ?? ''
      expect(f).toContain('method="post"')
      expect(f).toMatch(/<textarea[^>]*name="text"/)
      expect(f).toContain('maxLength="1000"')
      expect(f).toContain('aria-describedby="r-sees r-c r-safe"')
      expect(f).toContain('class="safety" id="r-safe"')
      expect(text(f)).toContain(
        r.replyTo(lang === 'fa' ? 'دکتر احمدعلی فردوسی' : 'Dr Ahmadali Ferdousi'),
      )
      expect(text(f)).toContain(r.sendAnswer)
      // The shared note under its configured heading, read-only.
      expect(text(m)).toContain(lang === 'fa' ? 'ویزیت' : 'Visit')
      expect(text(m)).toContain(r.readOnly)
    }
  })
  it('empty: no message, nothing shared; the form asks for a message', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-empty')
      const r = patientDict(lang).rec
      expect(text(m)).toContain(r.noMessages)
      expect(text(m)).toContain(r.sharedNone)
      expect(text(m)).toContain(r.write)
      expect(text(m)).toContain(r.sendMessage)
    }
  })
  it('refused: the summary links to the box, which is invalid and described', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-refused')
      expect(m).toContain('<a href="#r-text">')
      expect(m).toMatch(/id="r-text"[^>]*aria-invalid="true"/)
      expect(m).toContain('r-safe r-text-e')
    }
  })
})
