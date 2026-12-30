// (cr-11-T56; BA-138, BA-148, BA-150, BA-159, BA-160; DS-100, DS-106, DS-158, DS-162, DS-192; bug
// cr-11-sit2-functional-3-03, openapi 1.27.9) The patient's own pages from their gallery states:
// booking with whom to see and the list of weeks, booking off, the change request's names and
// phones, and the record each form was drawn for.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PORTAL_NAMES, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { formatPhone, hoursLine } from '../src/format.js'
import { coreDict, dict } from '../src/i18n/index.js'
import { patientDict } from '../src/i18n/patient.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-patient-'))
const LANGS: CoreLang[] = ['fa', 'en']
const config = testConfig('sample')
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

const whole = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-patient-${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (lang: CoreLang, id: string) => {
  const html = whole(lang, id)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
/** The forms of the page itself, not the person cards'. */
const forms = (html: string) =>
  [...html.matchAll(/<form[\s\S]*?<\/form>/g)]
    .map((m) => m[0])
    .filter((f) => !f.includes('/portal/switch/'))
const to = (html: string, action: string) => {
  const f = forms(html).find(
    (x) => x.includes(`action="${action}"`) || x.includes(`action="${action}#done"`),
  )
  if (f === undefined) throw new Error(`no form to ${action}`)
  return f
}
const phone = (lang: CoreLang) => formatPhone(config.office.phone, lang)

describe('DS-106, BA-138: step 1 asks whom to see', () => {
  it('asks it after who it is for and before the reason, the doctor ticked, and "routine" is no reason', () => {
    for (const lang of LANGS) {
      const f = to(main(lang, 'book'), portalPaths.portal.book(lang))
      expect(f).toMatch(/<input type="radio" name="whom" checked="" value="doctor"/)
      expect(f).toContain('name="whom" value="optometrist"')
      expect(f).not.toContain('value="routine"')
      expect(f.indexOf('id="bk-who"')).toBeLessThan(f.indexOf('id="bk-whom"'))
      expect(f.indexOf('id="bk-whom"')).toBeLessThan(f.indexOf('id="bk-reason"'))
      expect(text(f)).toContain(coreDict(lang).forms.request.forDoctor)
      expect(text(f)).toContain(patientDict(lang).booking.whom)
    }
  })
  it('names the person when the account has one, in both questions', () => {
    for (const lang of LANGS) {
      const { first, last } = PORTAL_NAMES.mother
      const b = patientDict(lang).booking
      const t = text(main(lang, 'book-one'))
      expect(t).toContain(b.whomFor(`${first} ${last}`))
      expect(t).toContain(b.reasonFor(`${first} ${last}`))
      expect(t).not.toContain(b.whom)
    }
  })
  it('keeps the optional question in a closed group, open once it was answered', () => {
    for (const lang of LANGS) {
      const group = (id: string) =>
        /<details[^>]*>(?:(?!<\/details>)[\s\S])*name="op"/.exec(main(lang, id))?.[0] ?? ''
      expect(group('book')).toMatch(/^<details(?![^>]*\bopen\b)/)
      expect(group('book-refused')).toMatch(/^<details[^>]*\bopen\b/)
    }
  })
})

describe('DS-106, DS-162, BA-150: step 2', () => {
  it('sends whom to see with every form, and a reason only to the doctor', () => {
    for (const lang of LANGS) {
      for (const f of forms(main(lang, 'book-time')))
        expect(f).toMatch(/name="whom" value="doctor"[\s\S]*name="reason" value="strabismus"/)
      const m = main(lang, 'book-time-optometrist')
      const fs = forms(m)
      expect(fs.length).toBe(2)
      for (const f of fs) {
        expect(f).toContain('name="whom" value="optometrist"')
        expect(f).not.toContain('name="reason"')
      }
      expect(/<p class="chosen">[\s\S]*?<\/p>/.exec(m)?.[0]).not.toMatch(/معاینهٔ معمول|routine/i)
    }
  })
  it('has the list of weeks of the public page, whose links reach a heading on the page', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-time')
      expect(m.match(/<details class="weeks"/g)).toHaveLength(1)
      const links = [...m.matchAll(/href="#(week-\d+-h)"/g)].map((x) => x[1] ?? '')
      expect(links.length).toBeGreaterThan(2)
      for (const id of new Set(links)) expect(m).toMatch(new RegExp(`<h2[^>]*id="${id}"`))
      // No call request in the account: the list's last line names the phone only.
      expect(m).not.toContain('/callback/')
    }
  })
})

describe('BA-148, BA-159, BA-160, DS-192: online booking off', () => {
  it('gives the number and the hours, no form, and the way to a booked visit only when there is one', () => {
    for (const lang of LANGS)
      for (const [id, booked] of [
        ['book-off', true],
        ['book-off-none', false],
      ] as const) {
        const m = main(lang, id)
        const t = text(m)
        const b = patientDict(lang).booking
        expect(forms(m)).toEqual([])
        expect(m).not.toContain('class="steps')
        expect(t).toContain(dict(lang).bookingOff.text)
        expect(t).toContain(phone(lang))
        expect(t).toContain(hoursLine(config, lang))
        expect(t.includes(b.stillBooked)).toBe(booked)
      }
  })
  it('a time sent after it went off: says the visit was not booked, takes focus, shows what was asked', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'book-off-sent')
      expect(m).toMatch(/notice--warn callus" role="status" tabindex="-1" data-focus="problem"/)
      expect(text(m)).toContain(dict(lang).bookingOff.refused)
      expect(text(m)).toContain(phone(lang))
      expect(/<p class="chosen">[\s\S]*?<\/p>/.exec(m)?.[0]).toContain(PORTAL_NAMES.son.first)
      expect(forms(m)).toEqual([])
    }
  })
  it('the home: a still card with the sentence and the number, the check-up by phone, no way to book', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'home-off')
      const card = /<div class="card card--still">[\s\S]*?<\/div>/.exec(m)?.[0] ?? ''
      expect(text(card)).toContain(dict(lang).bookingOff.text)
      expect(card).toMatch(/href="tel:\+98/)
      expect(text(m)).toContain(patientDict(lang).callCheckup)
      expect(m).not.toContain(portalPaths.portal.book(lang))
      expect(main(lang, 'home-empty')).toContain(portalPaths.portal.book(lang))
    }
  })
})

describe('DS-100, DS-158: the change request', () => {
  it('asks for each name in two fields and each phone in three parts', () => {
    for (const lang of LANGS) {
      const f = to(main(lang, 'change'), portalPaths.portal.change(lang))
      for (const n of ['first', 'last', 'em_first', 'em_last']) expect(f).toContain(`name="${n}"`)
      for (const n of ['tel', 'landline', 'em_tel'])
        for (const part of [n, `${n}_cc`, `${n}_country`]) expect(f).toContain(`name="${part}"`)
      expect(f).not.toContain('name="em_name"')
      expect(f.includes('name="first_en"')).toBe(lang === 'fa')
      expect(text(f)).toContain(patientDict(lang).emailSignsIn)
    }
  })
  it('says each refusal in words that fit it', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'change-phone-refused')
      const said = [...m.matchAll(/<a href="#[^"]+">(.+?)<\/a><\/li>/g)].map((x) => x[1])
      expect(new Set(said).size).toBe(said.length)
      expect(said.length).toBe(3)
      for (const [, id = ''] of m.matchAll(/<li><a href="#([^"]+)">/g))
        if (!(lang === 'en' && id.endsWith('_en'))) expect(m).toContain(`id="${id}"`)
    }
  })
})

describe('bug cr-11-sit2-functional-3-03 (openapi 1.27.9): the record a form was drawn for', () => {
  it('goes with the reply and with the change request', () => {
    for (const lang of LANGS) {
      expect(to(main(lang, 'record'), portalPaths.portal.reply(lang))).toContain(
        'type="hidden" name="record" value="11"',
      )
      expect(to(main(lang, 'change'), portalPaths.portal.change(lang))).toContain(
        'type="hidden" name="record" value="11"',
      )
      // Another person open: their record.
      expect(to(main(lang, 'change-other'), portalPaths.portal.change(lang))).toContain(
        'type="hidden" name="record" value="12"',
      )
    }
  })
  it('a reply for another record: said above the form, taking focus, the text kept', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'record-other')
      expect(text(m)).toContain(patientDict(lang).rec.otherRecord)
      expect(m).toMatch(/role="alert" tabindex="-1" data-focus="problem"/)
      expect(to(m, portalPaths.portal.reply(lang))).toMatch(
        lang === 'fa' ? /پیام برای پروندهٔ دیگر/ : /For the other record\./,
      )
    }
  })
  it('one message only asks for the focus: the summary, when fields are refused too', () => {
    for (const lang of LANGS) {
      expect(main(lang, 'change-refused').match(/data-focus="[a-z]+"/g)).toEqual([
        'data-focus="summary"',
      ])
      expect(main(lang, 'change-other').match(/data-focus="[a-z]+"/g)).toEqual([
        'data-focus="problem"',
      ])
    }
  })
  it('a change for another record: said, and nothing typed for the other is in the form', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'change-other')
      expect(text(m)).toContain(patientDict(lang).changeProblems.other_record)
      expect(m).not.toContain('TYPED-FOR-ANOTHER')
      expect(m).toMatch(new RegExp(`name="first"[^>]*value="${PORTAL_NAMES.son.first}"`))
    }
  })
})

describe.each(LANGS)('openapi 1.27.10 on the patient pages (%s)', (lang) => {
  const book = `href="${portalPaths.portal.book(lang)}"`
  const number = formatPhone(config.office.phone, lang)

  it('Q20, BA-148: with booking off the visits page gives the number and no way to book; as before without `switches`', () => {
    const off = main(lang, 'visits-off')
    expect(off).not.toContain(book)
    expect(text(off)).toContain(`${dict(lang).bookingOff.text}:`)
    expect(text(off)).toContain(number)
    for (const id of ['visits', 'visits-empty']) {
      expect(main(lang, id)).toContain(book)
      expect(text(main(lang, id))).not.toContain(dict(lang).bookingOff.text)
    }
  })

  it('R33b, MK-93: a visit booked on a day that closed says so on its own card and its own paper', () => {
    const said = dict(lang).forms.done.mustChange
    const cards = main(lang, 'book-done-must-change').split('<li class="pcard"').slice(1)
    expect(cards.map((c) => c.split('</li>')[0]?.includes(said))).toEqual([true, false])
    const papers = whole(lang, 'book-done-must-change')
      .split('<div class="slip slip--visit"')
      .slice(1)
    expect(papers.map((x) => x.includes('class="slip__must"'))).toEqual([true, false])
    expect(whole(lang, 'book-done')).not.toContain(said)
  })

  it('a request to delete for another record says that nothing was sent, once, and can be sent again', () => {
    const w = patientDict(lang).erase
    const html = main(lang, 'details-erase-other')
    expect(html).toMatch(/role="alert"[^>]*data-focus="problem"/)
    expect(html.split(w.otherRecord)).toHaveLength(2)
    expect(html).toContain(`action="${portalPaths.portal.erase(lang)}#done"`)
    expect(main(lang, 'details')).not.toContain(w.otherRecord)
  })
})
