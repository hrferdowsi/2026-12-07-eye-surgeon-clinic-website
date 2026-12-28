// (cr-8-T20) The public booking page's cr-8 parts, from the gallery states, in Persian and English
// (and unchanged in Arabic and Tajik): DS-70 (order of step 1, the sign-in link before "Choose
// this time"), M2 (required inputs unchanged), DS-71 and DS-84 (the reasons, the question, state
// 17), R92 (the referrer's name), BA-82 (routine is no area), message 8 revised.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { formsEn } from '../src/i18n/forms-en.js'
import { formsFa } from '../src/i18n/forms-fa.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-t20-'))
const CORE = ['fa', 'en'] as const
const words = (lang: 'fa' | 'en') => {
  const w = (lang === 'fa' ? formsFa : formsEn).cr8
  if (w === undefined) throw new Error('cr8 words')
  return w
}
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
  for (const lang of ['fa', 'en', 'ar', 'tg'] as Lang[])
    for (const s of galleryStates(testConfig('sample'))) {
      if (s.coreOnly === true && (lang === 'ar' || lang === 'tg')) continue
      pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    }
})

const page = (lang: Lang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
}
const form = (html: string) => /<form class="booking"[\s\S]*?<\/form>/.exec(html)?.[0] ?? ''
const required = (html: string) =>
  [...form(html).matchAll(/<input[^>]*\brequired=""[^>]*>/g)].map(
    (m) => /name="([^"]+)"/.exec(m[0])?.[1] ?? '',
  )

describe('cr-8-T20, DS-70: step 1 in order; the sign-in link comes before "Choose this time"', () => {
  it('steps, then the sign-in box with its link, then the next free time, then the new-patient line, then the week', () => {
    for (const lang of CORE) {
      // (cr-10-8) from `main`: the header has a sign-in link of its own
      const whole = page(lang, 'booking')
      const html = whole.slice(whole.indexOf('<main'))
      const w = words(lang)
      const at = (needle: string) => html.indexOf(needle)
      const steps = at('<ol class="steps"')
      const box = at('<div class="known">')
      const link = at(`href="${portalPaths.signIn(lang)}"`)
      const next = at('<div class="next-free')
      const fresh = at('<p class="known known--new">')
      const week = at('id="week-1"')
      expect(steps).toBeGreaterThan(0)
      expect(box).toBeGreaterThan(steps)
      expect(link).toBeGreaterThan(box)
      expect(next).toBeGreaterThan(link)
      expect(fresh).toBeGreaterThan(next)
      expect(week).toBeGreaterThan(fresh)
      expect(html).toContain(w.signIn)
      expect(html).toContain(`>${w.signInLink}</a>`)
      expect(html).toContain(w.newPatient)
    }
  })
  it('Arabic and Tajik pages are unchanged: no offer, no new field (designer "Decisions" cr-8, 13)', () => {
    for (const lang of ['ar', 'tg'] as const) {
      const html = page(lang, 'booking')
      expect(html).not.toContain('class="known')
      expect(html).not.toContain('name="patient_no"')
      expect(html).not.toContain('name="op"')
      expect(html).not.toContain('value="routine"')
    }
  })
})

describe('cr-8-T20, M2: required inputs are unchanged', () => {
  it('slot, first and last name, tel and its code, child, reason and consent are required; the new fields are not', () => {
    for (const lang of CORE) {
      const req = new Set(required(page(lang, 'booking')))
      expect([...req].sort()).toEqual(
        ['child', 'consent', 'first', 'last', 'reason', 'tel', 'tel_cc'].sort(),
      )
      const f = form(page(lang, 'booking'))
      for (const name of ['patient_no', 'op', 'ref_name']) {
        expect(f).toContain(`name="${name}"`)
        expect(f).not.toMatch(new RegExp(`<input[^>]*name="${name}"[^>]*required`))
      }
    }
  })
})

describe('cr-8-T20, DS-84, R71, R92: step 2', () => {
  it('the patient number comes after the phone; the reasons end routine, check-up, other; the question follows them', () => {
    for (const lang of CORE) {
      const f = form(page(lang, 'booking'))
      const w = words(lang)
      expect(f.indexOf('name="patient_no"')).toBeGreaterThan(f.indexOf('name="tel"'))
      const routine = f.indexOf('value="routine"')
      const postOp = f.indexOf('value="post-op"')
      const other = f.indexOf('name="reason" value="other"')
      expect(routine).toBeGreaterThan(0)
      expect(postOp).toBeGreaterThan(routine)
      expect(other).toBeGreaterThan(postOp)
      expect(f.indexOf('name="op"')).toBeGreaterThan(other)
      expect(f).toContain(w.reasonRoutine)
      expect(f).toContain(w.reasonPostOp)
      expect(f).toContain(w.op)
      for (const v of ['yes', 'no', 'unsure']) expect(f).toContain(`name="op" value="${v}"`)
      // The referrer's name follows "how did you hear", marked for the script, shown without it.
      expect(f).toMatch(/<div class="field" data-ref="">[\s\S]*?name="ref_name"/)
      expect(f.indexOf('name="ref_name"')).toBeGreaterThan(f.indexOf('name="source"'))
      expect(f).toContain('name="calendar" value="main"')
    }
  })
  it('"how did you hear" names another doctor or optometrist', () => {
    expect(formsFa.booking.sources.doctor).toBe('پزشک یا بینایی‌سنج دیگری مرا فرستاده است')
    expect(formsEn.booking.sources.doctor).toBe('Another doctor or optometrist sent me')
  })
  it('message 8 as revised (cr-8-11)', () => {
    expect(page('en', 'booking')).toContain('it stays in your patient record at the office')
    expect(page('fa', 'booking')).toContain('در پروندهٔ شما در مطب می‌ماند')
  })
  it('BA-82: the routine reason is not an area', () => {
    for (const lang of CORE) {
      const html = page(lang, 'booking')
      expect(html).not.toMatch(/href="[^"]*\/routine\/"[^>]*class="mgroup/)
    }
  })
  it('the request form has the two reasons too', () => {
    for (const lang of CORE) {
      const req = /<form[^>]*data-form-region="request"[\s\S]*?<\/form>/.exec(page(lang, 'booking'))
      expect(req?.[0] ?? '').toContain('value="routine"')
      expect(req?.[0] ?? '').toContain('value="post-op"')
    }
  })
})

describe('cr-8-T20, DS-71: state 17 and /booking/routine/', () => {
  it('on the main page the routine notice is in place, hidden until the reason is chosen', () => {
    for (const lang of CORE) {
      const f = form(page(lang, 'booking'))
      expect(f).toMatch(/<div data-routine="" hidden="">/)
      expect(f).toMatch(/<div class="btn-row" data-submit="">/)
    }
  })
  it('refused (422 routine): the notice is shown and takes focus, the button is gone, entries stay', () => {
    for (const lang of CORE) {
      const f = form(page(lang, 'booking-routine-refused'))
      const w = words(lang)
      expect(f).toMatch(/<div data-routine="">/)
      expect(f).toMatch(/<div class="btn-row" data-submit="" hidden="">/)
      expect(f).toContain(w.routineNote)
      expect(f).toContain(`href="${portalPaths.bookingRoutine(lang)}"`)
      expect(f).toContain(w.routineTimes)
      expect(f).toContain('data-focus="problem"')
      expect(f).toMatch(/<input[^>]*name="reason" checked="" value="routine"/)
    }
  })
  it('refused with nobody’s routine hours: the office phone and "ask to be called"', () => {
    for (const lang of CORE) {
      const f = form(page(lang, 'booking-routine-refused-phone'))
      expect(f).toContain(words(lang).routinePhone)
      expect(f).toMatch(/href="tel:\+98/)
      expect(f).toContain('href="#request"')
      expect(f).not.toContain(`href="${portalPaths.bookingRoutine(lang)}"`)
    }
  })
  it('/booking/routine/ posts to itself, says who sees the patient, and has no button to itself', () => {
    for (const lang of CORE) {
      const html = page(lang, 'booking-routine')
      expect(html).toContain(`action="${portalPaths.bookingRoutine(lang)}"`)
      expect(html).toContain('name="calendar" value="routine"')
      expect(html).toContain(words(lang).routineNote)
      expect(html).not.toContain(`href="${portalPaths.bookingRoutine(lang)}"`)
      expect(html).not.toContain('data-routine=""')
      expect(html).not.toContain('data-submit=""')
    }
  })
  it('/booking/routine/ with no routine hours: the office number in place of times, no form', () => {
    for (const lang of CORE) {
      const html = page(lang, 'booking-routine-phone')
      expect(html).toContain(words(lang).routinePhone)
      expect(html).not.toContain('<form class="booking"')
    }
  })
})
