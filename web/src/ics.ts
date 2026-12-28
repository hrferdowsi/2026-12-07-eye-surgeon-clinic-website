// The visit in a calendar (R22a, BA-102; openapi.yaml visit.ics; architecture 3.10): one event, from
// one function, written in two forms: the calendar file and the link that opens Google Calendar with
// the event filled in. Both hold the title, the start and end in UTC, the office address, the time in
// Tehran in words, the office phone and how to cancel; neither holds patient data or the reference.
// The file is one VEVENT with a reminder a day before; its UID is a hash, so a shared calendar does
// not give away the ticket's address; DTSTAMP is when the booking was made, so the file is the same
// on every load. CRLF line ends, lines folded at 75 octets (RFC 5545 section 3.1).
import {
  tehranDate,
  type Instant,
  type Lang,
  type SiteConfig,
  type TicketVM,
} from '@clinic/shared/core'
import { formatPhone } from './format.js'
import { whenLabel } from './format-time.js'
import { dict } from './i18n/index.js'
import { sha256Hex } from './sha256.js'

const utc = (instant: Instant) => instant.replace(/[-:]/g, '').replace(/\.\d+/, '')

function escape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}

function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const out: string[] = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch, 'utf8')
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current)
      current = ''
      size = 0
    }
    current += ch
    size += n
  }
  out.push(current)
  return out.join('\r\n ')
}

export interface VisitEvent {
  title: string
  /** UTC, as both forms write it: 20261212T123000Z. */
  start: string
  end: string
  place: string
  text: string
}

/** Persian pages name no time zone beside a time; a calendar on a phone abroad needs it (R22a). */
const IN_TEHRAN: Record<Lang, boolean> = { fa: true, en: false, ar: false, tg: false }

export function visitEvent(vm: TicketVM, lang: Lang, config: SiteConfig): VisitEvent {
  const t = dict(lang)
  const d = t.forms.done
  const when = whenLabel(vm.startsAt, lang)
  return {
    title: d.eventTitle[vm.whom ?? 'doctor'],
    start: utc(vm.startsAt),
    end: utc(vm.endsAt),
    place: config.office.address[lang],
    text: [
      IN_TEHRAN[lang] ? `${when} ${t.tehranTime}` : when,
      `${d.officePhone}: ${formatPhone(config.office.phone, lang)}`,
      d.toCancel,
    ].join('\n'),
  }
}

/** "visit-2026-12-12.ics": the visit's day in Tehran, in Latin letters and digits. */
export function visitIcsName(vm: TicketVM): string {
  return `visit-${tehranDate(vm.startsAt)}.ics`
}

/** The page a plain link opens; nothing is asked of Google until the patient presses it. No `ctz`:
 *  the times are universal ones. */
export function googleCalendarUrl(vm: TicketVM, lang: Lang, config: SiteConfig): string {
  const e = visitEvent(vm, lang, config)
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${e.start}/${e.end}`,
    details: e.text,
    location: e.place,
  })
  return `https://calendar.google.com/calendar/render?${query.toString()}`
}

export function visitIcs(vm: TicketVM, lang: Lang, config: SiteConfig, host: string): string {
  const e = visitEvent(vm, lang, config)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//drferdousi.com//visit//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${sha256Hex(`${vm.viewKey}@${host}`)}`,
    `DTSTAMP:${utc(vm.createdAt)}`,
    `DTSTART:${e.start}`,
    `DTEND:${e.end}`,
    `SUMMARY:${escape(e.title)}`,
    `LOCATION:${escape(e.place)}`,
    `DESCRIPTION:${escape(e.text)}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(e.title)}`,
    'TRIGGER:-P1D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}
