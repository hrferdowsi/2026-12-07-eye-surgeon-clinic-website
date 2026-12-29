// (cr-8-T36) The record's visits section, the pathway and the check-ups due (S53, S54, S58; DS-77,
// DS-85; R79, R80, R93 to R95; MK-35; staff.fa.html #rec-visits, #rec-path, #followups), from the
// gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { visitsDict } from '../src/i18n/visits.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-visits-'))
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
}, 300_000)

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
const forms = (html: string, path: RegExp) =>
  [...html.matchAll(/<form[^>]*action="([^"]+)"/g)].filter((m) => path.test(m[1] ?? '')).length

describe('cr-8-T36, S53, DS-77: the visits section', () => {
  it('the assistant: a payment form under each checked-in visit, no fee form; fee and payment in words', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-visits')
      const t = text(m)
      expect(forms(m, /\/staff\/bookings\/\d+\/payment\/$/)).toBe(2)
      expect(forms(m, /\/staff\/bookings\/\d+\/fee\/$/)).toBe(0)
      const fee = dict(lang).visit.fee
      expect(t).toContain(fee.free)
      expect(t).toContain(fee.adjust)
      expect(t).toContain(dict(lang).visit.payment.paid)
      expect(t).toContain(visitsDict(lang).payment.methods.card_machine)
      // The payment form: paid, partly paid, not paid; amount; method; receipt; note.
      for (const name of ['paid', 'amount', 'pay_method', 'receipt', 'note'])
        expect(m).toContain(`name="${name}"`)
      expect(m).toContain(visitsDict(lang).payment.correct)
    }
  })
  it('the doctor: no payment form; the fee form for the booked visit; the fee shown', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-visits-doctor')
      expect(forms(m, /\/payment\/$/)).toBe(0)
      expect(forms(m, /\/fee\/$/)).toBe(1)
      for (const k of ['normal', 'free', 'adjust'])
        expect(m).toMatch(new RegExp(`name="fee"( checked="")? value="${k}"`))
      for (const name of ['adj_amount', 'adj_percent', 'why']) expect(m).toContain(`name="${name}"`)
    }
  })
  it('MK-35: the English words are "No charge" and "Fee adjusted", never free or discount', () => {
    for (const id of ['record-visits', 'record-visits-doctor']) {
      const t = text(main('en', id))
      expect(t).toContain('No charge')
      expect(t).toContain('Fee adjusted')
      expect(t).not.toMatch(/\bfree\b|discount/i)
    }
  })
  it('refused: the visit’s form is open with its summary, the fields marked and refilled', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-visits-refused')
      // (cr-9-T4) the disclosure carries the id the day list's "Record payment" names
      expect(m).toMatch(/<details class="more" open=""><summary[^>]*id="pay-\d+"/)
      expect(m).toContain('data-focus="summary"')
      expect(m).toMatch(/id="pay-\d+-amount"[^>]*aria-invalid="true"/)
      expect(m).toContain(visitsDict(lang).errors.pay_method.required)
      expect(m).toMatch(/name="paid" checked="" value="paid"/)
    }
  })
  it('409 not_checked_in: the refusal in words, as an alert that takes focus', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-visits-not-checked-in')
      expect(m).toMatch(/role="alert" tabindex="-1" data-focus="summary"/)
      expect(text(m)).toContain(visitsDict(lang).payment.noForm)
    }
  })
})

describe('cr-8-T36, S54, DS-85: the pathway section', () => {
  it('the stages in order, the current one marked and said in words; the dated history', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-path')
      const path = /<ol class="path">[\s\S]*?<\/ol>/.exec(m)?.[0] ?? ''
      const stages = dict(lang).patients.stages
      const order = [
        stages.consultation,
        stages.recommended,
        stages.surgery_booked,
        stages.operated,
        stages.follow_up_done,
      ].map((w) => path.indexOf(w))
      expect(order.every((x, i) => x >= 0 && (i === 0 || x > (order[i - 1] ?? 0)))).toBe(true)
      expect(path).toMatch(
        new RegExp(`<li aria-current="step"><span>${stages.surgery_booked}<span class="vh"> `),
      )
      expect(text(m)).toContain(visitsDict(lang).path.history)
    }
  })
  it('the doctor: the stage form with stage, the date in three fields, place and operation', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-path')
      for (const name of ['stage', 'year', 'month', 'day', 'place', 'procedure'])
        expect(m).toContain(`name="${name}"`)
      expect(m).toMatch(/action="(\/en)?\/staff\/patients\/\d+\/path\/"/)
    }
  })
  it('check-ups marked booked or not; the next step with its who-sees line, set or cleared', () => {
    for (const lang of LANGS) {
      const w = visitsDict(lang)
      const m = main(lang, 'record-path')
      expect(text(m)).toContain(w.path.notBooked)
      expect(m).toContain('tag tag--held')
      expect(m).toMatch(/name="op" value="set"/)
      expect(m).toMatch(/name="op" value="clear"/)
      expect(m).toMatch(/<textarea[^>]*name="note"[^>]*aria-describedby="ns-sees"/)
      expect(text(m)).toContain(w.path.nextSees)
    }
  })
  it('the assistant reads it: no stage or next-step form', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-path-assistant')
      expect(m).not.toContain('name="stage"')
      expect(m).not.toContain('/path/next-step/')
      expect(text(m)).toContain(visitsDict(lang).path.noForm)
    }
  })
  it('refused: the summary takes focus, the day and the place marked, the stage kept', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-path-refused')
      expect(m).toContain('data-focus="summary"')
      expect(m).toMatch(/id="sp-day"[^>]*aria-invalid="true"/)
      expect(m).toMatch(/id="sp-place"[^>]*aria-invalid="true"/)
      expect(m).toMatch(/<option value="surgery_booked" selected="">/)
    }
  })
})

describe('cr-8-T36, S58, R94: check-ups due', () => {
  it('each with the patient, number, doctor and booked or not; "Book" only for one not booked', () => {
    for (const lang of LANGS) {
      const w = visitsDict(lang)
      const m = main(lang, 'staff-follow-ups')
      expect(m).toContain(`<h1>${w.followUpsPage.title}</h1>`)
      expect(m.match(/<li class="row"/g)?.length).toBe(2)
      expect(m.match(new RegExp(`>${w.followUpsPage.book}<`, 'g'))?.length).toBe(1)
      expect(text(m)).toContain(w.path.notBooked)
      const empty = main(lang, 'staff-follow-ups-empty')
      expect(text(empty)).toContain(w.followUpsPage.none)
    }
  })
})
