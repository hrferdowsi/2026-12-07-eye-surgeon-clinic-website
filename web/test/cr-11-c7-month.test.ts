// (cr-11-T130; DS-163, BA-150, MK-92; openapi Q24) The phone booking's thirteen months and the shown
// month's days, from the gallery states. In a browser: e2e/cr-11-c7-month.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { daysDict } from '../src/i18n/days.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'web-month-'))
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(mkdtempSync(join(tmpdir(), 'web-month-')), 'sample'),
    outDir,
    contentDir: fixtureContent(join(mkdtempSync(join(tmpdir(), 'web-month-')), 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (s.id.startsWith('portal-staff-booking')) pages.set(`${lang}/${s.id}`, s.render(renderer))
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/portal-staff-${id}`)
  if (html === undefined) throw new Error(`no state ${id}`)
  return html
}
const pills = (html: string) =>
  [...html.matchAll(/<button type="submit"[^>]*name="month"[^>]*>(.*?)<\/button>/g)].map((m) => ({
    tag: m[0],
    name: (m[1] ?? '').replace(/<[^>]+>/g, ''),
  }))

describe('cr-11-T130, DS-163: the months', () => {
  it('thirteen submit buttons, one current, none held back by an empty field; the year on the first, the new year and the last', () => {
    const fa = pills(page('fa', 'booking-month'))
    expect(fa.map((p) => p.name)).toEqual([
      'آذر ۱۴۰۵',
      ...['دی', 'بهمن', 'اسفند', 'فروردین ۱۴۰۶', 'اردیبهشت', 'خرداد'],
      ...['تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر ۱۴۰۶'],
    ])
    const en = pills(page('en', 'booking-month'))
    expect(en.map((p) => p.name)).toEqual([
      'December 2026',
      ...['January 2027', 'February', 'March', 'April', 'May', 'June'],
      ...['July', 'August', 'September', 'October', 'November', 'December 2027'],
    ])
    for (const list of [fa, en]) {
      expect(list.filter((p) => p.tag.includes('aria-current="true"'))).toHaveLength(1)
      for (const p of list) expect(p.tag).toMatch(/formNoValidate=""/i)
    }
  })
  it('the hidden shown_month is the first day of the month on screen', () => {
    for (const lang of LANGS) {
      const html = page(lang, 'booking-month')
      const current = pills(html).find((p) => p.tag.includes('aria-current'))
      const first = /value="([^"]+)"/.exec(current?.tag ?? '')?.[1] ?? 'none'
      expect(html).toContain(`<input type="hidden" name="shown_month" value="${first}"/>`)
    }
  })
  it('no months beside a time that is already set', () => {
    expect(pills(page('fa', 'booking-new'))).toEqual([])
    expect(page('fa', 'booking-new')).not.toContain('shown_month')
  })
  it('a month with no day left says so and keeps the other months and the save button', () => {
    for (const [lang, t] of [
      ['fa', staffFa],
      ['en', staffEn],
    ] as const) {
      const html = page(lang, 'booking-month-none')
      expect(html).toContain(t.bookingForm.noFree)
      expect(pills(html)).toHaveLength(13)
      expect(html).not.toMatch(/<button[^>]*disabled/)
    }
  })
})

describe('bug cr-11-T130-techlead-1: from the one fixed time to the months', () => {
  // (bug cr-11-sit3-functional-1) A month button, not a link: what was typed goes with it.
  const button = (html: string) => {
    const m = /<button\b([^>]*\bname="month"[^>]*)>([^<]+)<\/button>/.exec(html)
    return m === null ? null : { attrs: m[1] ?? '', label: m[2] }
  }
  it('a button to the months of the same day and calendar, which holds back no empty field', () => {
    for (const [lang, t, plang] of [
      ['fa', staffFa, ''],
      ['en', staffEn, '/en'],
    ] as const) {
      const html = page(lang, 'booking-calendar')
      const day = /name="slot" value="(\d{4}-\d\d-\d\d)T/.exec(html)?.[1] ?? 'no day'
      const b = button(html)
      expect(b?.label).toBe(t.bookingForm.another)
      expect(b?.attrs).toContain(`value="${day}"`)
      expect(b?.attrs).toMatch(new RegExp(`formaction="${plang}/staff/bookings/#n-slot-m"`, 'i'))
      expect(b?.attrs).toMatch(/formnovalidate/i)
      expect(html).toMatch(/<input type="hidden" name="doctor" value="2"/)
      expect(html).not.toContain('/staff/bookings/new/month/')
    }
  })
  it('none where the form holds a follow-up, or shows the months', () => {
    for (const id of ['booking-follow-up', 'booking-month', 'booking-request'])
      expect(page('fa', id), id).not.toContain(staffFa.bookingForm.another)
  })
  it('the tab of the days says what the page says', () => {
    expect([staffFa.hoursTabs.closures, staffEn.hoursTabs.closures]).toEqual([
      daysDict('fa').title,
      daysDict('en').title,
    ])
  })
})

describe('cr-11-T130, BA-150: the days and times', () => {
  it('no select and no date input for month, day or time', () => {
    for (const lang of LANGS)
      for (const id of ['booking-month', 'booking-request', 'booking-taken']) {
        expect(page(lang, id)).not.toMatch(/<select[^>]*name="(?:slot|month|day|date|time)"/)
        expect(page(lang, id)).not.toContain('type="date"')
      }
  })
  it('full and closed days say so in words and are no control; free days say how many, 14 at most', () => {
    const fa = page('fa', 'booking-month')
    const off = [...fa.matchAll(/<p class="dp--off">.*?<\/p>/gs)].map((m) => m[0])
    expect(off).toHaveLength(2)
    expect(off.join()).toContain('نوبت خالی ندارد')
    expect(off.join()).toContain('بسته')
    const en = page('en', 'booking-month')
    const free = [...en.matchAll(/<small>(\d+) open<\/small>/g)].map((m) => Number(m[1]))
    expect(free.length).toBeGreaterThan(8)
    expect(Math.max(...free)).toBeLessThanOrEqual(14)
    expect([...en.matchAll(/<input [^>]*type="radio"[^>]* name="slot"/g)]).toHaveLength(
      free.reduce((a, b) => a + b, 0),
    )
  })
  it('the day of the chosen time is open, and no other; with no time chosen the sentence stands under the list', () => {
    const chosen = page('fa', 'booking-month-chosen')
    expect([...chosen.matchAll(/<details name="n-slot-day" open=""/g)]).toHaveLength(1)
    expect([
      ...chosen.matchAll(/<input [^>]*type="radio"[^>]* name="slot"[^>]*checked=""/g),
    ]).toHaveLength(1)
    const empty = page('fa', 'booking-month-slot')
    expect(empty).not.toMatch(/<input [^>]*type="radio"[^>]* name="slot"[^>]*checked=""/)
    expect(empty).toMatch(
      /<fieldset class="field" id="n-slot"[^>]*aria-describedby="n-slot-e n-slot-h"/,
    )
    expect(empty).toContain(staffFa.bookingForm.errors.slot?.required)
    expect(empty).toContain('href="#n-slot"')
  })
  it('the page of the fullest month is at most 28 kB (Brotli)', () => {
    for (const lang of LANGS)
      expect(brotliCompressSync(page(lang, 'booking-month-chosen')).length).toBeLessThanOrEqual(
        28_000,
      )
  })
})
