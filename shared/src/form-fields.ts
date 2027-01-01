// Field rules shared by the public and staff forms (openapi.yaml components.schemas, rules 5 to 7).
import type { SiteConfig } from './config.js'
import type { NameVM } from './cr11-types.js'
import { DEFAULT_PHONE_RULES, phoneReader, type PhoneRules } from './phones.js'
import {
  cleanText,
  lengthOf,
  normaliseDigits,
  normaliseEmail,
  parsePhone,
  personName,
  type ParsedPhone,
  type PhoneKind,
} from './text.js'
import { fromSlotValue } from './time.js'
import type { FieldError, FieldErrorCode, FieldName, FormValues } from './types.js'

export const LIMITS = {
  bodyBytes: 16_384,
  /** (cr-8, P3) Portal POST bodies. */
  portalBodyBytes: 65_536,
  nameMin: 2,
  nameMax: 80,
  noteMax: 300,
  countryOtherMin: 2,
  countryOtherMax: 60,
  emailMax: 254,
  closureNoteMax: 120,
  findMax: 40,
  userMax: 64,
  passMax: 256,
  ageMax: 17,
} as const

/** A parsed urlencoded body. A field sent twice is an array; `one` takes its last value. */
export type FormBody = Readonly<Record<string, string | readonly string[] | undefined>>

export type FormResult<T> =
  | { ok: true; data: T; values: FormValues }
  | { ok: false; errors: FieldError[]; values: FormValues }

export function one(body: FormBody, key: string): string {
  const v = body[key]
  if (v === undefined) return ''
  return typeof v === 'string' ? v : (v[v.length - 1] ?? '')
}

export function many(body: FormBody, key: string): string[] {
  const v = body[key]
  if (v === undefined) return []
  return typeof v === 'string' ? [v] : [...v]
}

/** Rule 12: 16 to 64 characters of A-Z a-z 0-9 _ -; anything else is treated as none. */
export function formToken(body: FormBody): string | null {
  const v = one(body, 'form_token')
  return /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null
}

/** Rule 13: the trap field `company_site` is not empty. */
export function trapFilled(body: FormBody): boolean {
  return one(body, 'company_site') !== ''
}

/** The three phone fields of the forms (Q2): each stands with `_country`, `_cc` and `_was`. */
export type PhoneFieldName = 'tel' | 'landline' | 'em_tel'

export interface NameFields {
  first: FieldName
  last: FieldName
  /** Only letters of this script: the English spelling, and a staff account's Persian name. */
  only?: 'persian' | 'latin'
  /** `both`: each required. `pair`: both or neither. */
  need: 'both' | 'pair'
}

/** Collects errors and the values to fill the form again, in field order. */
export class Fields {
  readonly errors: FieldError[] = []
  readonly values: FormValues = {}

  constructor(
    private readonly body: FormBody,
    private readonly phones: PhoneRules = DEFAULT_PHONE_RULES,
  ) {}

  fail(field: FieldName, code: FieldErrorCode): null {
    this.errors.push({ field, code })
    return null
  }

  /** A trimmed, cleaned text field, kept for refilling. */
  text(field: FieldName, keepLineBreaks = false): string {
    const v = cleanText(one(this.body, field), keepLineBreaks)
    this.values[field] = v
    return v
  }

  /** A text field whose Persian or Arabic-Indic digits become Latin, kept for refilling (rule 7). */
  digits(field: FieldName): string {
    const v = normaliseDigits(this.text(field))
    this.values[field] = v
    return v
  }

  sized(
    field: FieldName,
    min: number,
    max: number,
    required: boolean,
    keepLineBreaks = false,
  ): string | null {
    const v = this.text(field, keepLineBreaks)
    if (v === '') return required ? this.fail(field, 'required') : v
    const n = lengthOf(v)
    if (n < min) return this.fail(field, 'too_short')
    if (n > max) return this.fail(field, 'too_long')
    return v
  }

  /** True when the body carries the field, filled or not. */
  sent(field: FieldName): boolean {
    return this.body[field] !== undefined
  }

  /** (cr-11, Q1) A first and a last name; null with its errors when refused, and `null` without
   *  one for an empty optional pair. What was typed goes back as typed. */
  pair({ first, last, only, need }: NameFields): { first: string; last: string } | null {
    const typed = [this.text(first), this.text(last)] as const
    const parts = [personName(typed[0]), personName(typed[1])] as const
    const empty = parts.map((p) => !p.ok && p.code === 'required')
    if (need === 'pair' && empty[0] && empty[1]) return null
    const codes = parts.map((p) =>
      !p.ok ? p.code : only !== undefined && p.script !== only ? ('chars' as const) : null,
    )
    if (codes[0]) this.fail(first, codes[0])
    if (codes[1]) this.fail(last, codes[1])
    else if (!codes.includes('chars')) {
      // `chars` wins over `script`, which is always on the last name.
      const scripts = new Set(parts.flatMap((p) => (p.ok ? [p.script] : [])))
      if (scripts.has('mixed') || scripts.size > 1) return this.fail(last, 'script')
    }
    const [f, l] = parts
    return f.ok && l.ok && !codes[0] && !codes[1] ? { first: f.value, last: l.value } : null
  }

  /** (cr-11, Q1) The person of a form: `first` and `last`, and the optional English spelling. A
   *  body with neither is a page from before cr-11, opened before the release: its one `name`. */
  person(): { name: string; person: NameVM | null } | null {
    if (!this.sent('first') && !this.sent('last')) {
      const name = this.sized('name', LIMITS.nameMin, LIMITS.nameMax, true)
      return name === null ? null : { name, person: null }
    }
    const person = this.nameParts()
    return person === null ? null : { name: `${person.first} ${person.last}`, person }
  }

  /** `first`, `last`, `first_en` and `last_en`. */
  nameParts(): NameVM | null {
    const own = this.pair({ first: 'first', last: 'last', need: 'both' })
    const en = this.pair({ first: 'first_en', last: 'last_en', only: 'latin', need: 'pair' })
    return own === null ? null : { ...own, firstEn: en?.first ?? '', lastEn: en?.last ?? '' }
  }

  /** (cr-11, Q4) An email that nobody has to give; undefined when empty. */
  email(required = false): string | null | undefined {
    const v = this.text('email')
    if (v === '') return required ? this.fail('email', 'required') : undefined
    if (lengthOf(v) > LIMITS.emailMax) return this.fail('email', 'too_long')
    return normaliseEmail(v) ?? this.fail('email', 'invalid')
  }

  note(): string | null {
    return this.sized('note', 0, LIMITS.noteMax, false, true)
  }

  choice<T extends string>(field: FieldName, allowed: readonly T[]): T | null {
    const v = this.text(field)
    if (v === '') return this.fail(field, 'required')
    return (allowed as readonly string[]).includes(v) ? (v as T) : this.fail(field, 'invalid')
  }

  phone(kinds: readonly PhoneKind[], required = true): ParsedPhone | null | undefined {
    return this.phoneOf('tel', kinds, required)
  }

  /** (cr-11, Q2) A phone in three parts; undefined when it is empty and not required. The four
   *  fields go back as sent. */
  phoneOf(
    field: PhoneFieldName,
    kinds: readonly PhoneKind[],
    required = false,
  ): ParsedPhone | null | undefined {
    const part = (name: 'country' | 'cc' | 'was'): string | undefined => {
      const key: FieldName = `${field}_${name}`
      return this.sent(key) ? this.text(key) : undefined
    }
    const [country, cc, was] = [part('country'), part('cc'), part('was')]
    const number = this.text(field)
    // (BA-137, R24) The tick beside the form's own number comes back with a refused form.
    if (field === 'tel' && one(this.body, 'remember_country') === 'on') {
      this.values.remember_country = 'on'
    }
    if (number === '') return required ? this.fail(field, 'required') : undefined
    const r = phoneReader(this.phones)({
      number,
      ...(country === undefined ? {} : { country }),
      ...(cc === undefined ? {} : { cc }),
      ...(was === undefined ? {} : { was }),
    })
    if (!r.ok) {
      // A page from before cr-11 sends the number alone and knows the one code `invalid`.
      const old = country === undefined && cc === undefined && was === undefined
      if (r.on === 'number') return this.fail(field, old ? 'invalid' : r.code)
      return this.fail(`${field}_${r.on}`, r.code)
    }
    const p = parsePhone(r.e164)
    return p && kinds.includes(p.kind) ? p : this.fail(field, 'invalid')
  }

  slot(): string | null {
    const v = this.text('slot')
    if (v === '') return this.fail('slot', 'required')
    return fromSlotValue(v) === null ? this.fail('slot', 'invalid') : v
  }

  reason(config: SiteConfig): string | null {
    return this.choice('reason', [...config.areas.list.map((a) => a.id), 'other'])
  }

  /** `child` and, when it is "yes", `age` in whole years 0 to 17. */
  child(): { child: boolean; age: number | null } | null {
    const child = this.choice('child', ['yes', 'no'] as const)
    if (child === null) return null
    if (child === 'no') return { child: false, age: null }
    const raw = normaliseDigits(this.text('age'))
    this.values.age = raw
    if (raw === '') return this.fail('age', 'required')
    const age = /^\d{1,2}$/.test(raw) ? Number(raw) : NaN
    return age <= LIMITS.ageMax ? { child: true, age } : this.fail('age', 'invalid')
  }

  consent(): boolean {
    const on = one(this.body, 'consent') === 'on'
    if (on) this.values.consent = 'on'
    else this.fail('consent', 'required')
    return on
  }

  result<T>(data: () => T): FormResult<T> {
    if (this.errors.length > 0) return { ok: false, errors: this.errors, values: this.values }
    return { ok: true, data: data(), values: this.values }
  }
}
