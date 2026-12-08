// Shared test data (standards section 8). Patient numbers come only from the unassigned-looking
// sets 0912 000 00xx and +968 9000 00xx; the office's own numbers are configuration, not data.
import type { FieldError } from '../types.js'

/** Saturday 12 December 2026, 12:00 in Tehran: an office day, before opening. */
export const FIXED_NOW = '2026-12-12T08:30:00Z'

export const PHONES = {
  /** The same Iranian mobile written four ways (R24). */
  mobile: '+989120000011',
  mobileForms: ['۰۹۱۲۰۰۰۰۰۱۱', '٠٩١٢٠٠٠٠٠١١', '0912 000 0011', '+989120000011'],
  mobile2: '+989120000012',
  mobile3: '+989120000013',
  /** A number that is not Iranian (Oman). */
  foreign: '+96890000011',
  foreign2: '+96890000012',
  /** A Tehran landline that is not the office's. */
  landline: '+982100000011',
  landlineLocal: '021 0000 0011',
} as const

export const NAMES = {
  fa: 'مریم نمونه',
  fa2: 'حسین نمونه',
  en: 'Sample Parent',
  en2: 'Sample Adult',
} as const

/** A slot inside the sample grid, two days after FIXED_NOW (Monday 16:15 Tehran). */
export const SLOT = '2026-12-14T16:15'
export const TOKEN = 'fixture-token-0000000001'
export const TOKEN_2 = 'fixture-token-0000000002'

export const BODIES = {
  booking: {
    form_token: TOKEN,
    slot: SLOT,
    name: NAMES.fa,
    tel: '0912 000 0011',
    child: 'yes',
    age: '۸',
    reason: 'strabismus',
    note: '',
    source: 'search',
    consent: 'on',
    company_site: '',
  },
  request: {
    form_token: TOKEN_2,
    name: NAMES.fa2,
    tel: '021 0000 0011',
    reason: 'eyelids',
    days: ['sat', 'wed'],
    note: '',
    consent: 'on',
    company_site: '',
  },
  abroad: {
    form_token: TOKEN,
    name: NAMES.en,
    country: 'OM',
    reason: 'tear-ducts',
    tel: '+968 9000 0011',
    note: '',
    consent: 'on',
    company_site: '',
  },
  check: { ref: '۱۲۳۴ ۵۶۷۸', tel: '09120000011' },
} as const

/** Invalid bodies and the field errors openapi.yaml gives for each, in field order. */
export const INVALID: readonly {
  form: 'booking' | 'request' | 'abroad' | 'check'
  body: Record<string, string>
  errors: FieldError[]
}[] = [
  {
    form: 'booking',
    body: {},
    errors: [
      { field: 'slot', code: 'required' },
      { field: 'name', code: 'required' },
      { field: 'tel', code: 'required' },
      { field: 'child', code: 'required' },
      { field: 'reason', code: 'required' },
      { field: 'consent', code: 'required' },
    ],
  },
  {
    form: 'booking',
    body: {
      slot: '2026-02-30T16:00',
      name: 'م',
      tel: '021 0000 0011',
      child: 'yes',
      age: '18',
      reason: 'cataract',
      note: 'x'.repeat(301),
      consent: 'on',
    },
    errors: [
      { field: 'slot', code: 'invalid' },
      { field: 'name', code: 'too_short' },
      { field: 'tel', code: 'invalid' },
      { field: 'age', code: 'invalid' },
      { field: 'reason', code: 'invalid' },
      { field: 'note', code: 'too_long' },
    ],
  },
  {
    form: 'booking',
    body: {
      slot: SLOT,
      name: NAMES.fa,
      tel: '09120000011',
      child: 'yes',
      age: '',
      reason: 'other',
      consent: 'on',
    },
    errors: [{ field: 'age', code: 'required' }],
  },
  {
    form: 'request',
    body: { name: 'x'.repeat(81), tel: '+98 912', reason: 'orbit', consent: 'on' },
    errors: [
      { field: 'name', code: 'too_long' },
      { field: 'tel', code: 'invalid' },
    ],
  },
  {
    form: 'abroad',
    body: {
      name: NAMES.en,
      country: 'other',
      reason: 'orbit',
      tel: '021 0000 0011',
      consent: 'on',
    },
    errors: [
      { field: 'country_other', code: 'required' },
      { field: 'tel', code: 'invalid' },
    ],
  },
  {
    form: 'abroad',
    body: {
      name: NAMES.en,
      country: 'XX',
      reason: 'orbit',
      via: 'email',
      tel: '+96890000011',
      consent: 'on',
    },
    errors: [
      { field: 'country', code: 'invalid' },
      { field: 'via', code: 'invalid' },
    ],
  },
  {
    form: 'check',
    body: { ref: '01234567', tel: '' },
    errors: [
      { field: 'ref', code: 'invalid' },
      { field: 'tel', code: 'required' },
    ],
  },
]
