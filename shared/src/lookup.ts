// (cr-11, openapi.yaml Q15 and Q16, R106) What is typed in the look-up that suggests, the part of
// a shown name it matched, and the form that takes a chosen person. The limits are `SUGGEST` and
// `SEARCH_LIMIT` of cr11-types.ts.
import { SUGGEST, type MatchRange } from './cr11-types.js'
import { one, type FormBody } from './form-fields.js'
import { nameKey } from './portal-forms.js'
import { cleanText, lengthOf, normaliseDigits, normaliseEmail } from './text.js'
import type { Phone } from './types.js'

export const LOOKUP_MAX = 80
/** Audit actions of a limit that was reached (Q15, Q17): who and when, never what was typed. */
export const LIMIT_AUDIT = { suggest: 'suggest_limit', search: 'search_limit' } as const

/** What the typed text may match; every part that is not null is one way to match (or). */
export type LookupQuery =
  | {
      kind: 'digits'
      /** A patient or sign-in number that begins with this. */
      numberStart: string | null
      /** A mobile or landline that ends with this. */
      phoneEnd: string | null
      /** A phone, as E.164, that begins with one of these. */
      phoneStarts: Phone[]
      /** A whole national code. */
      nid: string | null
    }
  | { kind: 'email'; email: string }
  | {
      kind: 'name'
      /** A part of `name_key` or `name_key_en`. */
      key: string
      /** A whole passport number. */
      passport: string | null
    }

/** The beginnings a phone may have when `digits` were typed in any R24 form. */
function phoneStartsOf(plus: boolean, digits: string): Phone[] {
  if (plus) return [`+${digits}`]
  if (digits.startsWith('00')) return [`+${digits.slice(2)}`]
  if (digits.startsWith('0')) return [`+98${digits.slice(1)}`]
  return [`+98${digits}`, `+${digits}`]
}

/** Q15 a to c. Null: too little, or nothing that can match; the server then asks D1 nothing. */
export function readLookup(raw: string): LookupQuery | null {
  const q = normaliseDigits(cleanText(raw))
  if (q === '' || lengthOf(q) > LOOKUP_MAX) return null
  const bare = q.replace(/[\s\-()[\]\u200C\u200E\u200F]/g, '')
  if (/^\+?\d+$/.test(bare)) {
    const plus = bare.startsWith('+')
    const digits = plus ? bare.slice(1) : bare
    if (digits.length < SUGGEST.minDigits) return null
    return {
      kind: 'digits',
      numberStart: !plus && /^[1-9]\d{3,6}$/.test(digits) ? digits : null,
      phoneEnd: plus ? null : digits,
      // A leading + is a phone and nothing else, so its start counts from the first four digits: with
      // no way left to match, the query would have no condition (bug cr-11-sit8-pen-03).
      phoneStarts: plus || digits.length >= 7 ? phoneStartsOf(plus, digits) : [],
      nid: !plus && digits.length === 10 ? digits : null,
    }
  }
  if (q.includes('@')) {
    const email = normaliseEmail(q)
    return email === null ? null : { kind: 'email', email }
  }
  const key = nameKey(q)
  if (lengthOf(key) < SUGGEST.minLetters) return null
  const passport = /^[A-Za-z]{1,2}\d{6,9}$/.test(q) ? q.toUpperCase() : null
  return { kind: 'name', key, passport }
}

/** The underline in a suggestion: where the letters typed stand in a shown name, read by the same
 *  loose key. A match at the start of a word is taken before one inside a word. A mark that
 *  belongs to the last letter is inside the range. */
export const matchRange: MatchRange = (name, typed) => {
  const wanted = nameKey(typed)
  if (wanted === '') return null
  let key = ''
  /** For each UTF-16 unit of `key`: its letter in `name`, from and to. */
  const from: number[] = []
  const to: number[] = []
  let at = 0
  for (const letter of name) {
    const end = at + letter.length
    const folded = nameKey(letter)
    if (folded === '') {
      // A vowel mark or the stretching line belongs to the letter before it; a space does not.
      const last = to.length - 1
      if (last >= 0 && to[last] === at && /^[\p{M}\u0640]$/u.test(letter)) {
        const start = from[last]
        for (let i = last; i >= 0 && from[i] === start; i -= 1) to[i] = end
      }
    }
    from.push(...Array<number>(folded.length).fill(at))
    to.push(...Array<number>(folded.length).fill(end))
    key += folded
    at = end
  }
  let found = -1
  for (let i = key.indexOf(wanted); i !== -1; i = key.indexOf(wanted, i + 1)) {
    if (found === -1) found = i
    const start = from[i] ?? 0
    if (start === 0 || /[\s\u200C\-']/.test(name[start - 1] ?? '')) {
      found = i
      break
    }
  }
  if (found === -1) return null
  const start = from[found]
  const end = to[found + wanted.length - 1]
  return start === undefined || end === undefined ? null : { start, end }
}

export type PickField = 'patient' | 'login' | 'keep' | 'other'
export interface PickSent {
  /** The chosen person's value; '' when nobody is chosen. */
  value: string
  /** What was typed, as typed. */
  q: string
  /** A button that saves nothing and checks no other field; null: the form is sent as usual. */
  act: 'find' | 'clear' | 'pick' | null
  /** Sent as usual with text typed and nobody chosen. */
  error: 'choose' | null
}

/** Q16: how one field that takes a chosen person was sent. */
export function pickSent(body: FormBody, field: PickField): PickSent {
  const value = normaliseDigits(cleanText(one(body, field)))
  const q = cleanText(one(body, `${field}_q`))
  const act = (['find', 'clear', 'pick'] as const).find((b) => one(body, b) === field) ?? null
  return { value, q, act, error: act === null && value === '' && q !== '' ? 'choose' : null }
}
