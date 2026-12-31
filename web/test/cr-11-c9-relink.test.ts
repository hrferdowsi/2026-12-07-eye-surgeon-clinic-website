// (cr-11-T146, cr-11-T131's mark on the row; R70a, R33b, BA-143, BA-146, DS-161, MK-93; openapi Q22,
// Q23) A wrong link corrected: the block of a linked visit, the link page in its second use, the
// question before a link is removed, and the day's two answers. From the gallery, in both languages.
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

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-relink-'))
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
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/-visits(-(match|must-change|relinked|unlinked))?$|^(un)?link(-|$)/.test(s.id))
        pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()
/** Words alone: a name or a number in a part of its own leaves no space before a comma. */
const words = (html: string) => text(html).replace(/ (?=[،,.؟?])/g, '')

describe.each(LANGS)('cr-11-T146 (%s)', (lang) => {
  const t = lang === 'fa' ? staffFa : staffEn
  const v = t.visit
  const main = (id: string) =>
    /<main\b[\s\S]*<\/main>/.exec(pages.get(`${lang}/${id}`) ?? '')?.[0] ?? ''
  const visits = (id: string) =>
    [...main(id).matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1] ?? '')
  const digits = (x: string) =>
    lang === 'fa' ? x.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.charAt(Number(d))) : x
  const say = (s: string, name: string, no: string) =>
    s.replace('{name}', name).replace('{number}', digits(no))

  it('BA-143, DS-161: a linked visit names its record with two controls in both drawings, until it is seen', () => {
    // seen, in examination, in the office, booked without a record, booked, absent, cancelled
    const linked = visits('portal-staff-visits').map(
      (x) => x.split('class="match match--linked"').length - 1,
    )
    expect(linked).toEqual([0, 2, 2, 0, 2, 2, 0])
    const [, , here = ''] = visits('portal-staff-visits')
    const blocks = here.split('class="match match--linked"').slice(1)
    for (const b of blocks) {
      const box = b.slice(0, b.indexOf('<dl'))
      expect(text(box)).toContain(`Sample Adult ${v.number} ${digits('2000015')}`)
      expect([...box.matchAll(/<a class="btn[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual([
        v.wrong.another,
        v.wrong.remove,
      ])
      expect(box).toMatch(/href="[^"]*\/staff\/bookings\/\d+\/link\/"/)
      expect(box).toMatch(/href="[^"]*\/staff\/bookings\/\d+\/unlink\/"/)
    }
    // The number stands once in each drawing.
    expect(here.split(v.number)).toHaveLength(3)
  })
  it('a doctor has neither control and still reads the number', () => {
    const html = main('portal-doctor-visits')
    expect(html).not.toContain('match--linked')
    expect(html).not.toContain(v.wrong.remove)
    expect(text(html)).toContain(v.number)
  })

  it('the link page: the record linked now first, tagged, no button; the others replace it; nothing is created', () => {
    const html = main('link-again')
    const rows = [...html.matchAll(/<li class="row[\s\S]*?<\/li>/g)].map((m) => m[0])
    expect(rows).toHaveLength(2)
    const [now = '', other = ''] = rows
    expect(now).toContain(v.wrong.now)
    expect(now).not.toContain('<form')
    expect(now).toContain('maryam.record@example.com')
    expect(now).toMatch(/href="tel:/)
    expect(now).toContain(v.openRecord)
    expect(other).toContain('loose@example.com')
    expect(other).toMatch(/href="tel:/)
    expect(other).toContain(v.match.link)
    const button = /<button[^>]*>/.exec(other)?.[0] ?? ''
    expect(button).toMatch(/name="replace"/)
    expect(button).toMatch(/value="15"/)
    expect(button).toMatch(/formAction="[^"]*\/link\/#done"/i)
    expect(html).not.toContain(v.create)
    expect(html).not.toContain('data-do="create"')
    expect(html).not.toContain(v.thisOne)
    // The look-up of T89 is there, and offers no new record.
    expect(html).toMatch(/data-combo="[^"]*\/staff\/suggest\/patients\/" data-place="message"/)
    expect(html).toMatch(/<input[^>]*id="ci-q"[^>]* name="q"/)
  })
  it('after a search the results replace too; a visit seen meanwhile offers nothing', () => {
    const found = main('link-again-results')
    expect(found.split('name="replace"')).toHaveLength(3)
    const seen = main('link-again-seen')
    expect(seen).toContain(v.linkProblems.seen)
    expect(seen).toMatch(/role="alert"/)
    expect(seen).not.toContain('<form')
  })
  it('the first use of the page is unchanged: checks in, may create, sends no `replace`', () => {
    const html = main('link')
    expect(html).toContain('data-place="check_in"')
    expect(html).toContain('data-do="create"')
    expect(html).toContain(v.create)
    expect(html).not.toContain('name="replace"')
    expect(html).not.toContain(v.wrong.now)
  })

  it('the question names the record and the visit; of a patient who is here it says "back to booked"', () => {
    const html = main('unlink')
    const h1 = /<h1[\s\S]*?<\/h1>/.exec(html)?.[0] ?? ''
    expect(words(h1)).toBe(say(v.wrong.question, 'Sample Adult', '2000015'))
    expect(h1).toContain('data-focus="heading"')
    expect(html).toContain(v.wrong.stays)
    expect(html).toContain(v.wrong.again)
    expect(text(html)).toContain(v.status.arrived)
    const form = /<form[\s\S]*<\/form>/.exec(html)?.[0] ?? ''
    expect(form).toMatch(
      /action="[^"]*\/unlink\/#done" method="post"|method="post" action="[^"]*\/unlink\/#done"/,
    )
    expect(form).toMatch(/name="patient" value="15"/)
    expect(form).toMatch(/name="csrf" value="[^"]+"/)
    expect(main('unlink-booked')).not.toContain(v.wrong.again)
  })

  it('the answers: the new record named, once, at #done; the earlier record’s email in a warning under it', () => {
    const html = main('portal-staff-visits-relinked')
    expect(html.split('id="done"')).toHaveLength(2)
    const done = /<p class="notice notice--ok"[\s\S]*?<\/p>/.exec(html)?.[0] ?? ''
    expect(words(done)).toContain(say(v.wrong.changed, 'Sample Adult', '2000015'))
    const warn = html.indexOf('notice--warn')
    expect(warn).toBeGreaterThan(html.indexOf('id="done"'))
    expect(html.slice(warn - 40, warn + 80)).toContain('role="status"')
    expect(html).toContain(
      `href="${portalPaths.staff.section(lang, 17, 'details')}#d-email">${v.wrong.checkEmail}</a>`,
    )
    const gone = main('portal-staff-visits-unlinked')
    expect(gone.split('id="done"')).toHaveLength(2)
    expect(words(gone)).toContain(say(v.wrong.sameEmail, 'Sample Adult', '2000015'))
    expect(gone.indexOf('notice--warn')).toBeGreaterThan(gone.indexOf('id="done"'))
    expect(main('portal-staff-visits')).not.toContain(v.wrong.checkEmail)
  })

  it('cr-11-T131, BA-146, MK-93: "time must change" on the visit in both drawings, not on a cancelled one', () => {
    const marks = visits('portal-staff-visits-must-change').map(
      (x) => x.split('class="tag tag--move"').length - 1,
    )
    expect(marks).toEqual([2, 2, 0])
    expect(main('portal-staff-visits-must-change')).toContain(v.mustChange)
    expect(main('portal-staff-visits')).not.toContain(v.mustChange)
  })
})
