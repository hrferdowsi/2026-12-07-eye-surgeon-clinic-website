// (cr-11-T129; R70a, BA-143, BA-144, DS-161; openapi Q23) The likely record of an unlinked visit: the
// mark on the row, the records in the opened visit in both its drawings, the rows at check-in, and
// what the new record's form tells of the booking. From the gallery states, in both languages.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c8-match-'))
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
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/-visits(-match)?$|^link$|^record-new/.test(s.id))
        pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const main = (lang: CoreLang, id: string) =>
  /<main\b[\s\S]*<\/main>/.exec(pages.get(`${lang}/${id}`) ?? '')?.[0] ?? ''
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()
/** Each visit as its two drawings: the line from 64rem, and the row that opens below it. */
const visits = (lang: CoreLang, id: string) =>
  [...main(lang, id).matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => {
    const row = m[1] ?? ''
    const at = row.indexOf('<details class="v v--narrow')
    return [row.slice(0, at), row.slice(at)]
  })
const marks = (html: string) => /<p class="v__marks">[\s\S]*?<\/p>/.exec(html)?.[0] ?? ''
/** The block of the records: from its box to the facts below it. */
const block = (html: string) => {
  const at = html.indexOf('<div class="match">')
  return at < 0 ? '' : html.slice(at, html.indexOf('<dl', at))
}

describe.each(LANGS)('cr-11-T129, BA-143: the visits list (%s)', (lang) => {
  const v = dict(lang).visit
  const n = (x: number) => (lang === 'fa' ? '۰۱۲۳۴۵۶۷۸۹'.charAt(x) : String(x))
  const [one, several, none, likely] = [0, 1, 2, 3]
  const at = (i: number) => visits(lang, 'portal-staff-visits-match')[i] ?? []

  it('the mark is one of three, in both drawings: likely, how many are possible, none found', () => {
    for (const [i, words, cls] of [
      [one, v.match.possible(n(1), true), 'tag tag--off'],
      [several, v.match.possible(n(4), false), 'tag tag--off'],
      [none, v.match.none, 'tag tag--off'],
      [likely, v.match.likely, 'tag tag--likely'],
    ] as const) {
      expect(at(i)).toHaveLength(2)
      for (const d of at(i)) {
        expect(marks(d)).toContain(`<span class="${cls}">${words}</span>`)
        expect(d).not.toContain(v.notLinked)
      }
    }
  })
  it('opened: name, number, birth year, what agrees and the record’s mark; never a phone or an email', () => {
    for (const d of at(likely)) {
      const m = block(d)
      expect(text(m)).toContain(v.number)
      expect(text(m)).toContain(dict(lang).patients.unverified)
      expect(text(m)).toContain(
        `${v.match.same} ${[v.match.what.phone, v.match.what.name].join(dict(lang).sep)}`,
      )
      expect(text(m)).toMatch(/[۲2][۰0]{3}/)
    }
    for (const row of visits(lang, 'portal-staff-visits-match'))
      for (const d of row) expect(block(d)).not.toMatch(/tel:|class="tel"|class="mail"|@/)
  })
  it('a conflict says so; an archived record opens and has no link button', () => {
    for (const d of at(several)) {
      const records = block(d).split('<div class="match__rec">').slice(1)
      expect(records).toHaveLength(3)
      const [conflict = '', other = '', archived = ''] = records
      expect(text(conflict)).toContain(v.match.conflict)
      expect(text(other)).not.toContain(v.match.conflict)
      expect(text(other)).toContain(dict(lang).patients.duplicate)
      expect(text(archived)).toContain(dict(lang).patients.archived)
      expect(archived).not.toContain('<form')
      expect(archived).toContain(`href="${portalPaths.staff.patient(lang, 11)}"`)
    }
  })
  it('"link to this record" is a POST that only links; "find another or create one" stands once, also with none found', () => {
    for (const i of [one, several, none, likely])
      for (const d of at(i)) {
        const m = block(d)
        const forms = [...m.matchAll(/<form\b[\s\S]*?<\/form>/g)].map((x) => x[0])
        expect(forms).toHaveLength([1, 2, 0, 1][i] ?? -1)
        for (const f of forms) {
          expect(f).toMatch(/action="[^"]*\/staff\/bookings\/\d+\/link\/"/)
          expect(f).toMatch(/method="post"/)
          expect(f).toMatch(/name="csrf" value="[^"]+"/)
          expect(f).toMatch(/name="patient" value="\d+"/)
          expect(f).toContain('name="only" value="link"')
          expect(text(f)).toBe(v.match.link)
        }
        expect(m.split(v.match.other)).toHaveLength(2)
        expect(m).toMatch(/<a class="btn btn--quiet btn--s" href="[^"]*\/link\/"/)
        // DS-67: the row's one filled button is "Check in".
        expect([...d.matchAll(/class="btn btn--s"/g)]).toHaveLength(1)
      }
  })
  it('BA-108: the key of the tags has the three marks and says that each means "not linked"', () => {
    const key = (id: string) =>
      text(/<p class="tagkey[\s\S]*?<\/p>/.exec(main(lang, id))?.[0] ?? '')
    const k = key('portal-staff-visits-match')
    expect(k).toContain(
      [v.match.likely, v.match.possible(n(2), false), v.match.none, v.key.notLinked].join(' '),
    )
    expect(k).not.toContain(` ${v.notLinked} `)
    expect(key('portal-doctor-visits')).toContain(` ${v.notLinked} `)
    expect(key('portal-doctor-visits')).not.toContain(v.match.likely)
  })
  it('R60, contract 1.27.9: the year is that of the page’s calendar when the whole birth date is there', () => {
    // 2 April 1988 is 13 Farvardin 1367.
    for (const d of at(one))
      expect(text(block(d))).toContain(dict(lang).patients.born(lang === 'fa' ? '۱۳۶۷' : '1988'))
  })
  it('a doctor sees "not linked", no record named and no control', () => {
    for (const id of ['portal-doctor-visits', 'portal-doctor-visits-match']) {
      const html = main(lang, id)
      expect(html).toContain(v.notLinked)
      expect(html).not.toContain('class="match"')
      expect(html).not.toMatch(/\/link\/"/)
      for (const w of [v.match.likely, v.match.none, v.match.link, v.match.other])
        expect(html).not.toContain(w)
    }
  })
})

describe.each(LANGS)('cr-11-T129: check-in and the new record (%s)', (lang) => {
  const t = dict(lang)
  it('DS-161: each row says likely or possible and what agrees, with the whole phone and the email', () => {
    const rows = [...main(lang, 'link').matchAll(/<li class="row[\s\S]*?<\/li>/g)].map((m) => m[0])
    expect(rows).toHaveLength(2)
    const [first = '', second = ''] = rows
    expect(first).toContain(`<span class="tag tag--likely">${t.visit.match.likely}</span>`)
    expect(second).toContain(`<span class="tag tag--off">${t.visit.match.possibleRecord}</span>`)
    const w = t.visit.match.what
    expect(text(first)).toContain(
      `${t.visit.match.same} ${[w.number, w.phone, w.name].join(t.sep)}`,
    )
    expect(text(second)).toContain(`${t.visit.match.same} ${w.name}`)
    expect(first).toContain('maryam.record@example.com')
    expect(text(second)).toContain('+98 912 000 0012')
  })
  it('BA-144: from a booking the form says so, with the age given and the typed number; else nothing', () => {
    const r = t.record.fromBooking
    const seven = lang === 'fa' ? '۷' : '7'
    const html = text(main(lang, 'record-new-desk'))
    expect(html).toContain(r.line)
    // The age stands under the birth date, read with it, and nowhere else.
    const birth =
      /<fieldset[^>]*id="p-birth"[\s\S]*?<\/fieldset>/.exec(main(lang, 'record-new-desk'))?.[0] ??
      ''
    expect(birth).toContain(`<p class="hint" id="p-birth-n">${r.age(seven)}</p>`)
    expect(birth).toMatch(/aria-describedby="p-birth-h p-birth-n"/)
    expect(html.split(r.age(seven))).toHaveLength(2)
    expect(main(lang, 'record-new')).not.toContain('p-birth-n')
    expect(html).toContain(lang === 'fa' ? '۲۰۰۰۰۱۵' : '2000015')
    expect(html).toContain(r.number)
    // The birth date itself stays empty.
    expect(main(lang, 'record-new-desk')).toMatch(/id="p-birth_year"[^>]*value=""/)
    expect(text(main(lang, 'record-new'))).not.toContain(r.line)
  })
})
