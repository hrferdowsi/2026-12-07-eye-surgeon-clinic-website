// Digits, phone numbers, references and text cleaning (openapi.yaml rules 6 and 7; R24).
// The only place either side normalises digits or checks a phone number (standards section 6).
import type { Phone, Reference } from './types.js'

/** Persian (U+06F0..) and Arabic-Indic (U+0660..) digits to Latin. */
export function normaliseDigits(value: string): string {
  return value.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (c) => {
    const code = c.charCodeAt(0)
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660)
  })
}

/** Rule 6: NFC, control characters removed (line breaks kept as "\n" only when asked), trimmed. */
export function cleanText(value: string, keepLineBreaks = false): string {
  let text = value.normalize('NFC').replace(/\r\n?/g, '\n')
  // Removing control characters is the point of these two patterns (rule 6).
  text = keepLineBreaks
    ? // eslint-disable-next-line no-control-regex
      text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/g, '')
    : // eslint-disable-next-line no-control-regex
      text.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, '')
  return text.trim()
}

/** Code points, not UTF-16 units (rule 6). */
export function lengthOf(value: string): number {
  return (value.match(/[\s\S]/gu) ?? []).length
}

export type PhoneKind = 'mobile' | 'landline' | 'foreign'
export interface ParsedPhone {
  e164: Phone
  iranian: boolean
  kind: PhoneKind
}

function stripSeparators(value: string): string {
  return normaliseDigits(value).replace(/[\s\-()[\]\u200C\u200E\u200F]/g, '')
}

/** R24. Any digit form, spaces, dashes and brackets allowed. Null when it is not a number the
 *  contract accepts in any form; the caller decides which kinds a field takes. */
export function parsePhone(value: string): ParsedPhone | null {
  // R24 (cr-2): a leading 00 is the international prefix, for every country.
  const v = stripSeparators(value).replace(/^00/, '+')
  let m = /^(?:0|\+98)(9\d{9})$/.exec(v)
  if (m) return { e164: `+98${m[1] ?? ''}`, iranian: true, kind: 'mobile' }
  m = /^(?:0|\+98)([1-8]\d{9})$/.exec(v)
  if (m) return { e164: `+98${m[1] ?? ''}`, iranian: true, kind: 'landline' }
  if (/^\+[1-9]\d{7,14}$/.test(v) && !v.startsWith('+98')) {
    return { e164: v, iranian: false, kind: 'foreign' }
  }
  return null
}

/** D7: 8 digits, the first never 0, after rule 7. */
export function parseReference(value: string): Reference | null {
  const v = stripSeparators(value)
  return /^[1-9]\d{7}$/.test(v) ? v : null
}
