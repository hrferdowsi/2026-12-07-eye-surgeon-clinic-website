// Field rules shared by the public and staff forms (openapi.yaml components.schemas, rules 5 to 7).
import type { SiteConfig } from './config.js'
import {
  cleanText,
  lengthOf,
  normaliseDigits,
  parsePhone,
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

/** Collects errors and the values to fill the form again, in field order. */
export class Fields {
  readonly errors: FieldError[] = []
  readonly values: FormValues = {}

  constructor(private readonly body: FormBody) {}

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

  name(): string | null {
    return this.sized('name', LIMITS.nameMin, LIMITS.nameMax, true)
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
    const v = this.text('tel')
    if (v === '') return required ? this.fail('tel', 'required') : undefined
    const p = parsePhone(v)
    return p && kinds.includes(p.kind) ? p : this.fail('tel', 'invalid')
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
