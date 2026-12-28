// W5: the renderer's dynamic pages from fixtures: dates, reference, forms against the contract,
// the calendar file, and every gallery state rendered without a fault.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Renderer, SiteConfig, TicketVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { BOOKING_BUDGET, writeGallery } from '../src/build/gallery.js'
import { fixtureTicket, galleryStates } from '../src/fixtures/states.js'
import { createRenderer } from '../src/renderer.js'
import { THEATRE } from '../src/images/manifest.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-booking-'))
let renderer: Renderer
let config: SiteConfig
let outDir = ''
let ticket: TicketVM

beforeAll(async () => {
  outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  config = testConfig('sample')
  ticket = fixtureTicket(config)
})

const state = (id: string) => {
  const s = galleryStates(config).find((x) => x.id === id)
  if (s === undefined) throw new Error(`no state ${id}`)
  return s
}
const text = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
/** Every tag of `name` whose attributes include all of `attrs`, in any order. */
const tags = (html: string, name: string, attrs: readonly string[]) =>
  [...html.matchAll(new RegExp(`<${name}\\s[^>]*>`, 'g'))]
    .map((m) => m[0])
    .filter((tag) => attrs.every((a) => tag.includes(a)))
const when = (html: string) => /class="ticket__when"><b>([^<]*)<\/b>/.exec(html)?.[1] ?? ''

describe('dates and the reference', () => {
  it('R2, R3, R21, R22: the same instant in Jalali with Persian digits and in Gregorian with one "Tehran time"', () => {
    // 2026-12-12T12:30:00Z is Saturday 12 December 2026, 16:00 in Tehran: 21 Azar 1405.
    const vm = { ...ticket, startsAt: '2026-12-12T12:30:00Z' }
    const fa = when(renderer.ticket(vm, 'fa'))
    const en = when(renderer.ticket(vm, 'en'))
    expect(fa).toBe('شنبه ۲۱ آذر ۱۴۰۵، ساعت ۱۶:۰۰')
    expect(en).toBe('Saturday 12 December 2026, 16:00 Tehran time')
    expect(en.match(/Tehran time/g)).toHaveLength(1)
  })

  it('R21a: the English ticket also shows the Jalali date', () => {
    const vm = { ...ticket, startsAt: '2026-12-12T12:30:00Z' }
    expect(text(renderer.ticket(vm, 'en'))).toContain(
      'In the Persian calendar: Saturday 21 Azar 1405',
    )
  })

  it('BA-94, DS-101 (R2a): the reference is one run in the page’s digits', () => {
    expect(renderer.ticket(ticket, 'fa')).toContain('<b class="ref">۴۸۲۹۱۷۳۵</b>')
    expect(renderer.ticket(ticket, 'en')).toContain('<b class="ref">48291735</b>')
  })

  it('R22: a number that is not Iranian gets the configured variant, never the sentence about phoning', () => {
    const abroad = text(renderer.ticket({ ...ticket, abroad: true }, 'en'))
    expect(abroad).toContain(config.booking.abroad_ticket_line.en)
    expect(abroad).not.toContain('The office will phone only if the time has to change.')
    expect(text(renderer.ticket(ticket, 'en'))).toContain(
      'The office will phone only if the time has to change.',
    )
  })
})

describe('forms against the contract', () => {
  const booking = () => state('booking').render(renderer, 'en')
  // (cr-11-T19) "Request a call" is a page of its own.
  const request = () => state('request').render(renderer, 'en')
  const forms = (html: string) => [...html.matchAll(/<form [^>]*>/g)].map((m) => m[0])

  it('openapi.yaml: every patient form posts to the contract’s path with the contract’s field names', () => {
    const html = booking()
    expect(tags(html, 'form', ['action="/en/booking/"', 'method="post"'])).toHaveLength(1)
    expect(forms(html)).toHaveLength(1)
    for (const name of [
      'slot',
      'first',
      'last',
      'tel',
      'child',
      'age',
      'reason',
      'email',
      'note',
      'source',
      'consent',
      'form_token',
      'company_site',
    ])
      expect(html, name).toMatch(new RegExp(`name="${name}"`))
    const call = request()
    expect(tags(call, 'form', ['action="/en/request/"', 'method="post"'])).toHaveLength(1)
    expect(forms(call)).toHaveLength(1)
    for (const name of ['first', 'last', 'tel', 'whom', 'reason', 'email', 'note', 'consent'])
      expect(call, name).toMatch(new RegExp(`name="${name}"`))
    expect(call).toMatch(/name="days" value="sat"/)
    const check = state('check').render(renderer, 'fa')
    expect(forms(check)[0]).toMatch(/action="\/check\/"/)
    expect(check).toMatch(/name="ref"/)
    const confirm = state('check-confirm').render(renderer, 'fa')
    expect(confirm).toMatch(/action="\/check\/cancel\/"[\s\S]*name="confirm" value="yes"/)
  })

  it('rules 12 and 13: the hidden token and the unreachable trap field, on each form', () => {
    for (const html of [booking(), request()]) {
      expect(
        tags(html, 'input', ['type="hidden"', 'name="form_token"', 'value="fixture-token-']),
      ).toHaveLength(1)
      const traps = tags(html, 'input', ['name="company_site"', 'tabindex="-1"', 'value=""'])
      expect(traps).toHaveLength(1)
      for (const t of traps) expect(t.toLowerCase()).toContain('autocomplete="off"')
      expect(html.match(/<div class="trap" aria-hidden="true"><input /g)).toHaveLength(1)
    }
  })

  it('R17: the short privacy line with the configured retention and the agreement tick unticked', () => {
    expect(booking()).toContain(
      `deleted ${String(config.booking.retention_months)} months after the date of the visit`,
    )
    expect(request()).toContain(
      `deleted ${String(config.booking.retention_months)} months after the office closes your request`,
    )
    for (const html of [booking(), request()]) {
      const ticks = tags(html, 'input', ['type="checkbox"', 'name="consent"', 'value="on"'])
      expect(ticks).toHaveLength(1)
      for (const t of ticks) expect(t).not.toContain('checked')
    }
  })

  it('R24, state 06: a refused form names each field’s problem and ties it to the field', () => {
    const html = state('invalid').render(renderer, 'en')
    expect(html.indexOf('class="errsum')).toBeLessThan(html.indexOf('name="slot"'))
    expect(html).toContain('3 fields need your attention')
    expect(html).toMatch(
      /id="b-tel"[^>]*aria-invalid="true"[^>]*aria-describedby="b-tel-h b-tel-s b-tel-e"/,
    )
    expect(html).toContain('<a href="#b-age">Enter the child&#x27;s age in years.</a>')
  })

  it('R25c, state 04: the time was taken, the entries are kept and the three nearest times offered', () => {
    const html = state('taken').render(renderer, 'fa')
    expect(html).toContain('این زمان چند لحظه پیش گرفته شد.')
    expect(html.match(/<label class="choice"><input type="radio"[^>]*name="slot"/g)).toHaveLength(3)
    expect(html).toMatch(/name="first"[^>]*value="مریم"/)
    expect(html).toMatch(/name="last"[^>]*value="نمونه"/)
  })

  it('R25d, state 03: nothing free, the call link and "Request a call" as the main action, and no form', () => {
    const html = state('no-free-time').render(renderer, 'en')
    expect(html).toContain('No time is free in the next 45 days.')
    expect(html).not.toContain('data-form-region="booking"')
    expect(html).not.toContain('data-form-region="request"')
    expect(html).toMatch(/<a class="or__tel" href="tel:\+98/)
    expect(html).toContain('<a class="btn" href="/en/request/">Request a call</a>')
  })

  it('rule 11: the page carries the notices forms.js shows, in template elements', () => {
    const html = booking()
    for (const n of ['uncertain-booking', 'uncertain-request', 'offline', 'failed'])
      expect(html).toContain(`<template data-notice="${n}">`)
  })
})

describe('the calendar file', () => {
  it('R22a: valid iCalendar with UTC start and end for the Tehran time and DTSTAMP from createdAt', () => {
    const vm = { ...ticket, startsAt: '2026-12-12T12:30:00Z', endsAt: '2026-12-12T12:45:00Z' }
    const ics = renderer.visitIcs(vm, 'en')
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true)
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
    // (cr-11-T5, cr-11-40) one word for the office, also inside the file
    expect(unfolded).toContain('\r\nPRODID:-//drferdousi.com//visit//EN\r\n')
    expect(unfolded).toContain('\r\nDTSTART:20261212T123000Z\r\n')
    expect(unfolded).toContain('\r\nDTEND:20261212T124500Z\r\n')
    expect(unfolded).toContain(`\r\nDTSTAMP:${ticket.createdAt.replace(/[-:]/g, '')}\r\n`)
    expect(unfolded).toContain(`UID:${ticket.viewKey}@`)
    expect(unfolded).toContain('LOCATION:Unit 4\\, 2nd floor')
    expect(unfolded).not.toContain(ticket.reference)
    expect((unfolded.match(/BEGIN:VEVENT/g) ?? []).length).toBe(1)
    expect(renderer.visitIcs(vm, 'en')).toBe(ics)
  })
})

describe('the renderer', () => {
  it('standards section 7: every gallery state renders a whole document in both languages, with no undefined or empty heading', () => {
    for (const s of galleryStates(config))
      for (const lang of ['fa', 'en'] as const) {
        const html = s.render(renderer, lang)
        expect(html.startsWith('<!doctype html><html lang="'), s.id).toBe(true)
        expect(html.endsWith('</html>'), s.id).toBe(true)
        expect(html, s.id).not.toMatch(/>(?:undefined|null|NaN)</)
        expect(html, s.id).not.toMatch(/<h[1-3][^>]*>\s*<\/h[1-3]>/)
        expect(html, s.id).not.toMatch(/<[a-zA-Z][^>]*?\s(?:style|on[a-z]+)\s*=/)
      }
  })

  it('the staff functions answer with a whole document until the staff task builds them', () => {
    expect(renderer.staff.signIn({ problem: null, user: '' })).toMatch(
      /^<!doctype html>[\s\S]*<\/html>$/,
    )
  })

  it('standards section 10: the booking page with every week of times stays within its budget', () => {
    const result = writeGallery(outDir)
    expect(result.bookingBytes.fa).toBeGreaterThan(5_000)
    // cr-2-T8: the Arabic and Tajik booking pages too.
    expect(result.bookingBytes.tg).toBeGreaterThan(5_000)
    expect(Math.max(...Object.values(result.bookingBytes))).toBeLessThanOrEqual(BOOKING_BUDGET)
  })
})
