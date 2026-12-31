// (cr-11-T133; R33b, BA-158, DS-163, DS-185; openapi Q22, Q24) The page that moves a visit, its item in
// the visit's menu, the answer on the day, and the select of calendars on the phone booking.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-move-'))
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
      if (/-visits(-moved)?$|^move|^booking-calendars$|-booking-month$/.test(s.id))
        pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    .trim()
const words = (html: string) => text(html).replace(/ (?=[،,.؟?])/g, '')

describe.each(LANGS)('cr-11-T133 (%s)', (lang) => {
  const t = lang === 'fa' ? staffFa : staffEn
  const w = t.visit.time
  const main = (id: string) =>
    /<main\b[\s\S]*<\/main>/.exec(pages.get(`${lang}/${id}`) ?? '')?.[0] ?? ''

  it('BA-158: the item is in the menu of a booked visit in both drawings, and of no other; a doctor has none', () => {
    const items = [
      ...main('portal-staff-visits').matchAll(/<li class="visit"[^>]*>([\s\S]*?)<\/li>/g),
    ].map((m) => (m[1] ?? '').split(`/time/">${w.title}</a>`).length - 1)
    // seen, in examination, in the office, booked, booked, absent, cancelled
    expect(items).toEqual([0, 0, 0, 2, 2, 0, 0])
    expect(main('portal-doctor-visits')).not.toContain(w.title)
  })
  it('DS-185: the facts with the phone as a call link, the calendar with "show", thirteen months, the days', () => {
    const html = main('move')
    expect(html).toContain(t.visit.mustChange)
    expect(text(html)).toContain(`${w.patient} سارا نادری · `)
    expect(html).toMatch(/<dd>[\s\S]*?<a href="tel:\+98/)
    expect(text(html)).toContain(w.now)
    expect(text(html)).toContain(w.reference)
    expect(html).toMatch(/<form[^>]*action="[^"]*\/time\/#done"/)
    expect(html).toMatch(/<select[^>]*name="doctor"/)
    const show = /<button[^>]*name="show"[^>]*>/.exec(html)?.[0] ?? ''
    expect(show).toMatch(/type="submit"/)
    expect(show).toMatch(/formNoValidate=""/i)
    expect(show).toMatch(/formAction="[^"]*\/time\/#mv-slot-m"/i)
    expect(html.match(/name="month"/g)).toHaveLength(13)
    expect(html).toContain('name="shown_month"')
    expect(html).toContain('id="mv-slot-m"')
    expect(html).toContain(w.legend)
    expect(html).toContain(w.before)
    // Nothing is chosen for the reader.
    expect(html).not.toMatch(/<input[^>]*name="slot"[^>]*checked/)
    // (c15-tech-lead-move-enter) The form has no text field: Enter presses "show", which moves nothing.
    const first = /<button[^>]*type="submit"[^>]*>/.exec(html)?.[0] ?? ''
    expect(first).toContain('name="show"')
  })
  it('after "show" the other calendar stays chosen', () => {
    expect(main('move-doctor')).toMatch(/<option value="3" selected="">/)
    expect(main('move')).toMatch(/<option value="1" selected="">/)
  })
  it('no time chosen, and a time taken: marketing’s sentence, and the times are still there', () => {
    const none = main('move-none')
    expect(none.split(w.none)).toHaveLength(3)
    expect(none).toMatch(/href="#mv-slot"/)
    expect(none).toContain('id="mv-slot-e"')
    const taken = main('move-taken')
    expect(taken).toMatch(/notice--danger"[^>]*role="alert"[^>]*data-focus="summary"/)
    expect(taken).toContain(w.taken)
    for (const html of [none, taken]) expect(html).toContain('name="slot"')
  })
  it('the patient came meanwhile: why, and nothing to send', () => {
    const html = main('move-arrived')
    expect(html).toContain(t.visit.problems.already)
    expect(html).not.toContain('name="slot"')
    expect(html).not.toContain(w.save)
  })
  it('the answer names person, day, time and doctor and says to phone', () => {
    const html = main('portal-staff-visits-moved')
    expect(html.split('id="done"')).toHaveLength(2)
    const done = words(/<p class="notice notice--ok"[\s\S]*?<\/p>/.exec(html)?.[0] ?? '')
    expect(done).toContain('سارا نادری')
    expect(done).toContain(
      lang === 'fa' ? 'شنبه ۲۱ آذر، ساعت ۱۶:۴۵' : 'Saturday 12 December, 16:45',
    )
    expect(done).toContain(lang === 'fa' ? 'با دکتر احمدعلی فردوسی' : 'with Dr Ahmadali Ferdousi')
    expect(done).toContain(w.done.slice(w.done.lastIndexOf('}') + 1).trim())
  })
  it('DS-163: the phone booking has the select of calendars beside its months, once', () => {
    const html = main('booking-calendars')
    expect(html.match(/name="doctor"/g)).toHaveLength(1)
    expect(html).toMatch(/<option value="3" selected="">/)
    expect(html).toMatch(/<button[^>]*name="show"[^>]*>/)
    // One calendar, or a server that names none: no select.
    expect(main('portal-staff-booking-month')).not.toContain('name="show"')
  })
})
