// The schema of config/site.yaml (contracts/content-and-config.md section 2; R5).
// Each fact is an entry { value, class, confirmed, sample, source }. Parsing resolves every
// entry to its plain value, so `SiteConfig` holds values only and an unset class 3 value is null.
// File paths inside the configuration (licence images, slot photographs) are relative to the
// product root, the working directory of the build.
import { z } from 'zod'
import { callingCodeOf } from './calling-codes.js'
import { COUNTRY_CODES } from './countries.js'

const line = z.string().min(1)
/** Visitor text: every language (cr-2). A missing Arabic or Tajik value fails the check. */
const text = z.strictObject({ fa: line, en: line, ar: line, tg: line })
/** Text shown only on Persian and English pages (`booking.request_promise`, the call request).
 *  (cr-2-T2) The "own site" sentence key is removed; a file that still has it fails the check. */
const coreText = z.strictObject({ fa: line, en: line })
/** (cr-11-71) One paragraph of the about page; null leaves it out. No word in braces but
 *  `{years}`, which the first paragraph must hold in every language. */
const paragraph = (holdsYears: boolean) =>
  text.nullable().refine(
    (t) =>
      t === null ||
      Object.values(t).every((v) => {
        const words = v.match(/\{[^}]*\}/g) ?? []
        return holdsYears
          ? words.length > 0 && words.every((w) => w === '{years}')
          : words.length === 0
      }),
    {
      error: holdsYears
        ? 'must hold {years} in every language, and no other word in braces'
        : 'must hold no word in braces',
    },
  )
const weekday = z.enum(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'])
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm')
const e164 = z.string().regex(/^\+[1-9]\d{7,14}$/, 'expected an E.164 number')
const httpsUrl = z.url({ protocol: /^https$/ })
const countryCode = z.string().regex(/^[A-Z]{2}$/, 'expected an ISO 3166-1 alpha-2 code')
const areaId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'expected a lowercase slug')

/** Paths the build owns; an area may not take one (openapi.yaml, built paths). */
export const RESERVED_PATHS = [
  'en',
  'ar',
  'tg',
  'about',
  'office',
  'abroad',
  'privacy',
  'articles',
  'questions',
  'booking',
  'request',
  'check',
  'staff',
  'assets',
  'healthz',
  // (cr-8) portal paths (openapi.yaml P1)
  'portal',
  'sign-in',
  'sign-up',
  'sign-out',
  'password',
  'session',
  // (cr-11) /request/ as a link target, /other-cities/, /fa/ and /preferences/
  'other-cities',
  'fa',
  'preferences',
] as const

export const PAGE_TYPES = [
  'home',
  'about',
  'office',
  'area',
  'topic',
  'article',
  'articles',
  'questions',
  'abroad',
  'privacy',
  'booking',
  'request',
  'check',
] as const

const meta = {
  confirmed: z.boolean().default(false),
  sample: z.boolean().default(false),
  source: z.string().min(1),
}

/** The entry wrapper; its value is then checked by the value's own schema. */
function wrapper(cls: 1 | 2 | 3) {
  return z
    .strictObject({ value: z.unknown(), class: z.literal(cls), ...meta })
    .transform((e) => e.value)
}
/** A class 1 or class 2 entry: never unset. */
function entry<T extends z.ZodType>(cls: 1 | 2, value: T) {
  return wrapper(cls).pipe(value)
}
/** A class 3 entry: null until supplied, and then it renders nothing (M5). */
function optional<T extends z.ZodType>(value: T) {
  return wrapper(3).pipe(value.nullable())
}

/** A placeholder the release check refuses and the structured data never carries (D15). */
export const PLACEHOLDER = 'REPLACE-ME'

/** (cr-9-2) A profile link: null, so rendered nowhere (footer, sameAs, any page), while its entry
 *  is marked sample or its address holds the placeholder. The release check still reads the raw
 *  entry and refuses it. */
function profileLink() {
  return z
    .strictObject({ value: z.unknown(), class: z.literal(3), ...meta })
    .transform((e) =>
      e.sample || (typeof e.value === 'string' && e.value.includes(PLACEHOLDER)) ? null : e.value,
    )
    .pipe(httpsUrl.nullable())
}

/** (cr-8) A configured list item: a stable key and its Persian and English names. */
const keyed = z.strictObject({ key: areaId, fa: line, en: line })
const keyedList = z
  .array(keyed)
  .refine((items) => new Set(items.map((i) => i.key)).size === items.length, {
    error: 'keys must be unique',
  })
  .refine((items) => !items.some((i) => i.key === 'other' || i.key === 'none'), {
    error: '`other` and `none` are added by the form, never configured',
  })
const PATHWAY_STAGES = [
  'none',
  'consultation',
  'recommended',
  'surgery_booked',
  'operated',
  'follow_up_done',
] as const

const photoSlot = z.union([
  z.literal('placeholder'),
  z.literal('hidden'),
  z.strictObject({ photo: z.string().min(1) }),
])

const fields = z.strictObject({
  site: z.strictObject({
    url: entry(1, httpsUrl),
    search_verification: optional(z.string().min(1)),
  }),
  doctor: z.strictObject({
    name: entry(1, text),
    role: entry(2, text),
    other_spellings: entry(2, z.array(z.string().min(1))),
    posts: entry(2, z.array(text)),
    training: entry(2, z.array(text)),
    fellowship_line: optional(text),
    council_number: optional(z.string().regex(/^\d{3,8}$/)),
    publications: optional(z.array(text).min(1)),
    experience_line: optional(text),
    personal_note: entry(2, text),
    // (cr-11-71) The about page's account, one entry a paragraph so that the release check names
    // each fact; `medicine_since` serves only `{years}` and is shown nowhere (BA-153).
    account: z.strictObject({
      lead: entry(2, paragraph(true)),
      isfahan: entry(2, paragraph(false)),
      tehran: entry(2, paragraph(false)),
      travel: entry(2, paragraph(false)),
      view: entry(2, paragraph(false)),
    }),
    medicine_since: entry(1, z.int().min(1950).max(2020)),
    hospital_now: entry(2, text.nullable()),
    approach_line: entry(2, text),
  }),
  office: z.strictObject({
    address: entry(1, text),
    office_line: entry(1, text),
    phone: entry(1, e164),
    coordinates: entry(
      1,
      z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
    ),
    map_links: entry(2, z.strictObject({ google: httpsUrl, neshan: httpsUrl, balad: httpsUrl })),
    map_links_on: entry(2, z.boolean()),
    location_line: entry(2, text),
    // (cr-9-1) `postal_code` and `region` are optional: the markup's postalCode and
    // addressRegion, and the postal code line where the address is written out.
    postal: entry(
      1,
      z.strictObject({
        street: text,
        locality: text,
        country: z.string().regex(/^[A-Z]{2}$/),
        postal_code: z
          .string()
          .regex(/^\d{4,10}$/, 'expected the postal code in Latin digits')
          .optional(),
        region: text.optional(),
      }),
    ),
    services: entry(
      2,
      z
        .array(z.strictObject({ id: areaId, name: text }))
        .min(1)
        .max(6),
    ),
    directions: optional(z.array(text).min(1)),
    // (cr-4, R14b) The optometrist's line on the office page; `line_named` replaces it once the
    // doctor gives the name (a whole configured line, no templating in code).
    optometrist: z.strictObject({
      line: entry(2, text),
      line_named: optional(text),
    }),
    languages_line: entry(1, z.strictObject({ ar: line, tg: line })),
    visit_fee: optional(text),
    insurers: optional(z.array(text).min(1)),
    maintainer: optional(text),
  }),
  hours: z
    .strictObject({
      days: entry(1, z.array(weekday).min(1)),
      opens: entry(1, hhmm),
      closes: entry(1, hhmm),
    })
    .refine((h) => h.opens < h.closes, {
      error: 'opens must be before closes',
      path: ['closes'],
    }),
  booking: z.strictObject({
    slot_minutes: entry(1, z.int().min(5).max(120)),
    days_ahead: entry(1, z.int().min(1).max(365)),
    hours_before: entry(1, z.int().min(0).max(72)),
    per_number: entry(1, z.int().min(1)),
    daily_booking_ceiling: entry(1, z.int().min(1)),
    daily_request_ceiling: entry(1, z.int().min(1)),
    per_client_hour: entry(1, z.int().min(1)),
    minimum_age: optional(z.int().min(1).max(17)),
    age_line: optional(z.strictObject({ rule: text, younger: text })),
    retention_months: entry(1, z.int().min(1).max(120)),
    // (cr-11, Q21, Q24) How far staff may book, open and close days.
    staff_months_ahead: entry(1, z.int().min(1).max(12)),
    request_promise: entry(1, coreText),
    abroad_answer: entry(1, text),
    abroad_ticket_line: entry(1, text),
    abroad_pointer: entry(1, text),
    paused_line: entry(1, text),
  }),
  abroad: z.strictObject({
    form_on: entry(1, z.boolean()),
    ways: entry(1, z.array(z.enum(['call', 'whatsapp', 'email'])).min(1)),
    removed_countries: entry(2, z.array(z.string().regex(/^[A-Z]{2}$/))),
    countries_first: entry(
      2,
      z.strictObject({ ar: z.array(countryCode).min(1), tg: z.array(countryCode).min(1) }),
    ),
    reply_language: optional(text),
    contact_line: optional(text),
    airport_line: optional(text),
  }),
  // (cr-4, R1a, MK-23) true: Persian when `fa` is anywhere in the browser's list; false: the
  // first of the four languages in the list's order. Inlined into the root script by the build.
  first_language: z.strictObject({
    // Stays until cr-11-T118 removes its readers.
    persian_if_listed: entry(2, z.boolean()),
    // (cr-11, Q18) The language of `/` by country, then by the browser or English.
    countries: entry(
      1,
      z.strictObject({
        fa: z.array(countryCode),
        tg: z.array(countryCode),
        ar: z.array(countryCode),
      }),
    ),
    elsewhere: entry(1, z.enum(['browser', 'english'])),
  }),
  // (cr-11, Q2) The phone field in three parts.
  phone: z.strictObject({
    countries: entry(2, z.array(countryCode).min(1)),
    keeps_leading_zero: entry(1, z.array(countryCode)),
  }),
  // (cr-11, R22a)
  calendar: z.strictObject({ google_link: entry(2, z.boolean()) }),
  // (cr-4, R6b, BA-25) false leaves every topic out of the menu.
  menu: z.strictObject({
    show_topics: entry(2, z.boolean()),
  }),
  // (cr-4, R15b) His practice in Dushanbe; rendered through the `{{dushanbe_*}}` tokens.
  dushanbe: z.strictObject({
    place: wrapper(2).pipe(text.nullable()),
    address: entry(2, text),
    phone: entry(2, e164),
    map: entry(2, httpsUrl),
    days: optional(text),
  }),
  areas: z.strictObject({
    list: entry(
      2,
      z
        .array(
          z.strictObject({
            id: areaId.refine((id) => !(RESERVED_PATHS as readonly string[]).includes(id), {
              error: 'an area may not be named like a fixed path',
            }),
            drawing: z.enum(['squint', 'eyelid', 'tear', 'orbit', 'cataract', 'laser']).nullable(),
          }),
        )
        .min(1)
        .max(6),
    ),
  }),
  identity: z.strictObject({
    // (cr-11-56) The one switch of the header's mark and the browser-tab icons.
    mark: entry(2, z.boolean()),
    sprig: entry(2, z.boolean()),
    strings: entry(2, z.boolean()),
  }),
  links: z.strictObject({
    whatsapp: optional(httpsUrl),
    instagram: profileLink(),
    linkedin: profileLink(),
    hospital: profileLink(),
  }),
  licence: z.strictObject({
    box: optional(
      z.strictObject({
        text,
        qr: z.string().min(1),
        side: z.string().min(1),
        position: z.enum(['above_footer', 'after_first_screen']),
        page_types: z.array(z.enum(PAGE_TYPES)).min(1),
      }),
    ),
  }),
  photos: z.strictObject({
    // (cr-11-41) Slots 3 and 4, the building's photographs, are retired: a file that names them fails.
    slots: entry(2, z.strictObject({ slot_5: photoSlot })),
    // (cr-4, R15c, BA-34) The photograph with a patient: rendered only while the patient's
    // consent is confirmed (scope constraint 2); the release check refuses until it is.
    dushanbe: z.strictObject({
      file: entry(2, z.string().min(1)),
      consent_confirmed: entry(2, z.boolean()),
    }),
  }),
  // (cr-8) The clinic portal (contracts/content-and-config.md, "Change request cr-8").
  portal: z.strictObject({
    // (cr-11, R103)
    medical_records_may_be_deleted: entry(2, z.boolean()),
    test_notice: entry(1, z.boolean()),
    test_line: entry(1, coreText),
    urgent_line: entry(
      1,
      coreText.refine((t) => t.fa.includes('{phone}') && t.en.includes('{phone}'), {
        error: 'the urgent-problem line must hold {phone} in both languages',
      }),
    ),
    routing: z.strictObject({ routine: entry(1, z.enum(['doctor', 'optometrist'])) }),
    insurers: z.strictObject({ basic: entry(2, keyedList), supplementary: entry(2, keyedList) }),
    provinces: entry(1, keyedList.pipe(z.array(keyed).length(31))),
    hospitals: entry(2, keyedList),
    follow_up_days: entry(2, z.array(z.int().min(1).max(365)).min(1)),
    stage_lines: entry(2, z.partialRecord(z.enum(PATHWAY_STAGES), coreText)),
    note_headings: entry(
      1,
      keyedList.refine((items) => items.some((i) => i.key === 'allergies'), {
        error: 'note headings must include `allergies` (R73, the allergy mark)',
      }),
    ),
    satisfaction_days: entry(1, z.int().min(1).max(60)),
    satisfaction: entry(2, z.boolean()),
    signup_daily_ceiling: entry(1, z.int().min(1)),
  }),
})

/** The profile links that may go into structured data `sameAs`: set, confirmed, not sample and
 *  not a placeholder (contracts/content-and-config.md, Change request cr-1; architecture D15). */
function sameAsOf(raw: unknown): string[] {
  const links = (raw as { links?: Record<string, unknown> } | null)?.links ?? {}
  return ['instagram', 'linkedin'].flatMap((k) => {
    const e = links[k] as { value?: unknown; confirmed?: unknown; sample?: unknown } | undefined
    const v = e?.value
    return typeof v === 'string' &&
      e?.confirmed === true &&
      e.sample !== true &&
      !v.includes(PLACEHOLDER)
      ? [v]
      : []
  })
}

const schema = fields
  .refine(
    (c) => {
      const areas = new Set(c.areas.list.map((a) => a.id))
      const ids = c.office.services.map((s) => s.id)
      return new Set(ids).size === ids.length && !ids.some((id) => areas.has(id))
    },
    { error: 'service ids must be unique and never an area id', path: ['office', 'services'] },
  )
  .refine(
    (c) => {
      const removed = new Set(c.abroad.removed_countries)
      const first = [...c.abroad.countries_first.ar, ...c.abroad.countries_first.tg]
      return first.every((code) => COUNTRY_CODES.includes(code) && !removed.has(code))
    },
    {
      error: 'every first country must be one the abroad form offers (R45)',
      path: ['abroad', 'countries_first'],
    },
  )
  .refine((c) => (c.links.whatsapp !== null) === c.abroad.ways.includes('whatsapp'), {
    error:
      'links.whatsapp and abroad.ways disagree: set links.whatsapp exactly when abroad.ways holds whatsapp (cr-4, BA-31)',
    path: ['links', 'whatsapp'],
  })

  .refine(
    (c) => {
      const removed = new Set(c.abroad.removed_countries)
      const list = c.phone.countries
      return new Set(list).size === list.length && !list.some((code) => removed.has(code))
    },
    {
      error:
        'phone.countries repeats a country or holds one of abroad.removed_countries (cr-11, R20b)',
      path: ['phone', 'countries'],
    },
  )
  .refine((c) => c.phone.countries.every((code) => callingCodeOf(code) !== null), {
    error: 'every country must be in the calling-code table (cr-11, R20b)',
    path: ['phone', 'countries'],
  })
  .refine((c) => c.phone.keeps_leading_zero.every((code) => callingCodeOf(code) !== null), {
    error: 'every country must be in the calling-code table (cr-11, R20b)',
    path: ['phone', 'keeps_leading_zero'],
  })
  .superRefine((c, ctx) => {
    // (cr-11, R1a) One country, one language: name both lists of a country that is in two.
    const seen = new Map<string, string>()
    for (const [lang, codes] of Object.entries(c.first_language.countries)) {
      for (const code of codes) {
        const path = ['first_language', 'countries', lang]
        const other = seen.get(code)
        if (!COUNTRY_CODES.includes(code)) {
          ctx.addIssue({ code: 'custom', path, message: `${code} is not an ISO 3166-1 code` })
        } else if (other !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path,
            message: `${code} is in first_language.countries.${other} and first_language.countries.${lang}`,
          })
        }
        seen.set(code, lang)
      }
    }
  })

export type SiteConfig = z.output<typeof schema> & { sameAs: string[] }
export type LocalText = z.output<typeof text>
export type CoreText = z.output<typeof coreText>
/** (cr-8) An insurer, province, hospital or note heading of `portal.*`. */
export type KeyedItem = z.output<typeof keyed>

/** Validates a parsed configuration tree (entries, not values). Throws one error naming every
 *  failing key, e.g. "config/site.yaml: doctor.name.value: Invalid input". */
export function parseConfig(raw: unknown, label: string): SiteConfig {
  const result = schema.safeParse(raw)
  if (result.success) return { ...result.data, sameAs: sameAsOf(raw) }
  const lines = result.error.issues.map((i) => `${label}: ${i.path.join('.')}: ${i.message}`)
  throw new Error(lines.join('\n'))
}

/** The validated copy the build wrote to `OUT_DIR/site.config.json` (the server, the renderer).
 *  Read and written by `config-files.ts`; a Worker imports the JSON and calls `parseConfig`. */
export const BUILT_CONFIG_FILE = 'site.config.json'
