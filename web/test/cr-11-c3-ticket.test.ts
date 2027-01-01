// cr-11-T25, cr-11-T26: the confirmation, "check a booking" and cancelling, as the renderer writes
// them (R22, R22a, R27; BA-101, BA-102; DS-107, DS-108, DS-109, DS-165; MK-56).
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import {
  paths,
  readBuiltConfig,
  type BuildManifest,
  type Lang,
  type Renderer,
  type SiteConfig,
  type TicketVM,
} from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { VIEW_KEY, fixtureTicket, galleryStates } from '../src/fixtures/states.js'
import { formatPhoneWithCode } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { googleCalendarUrl, visitEvent, visitIcs, visitIcsName } from '../src/ics.js'
import { THEATRE } from '../src/images/manifest.js'
import { readRenderData } from '../src/build/render-data.js'
import { createRendererFrom } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { sha256Hex } from '../src/sha256.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const HOST = 'example.com'
let renderer: Renderer
let withoutGoogle: Renderer
let config: SiteConfig
let ticket: TicketVM

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-c3-ticket-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  config = testConfig('sample')
  const data = readBuiltConfig(outDir)
  withoutGoogle = createRendererFrom({
    manifest: JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as BuildManifest,
    config: { ...data, calendar: { ...data.calendar, google_link: false } },
    renderData: readRenderData(outDir),
  })
  ticket = fixtureTicket(config)
})

const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const page = (id: string, lang: Lang) => {
  const state = galleryStates(config).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no state ${id}`)
  return main(state.render(renderer, lang))
}
const text = (html: string) =>
  html
    .replace(/<(?:wbr|\/?bdi)[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
const list = (html: string) => /<dl class="ticket__who"[\s\S]*?<\/dl>/.exec(html)?.[0] ?? ''

describe('cr-11-T25: the event (R22a, BA-102, DS-108)', () => {
  it('sha256Hex is SHA-256, at every length around a block and with letters outside Latin', () => {
    for (const n of [0, 1, 54, 55, 56, 63, 64, 65, 119, 120, 1000]) {
      const x = 'a'.repeat(n)
      expect(sha256Hex(x), String(n)).toBe(createHash('sha256').update(x).digest('hex'))
    }
    expect(sha256Hex('نوبت ۱۲')).toBe(createHash('sha256').update('نوبت ۱۲').digest('hex'))
  })

  it('BA-102: the file: UTC, whom, address, Tehran time, phone, cancelling, one reminder a day before, no METHOD, a hashed UID', () => {
    for (const lang of LANGS) {
      const file = visitIcs(ticket, lang, config, HOST)
      const lines = file.replace(/\r\n /g, '').split('\r\n')
      const event = visitEvent(ticket, lang, config)
      expect(lines).toContain(`DTSTART:${event.start}`)
      expect(lines).toContain(`DTEND:${event.end}`)
      expect(event.start).toMatch(/^\d{8}T\d{6}Z$/)
      expect(lines).toContain('STATUS:CONFIRMED')
      expect(lines.filter((l) => l === 'TRIGGER:-P1D')).toHaveLength(1)
      expect(file).not.toContain('METHOD')
      const uid = lines.find((l) => l.startsWith('UID:'))?.slice(4)
      expect(uid).toBe(createHash('sha256').update(`${VIEW_KEY}@${HOST}`).digest('hex'))
      expect(file).not.toContain(VIEW_KEY)
      expect(event.title).toBe(dict(lang).forms.done.eventTitle.doctor)
      expect(event.place).toBe(config.office.address[lang])
      expect(event.text).toContain(dict(lang).forms.done.toCancel)
    }
    expect(visitEvent(ticket, 'fa', config).text).toContain('به وقت تهران')
    expect(visitEvent(ticket, 'en', config).text).toContain('Tehran time')
  })

  it('BA-102, BA-101: neither form holds patient data or the reference', () => {
    const mine: TicketVM = {
      ...ticket,
      details: {
        name: { first: 'Sample', last: 'Parent', firstEn: '', lastEn: '' },
        phone: { e164: '+96890000011', cc: '968' },
        email: 'parent@example.com',
        emailMasked: false,
      },
    }
    for (const form of [
      visitIcs(mine, 'en', config, HOST),
      decodeURIComponent(googleCalendarUrl(mine, 'en', config)),
    ])
      for (const secret of ['Sample', 'Parent', '9000', 'parent@', ticket.reference, VIEW_KEY])
        expect(form).not.toContain(secret)
  })

  it('DS-108: the Google link is the same event as the file, in universal time and with no zone', () => {
    for (const lang of LANGS) {
      const event = visitEvent(ticket, lang, config)
      const url = new URL(googleCalendarUrl(ticket, lang, config))
      expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
      expect(Object.fromEntries(url.searchParams)).toEqual({
        action: 'TEMPLATE',
        text: event.title,
        dates: `${event.start}/${event.end}`,
        details: event.text,
        location: event.place,
      })
    }
  })

  it('the file is named by the day in Tehran, in Latin digits', () => {
    expect(visitIcsName({ ...ticket, startsAt: '2026-12-12T21:00:00Z' })).toBe(
      'visit-2026-12-13.ics',
    )
  })
})

describe('cr-11-T25: the confirmation (R22, DS-107, DS-108, DS-165)', () => {
  it('DS-108: two controls in every language, each with its hint; the Google one only while the setting is on', () => {
    for (const lang of LANGS) {
      const t = dict(lang).forms.done
      const cal = /<div class="cal">[\s\S]*?<\/div>/.exec(page('ticket', lang))?.[0] ?? ''
      expect(text(cal).trim()).toBe(
        `${t.google} ${t.googleHint} ${t.calendarFile} ${t.calendarFileHint}`,
      )
      expect(cal).toMatch(/<a href="[^"]*visit\.ics" download="visit-\d{4}-\d\d-\d\d\.ics">/)
      expect(t.calendarFile + t.calendarFileHint).not.toMatch(/android|اندروید|أندرو\u064Aد/i)
      const off = withoutGoogle.ticket(ticket, lang)
      expect(off).not.toContain('calendar.google.com')
      expect(off).toContain('visit.ics')
    }
  })
  it('DS-107: name, number with its country code and email in a labelled list, with whom beside the time; never without the server saying so', () => {
    for (const lang of LANGS) {
      const html = page('ticket-details', lang)
      const t = dict(lang).forms
      expect(list(html)).toContain(`aria-label="${t.booking.detailsHeading}"`)
      const words = text(list(html))
      for (const w of [t.done.name, t.done.mobile, t.booking.email]) expect(words).toContain(w)
      expect(words).toContain('test.patient.eye.office1@example.com')
      expect(words).toContain(lang === 'en' ? '+968 9000 0011' : '+98 ')
      expect(text(html)).toContain(t.done.withDoctor(config.doctor.name[lang]))
      expect(list(page('ticket', lang))).toBe('')
    }
    const other = text(page('ticket-optometrist', 'fa'))
    expect(other).toContain('با بینایی‌سنج')
    expect(other).not.toContain('با دکتر احمدعلی')
  })

  it('DS-107, BA-101: the reason and the note are on no ticket, and the heading says the visit is booked', () => {
    expect(text(page('ticket', 'fa'))).toContain('نوبت شما ثبت شد')
    expect(text(page('ticket', 'en'))).toContain('Your visit is booked')
    for (const lang of LANGS)
      for (const id of ['ticket-details', 'check-result', 'check-cancelled'])
        expect(text(page(id, lang))).not.toContain(dict(lang).forms.booking.reason)
  })

  it('DS-165: the map is the office page’s own, only on the confirmation; the directions link is kept for offline', () => {
    for (const lang of LANGS) {
      const html = page('ticket-details', lang)
      // One on the page, and one on the sheet that only prints (cr-11-T124).
      const [shown, sheet] = html.split('<div class="slip slip--visit">')
      expect(shown?.match(/<figure class="map/g)).toHaveLength(1)
      expect(sheet?.match(/<figure class="map/g)).toHaveLength(1)
      expect(html).toContain(`href="${paths.office(lang)}" data-keep=""`)
      expect(page('check-result', lang)).not.toContain('<figure class="map')
      expect(page('ticket-cancelled', lang)).not.toContain('<figure class="map')
    }
  })

  it('standards 10: the page with the details and the map stays within 28 kB', () => {
    for (const lang of LANGS) {
      const state = galleryStates(config).find((s) => s.id === 'ticket-details')
      const html = state?.render(renderer, lang) ?? ''
      expect(brotliCompressSync(html).length, lang).toBeLessThanOrEqual(28 * 1024)
    }
  })

  it('Q3: a number is written with its code and in groups', () => {
    expect(formatPhoneWithCode({ e164: '+989120000011', cc: '98' })).toBe('+98 912 000 0011')
    expect(formatPhoneWithCode({ e164: '+96890000011', cc: '968' })).toBe('+968 9000 0011')
    expect(formatPhoneWithCode({ e164: '+992900000011', cc: '992' })).toBe('+992 90 000 0011')
    expect(formatPhoneWithCode({ e164: '+14155550100', cc: '1' })).toBe('+1 415 555 0100')
    expect(formatPhoneWithCode({ e164: '+9647900000011', cc: '964' })).toBe('+964 790 000 0011')
  })
})

describe('cr-11-T26: check and cancel (R27, BA-101, DS-107, MK-56)', () => {
  it('DS-107: the result, the question and the cancelled page show the details, the email masked', () => {
    for (const lang of LANGS)
      for (const id of ['check-result', 'check-cancelled']) {
        const who = list(page(id, lang))
        expect(who, `${lang}/${id}`).toContain('class="masked"')
        expect(who).toContain('m•••@')
      }
  })

  it('DS-107: the question names the patient, the time and whom the visit is with', () => {
    const q = (id: string, lang: Lang) =>
      text(/<h2 id="cx-h">[\s\S]*?<\/h2>/.exec(page(id, lang))?.[0] ?? '').trim()
    expect(q('check-confirm', 'fa')).toMatch(/^نوبت مریم نمونه، .+ با دکتر فردوسی لغو شود؟$/)
    expect(q('check-confirm', 'en')).toMatch(
      /^Cancel the visit of Sample Parent on .+, with Dr Ferdousi\?$/,
    )
    expect(q('check-confirm-optometrist', 'fa')).toContain('با بینایی‌سنج لغو شود؟')
    expect(q('check-confirm', 'tg')).toContain('назди духтур Фирдавсӣ')
  })

  it('MK-56: cancelling is the filled button, keeping the outlined one', () => {
    const html = page('check-confirm', 'fa')
    const t = dict('fa').forms.check
    expect(html).toMatch(new RegExp(`<button class="btn"[^>]*>${t.confirmYes}</button>`))
    expect(html).toMatch(new RegExp(`class="btn btn--line"[^>]*>${t.confirmNo}<`))
  })

  it('R22a: a cancelled visit: the time struck out, the calendar line, no calendar control, a way to a new visit', () => {
    for (const lang of LANGS)
      for (const id of ['check-cancelled', 'check-found-cancelled', 'ticket-cancelled']) {
        const html = page(id, lang)
        const t = dict(lang).forms
        expect(html, `${lang}/${id}`).toMatch(/<b><s>[^<]+<\/s><\/b>/)
        expect(text(html)).toContain(t.done.calendarRemove)
        expect(html).not.toContain('class="cal"')
        if (id !== 'ticket-cancelled')
          expect(html).toContain(
            `<a class="btn" href="${paths.booking(lang)}">${t.check.bookAgain}</a>`,
          )
      }
  })
})
