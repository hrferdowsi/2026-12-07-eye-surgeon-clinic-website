// The calendar file of a booking (R22a; openapi.yaml visit.ics): one VEVENT with UTC start and
// end, the office address, a UID from the view key, DTSTAMP from when the booking was made (so the
// file is the same on every load), and no patient data or reference. CRLF line ends, lines folded
// at 75 octets (RFC 5545 section 3.1).
import type { Instant, Lang, SiteConfig, TicketVM } from '@clinic/shared/core'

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

export function visitIcs(vm: TicketVM, lang: Lang, config: SiteConfig, host: string): string {
  const summary = config.doctor.name[lang]
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//drferdousi.com//visit//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${vm.viewKey}@${host}`,
    `DTSTAMP:${utc(vm.createdAt)}`,
    `DTSTART:${utc(vm.startsAt)}`,
    `DTEND:${utc(vm.endsAt)}`,
    `SUMMARY:${escape(summary)}`,
    `LOCATION:${escape(config.office.address[lang])}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}
