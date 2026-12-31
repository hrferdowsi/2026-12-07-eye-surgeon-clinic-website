// (cr-8) The portal's field rules: one function per cr-8 form of openapi.yaml ("(cr-8) Portal
// forms"), each returning `FormResult<T>` (standards S9). Rules P3 and P4 apply: unknown fields
// are ignored, a field sent twice uses its last value (except `who` and `slot`), and a refused
// form never carries back `pass`, `current`, `new` or `again`. What needs the data (a login
// that exists, a record the session may reach, a free time) is the server's, not here.
import type { SiteConfig } from './config.js'
import { countryCodes } from './countries.js'
import type { NameVM } from './cr11-types.js'
import {
  Fields,
  LIMITS,
  formToken,
  many,
  one,
  type FormBody,
  type FormResult,
} from './form-fields.js'
import { readDate } from './jalali.js'
import type {
  DoctorTitle,
  PathwayStage,
  PatientNumber,
  PayMethod,
  PaymentState,
  Relationship,
  Role,
  StaffRole,
  SurgeryHint,
} from './portal-types.js'
import { phoneRules, type PhoneRules } from './phones.js'
import {
  cleanText,
  lengthOf,
  normaliseDigits,
  normaliseEmail,
  parsePhone,
  type ParsedPhone,
} from './text.js'
import type {
  AllLang,
  CoreLang,
  FieldName,
  HeardFrom,
  Reason,
  TehranDate,
  Weekday,
} from './types.js'

export const PORTAL_LIMITS = {
  nameMax: 60,
  longNameMax: 80,
  passportMax: 20,
  cityMax: 60,
  addressMax: 300,
  emRelMax: 40,
  insuranceNoMax: 30,
  procedureMax: 120,
  entryMax: 4000,
  noteMax: 300,
  reasonMax: 1000,
  receiptMax: 30,
  filterMax: 80,
  moneyMax: 1_000_000_000,
  who: 4,
  /** R53: chosen passwords, in code points. */
  patientPasswordMin: 8,
  staffPasswordMin: 12,
} as const

export const RELATIONSHIPS: readonly Relationship[] = [
  'self',
  'mother',
  'father',
  'guardian',
  'spouse',
  'child',
  'other',
]
export const PATHWAY_STAGES: readonly PathwayStage[] = [
  'none',
  'consultation',
  'recommended',
  'surgery_booked',
  'operated',
  'follow_up_done',
]
const HEARD_FROM: readonly HeardFrom[] = [
  'acquaintance',
  'doctor',
  'search',
  'hospital',
  'booking-site',
  'instagram',
  'map',
  'other',
]
const WEEKDAYS: readonly Weekday[] = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']

// ---------- Normalisers (architecture 3.9) ----------

/** R60: 10 digits with the Iranian check digit; ten equal digits are refused. */
export function nationalCodeValid(value: string): boolean {
  const v = normaliseDigits(value).replace(/[\s-]/g, '')
  if (!/^\d{10}$/.test(v) || /^(\d)\1{9}$/.test(v)) return false
  const d = v.split('').map(Number)
  const sum = d.slice(0, 9).reduce((acc, n, i) => acc + n * (10 - i), 0)
  const r = sum % 11
  return d[9] === (r < 2 ? r : 11 - r)
}

/** R61, architecture 3.9: the loose name. NFC, Persian and Latin digits alike, Arabic yeh (U+064A) and alef
 *  maksura (U+0649) to Persian yeh, Arabic kaf (U+0643) to Persian kaf, Arabic short vowels and tatweel removed, spaces and the zero-width (non-)joiner and
 *  direction marks removed, lower case. (cr-11) Alef with hamza or madda, teh marbuta and waw with
 *  hamza are read as alef, heh and waw. Search uses the same function on what is typed. */
export function nameKey(value: string): string {
  return (
    normaliseDigits(value.normalize('NFC'))
      // BA-53: Arabic yeh, alef maksura and yeh with hamza (رضائی, رضایی) are one letter here.
      .replace(/[\u064A\u0649\u0626]/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      // (cr-11, Q1, BA-116) One person written the Persian or the Arabic way is one key.
      .replace(/[\u0623\u0625\u0622]/g, '\u0627')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\s\u200B-\u200F\u2066-\u2069]/g, '')
      .toLowerCase()
  )
}

/** D38, P17: 7 digits, first not 0, in any digit form; spaces and dashes ignored. */
export function normalisePatientNumber(value: string): PatientNumber | null {
  const v = normaliseDigits(value).replace(/[\s\-\u200C\u200E\u200F]/g, '')
  return /^[1-9]\d{6}$/.test(v) ? v : null
}

export { normaliseEmail } from './text.js'

/** Toman, whole (P17): separators (`,` `٬` spaces) ignored; null when not 0 to 1 000 000 000. */
export function parseToman(value: string): number | null {
  const v = normaliseDigits(value).replace(/[\s,\u066C\u060C]/g, '')
  if (!/^\d{1,10}$/.test(v)) return null
  const n = Number(v)
  return n <= PORTAL_LIMITS.moneyMax ? n : null
}

/** A positive integer id from a form field; null otherwise. */
export function parseId(value: string): number | null {
  const v = normaliseDigits(value).trim()
  return /^[1-9]\d{0,15}$/.test(v) ? Number(v) : null
}

// ---------- Field helpers ----------

class PortalFields extends Fields {
  constructor(
    private readonly src: FormBody,
    phones?: PhoneRules,
  ) {
    super(src, phones)
  }

  /** Optional or required text with a maximum in code points. */
  str(field: FieldName, max: number, required = false, keepLineBreaks = false): string | null {
    return this.sized(field, 0, max, required, keepLineBreaks)
  }

  optChoice<T extends string>(field: FieldName, allowed: readonly T[]): T | '' | null {
    const v = this.text(field)
    if (v === '') return ''
    return (allowed as readonly string[]).includes(v) ? (v as T) : this.fail(field, 'invalid')
  }

  /** P16: three fields named `<prefix>year`, `<prefix>month`, `<prefix>day`; errors on `errorField`. */
  date(
    prefix: '' | 'birth_',
    errorField: FieldName,
    lang: CoreLang,
    required: boolean,
  ): TehranDate | null | undefined {
    const parts = (['year', 'month', 'day'] as const).map((p) => {
      const key = `${prefix}${p}` as FieldName
      const v = normaliseDigits(cleanText(one(this.src, key)))
      this.values[key] = v
      return v
    }) as [string, string, string]
    const r = readDate({ year: parts[0], month: parts[1], day: parts[2] }, lang)
    if (r.ok) return r.date
    if (r.empty) return required ? this.fail(errorField, 'required') : undefined
    return this.fail(errorField, 'invalid')
  }

  /** R60, BA-166: a birth date after `today` (the server's Tehran day, when it gives it) is refused. */
  birth(lang: CoreLang, required: boolean, today: TehranDate | null) {
    const date = this.date('birth_', 'birth', lang, required)
    return date && today !== null && date > today ? this.fail('birth', 'invalid') : date
  }

  money(field: FieldName, required: boolean): number | null | undefined {
    const v = this.text(field)
    if (v === '') return required ? this.fail(field, 'required') : undefined
    return parseToman(v) ?? this.fail(field, 'invalid')
  }

  id(field: FieldName, required: boolean): number | null | undefined {
    const v = this.text(field)
    if (v === '') return required ? this.fail(field, 'required') : undefined
    return parseId(v) ?? this.fail(field, 'invalid')
  }

  /** P4: never refill a password field. */
  secret(field: 'pass' | 'current' | 'new' | 'again', required: boolean): string | null {
    const v = one(this.src, field).normalize('NFC')
    const normal = normaliseDigits(v)
    if (normal === '') return required ? this.fail(field, 'required') : ''
    if (lengthOf(normal) > LIMITS.passMax) return this.fail(field, 'too_long')
    return normal
  }
}

const NO_NAME = { first: '', last: '', firstEn: '', lastEn: '' }

const keys = (items: readonly { key: string }[]): string[] => items.map((i) => i.key)

// ---------- Sign-in, sign-up, passwords ----------

export interface SignInData {
  user: string
  pass: string
}

/** POST /sign-in/ (SignInForm). Null: empty, absent or over-long `user` or `pass`, which the
 *  server answers 401 `wrong` without counting a try (openapi.yaml, sign-in POST). */
export function signInForm(body: FormBody): SignInData | null {
  const user = normaliseDigits(cleanText(one(body, 'user')))
  const pass = normaliseDigits(one(body, 'pass').normalize('NFC'))
  if (user === '' || pass === '') return null
  if (lengthOf(user) > LIMITS.emailMax || lengthOf(pass) > LIMITS.passMax) return null
  return { user, pass }
}

/** What a sign-in `user` is: a patient number (an alias after a merge too), an email, or a
 *  cr-7 staff user name. */
export function signInKind(
  user: string,
):
  | { kind: 'number'; number: PatientNumber }
  | { kind: 'email'; email: string }
  | { kind: 'name'; name: string } {
  const number = normalisePatientNumber(user)
  if (number !== null) return { kind: 'number', number }
  const email = normaliseEmail(user)
  if (email !== null) return { kind: 'email', email }
  return { kind: 'name', name: user.toLowerCase() }
}

/** One-time passwords (R51, architecture 3.9): case, spaces and dashes ignored. */
export const OTP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
export function normaliseOneTimePassword(value: string): string {
  return normaliseDigits(value).replace(/[\s-]/g, '').toLowerCase()
}

export interface SignUpData {
  token: string | null
  first: string
  last: string
  firstEn: string
  lastEn: string
  phone: ParsedPhone | null
  email: string | null
}

/** POST /sign-up/ (SignUpForm, R52): at least one of `tel` and `email`. */
export function signUpForm(body: FormBody, config?: SiteConfig): FormResult<SignUpData> {
  const f = new PortalFields(body, config && phoneRules(config))
  const name = f.nameParts()
  const phone = f.phoneOf('tel', ['mobile', 'foreign'])
  const email = f.email()
  if (phone === undefined && email === undefined) {
    f.fail('tel', 'required')
    f.fail('email', 'required')
  }
  f.consent()
  return f.result(() => ({
    token: formToken(body),
    ...(name ?? NO_NAME),
    phone: phone ?? null,
    email: email ?? null,
  }))
}

export interface PasswordData {
  /** Null while the session is must_change. */
  current: string | null
  password: string
}

/** POST /password/ (PasswordForm, R53). `avoid`: the login's one-time password, sign-in number
 *  and email; a new password equal to one of them (case ignored) is `weak`. */
export function passwordForm(
  body: FormBody,
  opts: { role: Role; mustChange: boolean; avoid: readonly string[] },
): FormResult<PasswordData> {
  const f = new PortalFields(body)
  const current = opts.mustChange ? null : f.secret('current', true)
  const next = f.secret('new', true)
  const again = f.secret('again', true)
  const min =
    opts.role === 'patient' ? PORTAL_LIMITS.patientPasswordMin : PORTAL_LIMITS.staffPasswordMin
  if (next) {
    if (lengthOf(next) < min) f.fail('new', 'too_short')
    else if (opts.avoid.some((a) => a !== '' && a.toLowerCase() === next.toLowerCase()))
      f.fail('new', 'weak')
    else if (again && again !== next) f.fail('again', 'mismatch')
  }
  return f.result(() => ({ current, password: next ?? '' }))
}

// ---------- Records ----------

export interface RecordData {
  first: string
  last: string
  /** (cr-11, Q1) The English spelling, '' when not given. */
  firstEn: string
  lastEn: string
  father: string
  nid: string
  passport: string
  nationality: string
  birth: TehranDate | null
  sex: '' | 'female' | 'male'
  tel: ParsedPhone | null
  landline: ParsedPhone | null
  email: string | null
  province: string
  city: string
  address: string
  postal: string
  /** The first and last name joined; retired in cr-11-T63. */
  emName: string
  emFirst: string
  emLast: string
  emRel: string
  emTel: ParsedPhone | null
  insurer: string
  insuranceNo: string
  supp: string
  suppNo: string
  lang: '' | AllLang
  source: HeardFrom | null
  refName: string
}

function recordFields(
  f: PortalFields,
  config: SiteConfig,
  body: FormBody,
  lang: CoreLang,
  contactRule: boolean,
  today: TehranDate | null,
): () => RecordData {
  const name = f.nameParts()
  const father = f.str('father', PORTAL_LIMITS.nameMax)
  const nidRaw = f.digits('nid').replace(/[\s-]/g, '')
  f.values.nid = nidRaw
  let nid = ''
  if (nidRaw !== '') {
    if (!/^\d{10}$/.test(nidRaw)) f.fail('nid', 'invalid')
    else if (!nationalCodeValid(nidRaw)) f.fail('nid', 'checksum')
    else nid = nidRaw
  }
  const passportRaw = f.str('passport', PORTAL_LIMITS.passportMax)
  const passport =
    passportRaw && !/^[A-Za-z0-9]+$/.test(passportRaw) ? f.fail('passport', 'invalid') : passportRaw
  const nationality = f.optChoice('nationality', countryCodes(config))
  const birth = f.birth(lang, false, today)
  const sex = f.optChoice('sex', ['female', 'male'] as const)
  const tel = f.phoneOf('tel', ['mobile', 'foreign'])
  // R20b: with Iran chosen a landline only; a number of another country has no kind of its own.
  const landline = f.phoneOf('landline', ['landline', 'foreign'])
  const email = f.email()
  if (contactRule && tel === undefined && email === undefined) {
    f.fail('tel', 'required')
    f.fail('email', 'required')
  }
  const province = f.optChoice('province', keys(config.portal.provinces))
  const city = f.str('city', PORTAL_LIMITS.cityMax)
  const address = f.str('address', PORTAL_LIMITS.addressMax, false, true)
  const postalRaw = f.digits('postal').replace(/[\s-]/g, '')
  f.values.postal = postalRaw
  const postal =
    postalRaw === '' || /^\d{10}$/.test(postalRaw) ? postalRaw : f.fail('postal', 'invalid')
  // (cr-11, Q1) Two fields, both or neither; one from a page from before cr-11.
  const em =
    f.sent('em_first') || f.sent('em_last')
      ? f.pair({ first: 'em_first', last: 'em_last', need: 'pair' })
      : null
  const emName =
    em === null ? f.str('em_name', PORTAL_LIMITS.longNameMax) : `${em.first} ${em.last}`
  const emRel = f.str('em_rel', PORTAL_LIMITS.emRelMax)
  const emTel = f.phoneOf('em_tel', ['mobile', 'landline', 'foreign'])
  const insurer = f.optChoice('insurer', [...keys(config.portal.insurers.basic), 'other', 'none'])
  const insuranceNo = f.str('insurance_no', PORTAL_LIMITS.insuranceNoMax)
  const supp = f.optChoice('supp', [...keys(config.portal.insurers.supplementary), 'other', 'none'])
  const suppNo = f.str('supp_no', PORTAL_LIMITS.insuranceNoMax)
  const prefLang = f.optChoice('lang', ['fa', 'en', 'ar', 'tg'] as const)
  const sourceRaw = one(body, 'source')
  const source = HEARD_FROM.find((h) => h === sourceRaw) ?? null
  if (source) f.values.source = source
  const refName = source === 'doctor' ? f.str('ref_name', PORTAL_LIMITS.longNameMax) : ''
  return () => ({
    ...(name ?? NO_NAME),
    father: father ?? '',
    nid,
    passport: passport ?? '',
    nationality: nationality ?? '',
    birth: birth ?? null,
    sex: sex ?? '',
    tel: tel ?? null,
    landline: landline ?? null,
    email: email ?? null,
    province: province ?? '',
    city: city ?? '',
    address: address ?? '',
    postal: postal ?? '',
    emName: emName ?? '',
    emFirst: em?.first ?? '',
    emLast: em?.last ?? '',
    emRel: emRel ?? '',
    emTel: emTel ?? null,
    insurer: insurer ?? '',
    insuranceNo: insuranceNo ?? '',
    supp: supp ?? '',
    suppNo: suppNo ?? '',
    lang: prefLang ?? '',
    source,
    refName: refName ?? '',
  })
}

/** POST /staff/patients/{pid}/details/ (RecordForm, R60). An empty optional field clears it. */
export function recordForm(
  config: SiteConfig,
  body: FormBody,
  lang: CoreLang,
  today: TehranDate | null = null,
): FormResult<RecordData> {
  const f = new PortalFields(body, phoneRules(config))
  const data = recordFields(f, config, body, lang, true, today)
  return f.result(data)
}

export interface NewPatientData extends RecordData {
  token: string | null
  /** "It is someone else: create anyway" on the similar page. */
  anyway: boolean
  login:
    { kind: 'none' } | { kind: 'new' } | { kind: 'guardian'; signIn: string; rel: Relationship }
}

/** POST /staff/patients/new/ and /staff/bookings/{id}/new-patient/ (NewPatientForm, R61, R70).
 *  `asksConsent` false (cr-11, Q8): no staff form sends the tick; cr-11-T24 passes it, and the
 *  parameter goes in cr-11-T63. */
export function newPatientForm(
  config: SiteConfig,
  body: FormBody,
  lang: CoreLang,
  asksConsent = true,
  today: TehranDate | null = null,
): FormResult<NewPatientData> {
  const f = new PortalFields(body, phoneRules(config))
  const record = recordFields(f, config, body, lang, true, today)
  if (asksConsent) f.consent()
  const login = f.optChoice('login', ['new', 'guardian'] as const)
  let guardian: string | null = ''
  let rel: Relationship | null = 'guardian'
  if (login === 'guardian') {
    guardian = f.str('guardian', LIMITS.emailMax, true)
    rel = f.choice(
      'rel',
      RELATIONSHIPS.filter((r) => r !== 'self'),
    )
  }
  return f.result(() => ({
    ...record(),
    token: formToken(body),
    anyway: one(body, 'anyway') === 'yes',
    login:
      login === 'new'
        ? { kind: 'new' as const }
        : login === 'guardian'
          ? { kind: 'guardian' as const, signIn: guardian ?? '', rel: rel ?? 'guardian' }
          : { kind: 'none' as const },
  }))
}

/** The RecordForm fields a patient may ask to change (ChangeRequestForm, BA-75). */
export const CHANGEABLE_FIELDS = [
  'first',
  'last',
  'father',
  'nid',
  'passport',
  'nationality',
  'birth',
  'sex',
  'tel',
  'landline',
  'email',
  'province',
  'city',
  'address',
  'postal',
  'em_name',
  'em_rel',
  'em_tel',
  'insurer',
  'insurance_no',
  'supp',
  'supp_no',
] as const

/** (cr-11, Q1) Added to them once the record has the columns: the backend and web/ take these in
 *  with their own cr-11 tasks, and cr-11-T63 makes one list of the two. */
export const CHANGEABLE_NAME_FIELDS = ['first_en', 'last_en', 'em_first', 'em_last'] as const

export type ChangeData = Omit<RecordData, 'lang' | 'source' | 'refName'>

/** POST /portal/details/change/ (ChangeRequestForm): the record's rules but the mobile-or-email
 *  one; `lang`, `source` and
 *  `ref_name` are not the patient's to change and are ignored. The server compares the result
 *  with the record to build the rows (and answers `nothing_changed`). */
export function changeRequestForm(
  config: SiteConfig,
  body: FormBody,
  lang: CoreLang,
  today: TehranDate | null = null,
): FormResult<ChangeData> {
  const kept: Record<string, string | readonly string[] | undefined> = { ...body }
  delete kept.lang
  delete kept.source
  delete kept.ref_name
  // (1.15.0, bug cr-8-sit7-functional-3) Not the "a mobile number or an email" rule: a record
  // added with "add a person" (R65) has neither, and its guardian may still ask for a change.
  const f = new PortalFields(kept, phoneRules(config))
  const r = f.result(recordFields(f, config, kept, lang, false, today))
  if (!r.ok) return r
  const data: ChangeData & Partial<Pick<RecordData, 'lang' | 'source' | 'refName'>> = { ...r.data }
  delete data.lang
  delete data.source
  delete data.refName
  return { ok: true, data, values: r.values }
}

export interface AddPersonData {
  token: string | null
  first: string
  last: string
  firstEn: string
  lastEn: string
  rel: Relationship
  birth: TehranDate
  sex: '' | 'female' | 'male'
}

/** POST /portal/people/new/ (AddPersonForm, R66). */
export function addPersonForm(
  body: FormBody,
  lang: CoreLang,
  today: TehranDate | null = null,
): FormResult<AddPersonData> {
  const f = new PortalFields(body)
  const name = f.nameParts()
  const rel = f.choice('rel', RELATIONSHIPS)
  const birth = f.birth(lang, true, today)
  const sex = f.optChoice('sex', ['female', 'male'] as const)
  return f.result(() => ({
    token: formToken(body),
    ...(name ?? NO_NAME),
    rel: rel ?? 'other',
    birth: birth ?? '',
    sex: sex ?? '',
  }))
}

// ---------- Booking ----------

/** (cr-8) The reasons of the portal and of the cr-8 public booking: the areas, `routine`,
 *  `post-op` and `other` (openapi.yaml Reason). */
export function portalReasons(config: SiteConfig): Reason[] {
  return [...config.areas.list.map((a) => a.id), 'routine', 'post-op', 'other']
}

export interface BookingCr8Data {
  /** R71: a hint only, never looked up. */
  patientNumberHint: PatientNumber | null
  surgeryHint: SurgeryHint | null
  referralName: string
  calendar: 'main' | 'routine'
}

/** (cr-8) The public BookingForm's new fields; the cr-7 rules stay in `bookingForm`. The caller
 *  reads `reason` with `portalReasons` once the routing exists (cr-8-T17). */
export function bookingCr8Fields(body: FormBody): FormResult<BookingCr8Data> {
  const f = new PortalFields(body)
  const raw = f.digits('patient_no')
  const hint = raw === '' ? null : (normalisePatientNumber(raw) ?? f.fail('patient_no', 'invalid'))
  const opRaw = one(body, 'op')
  const op = (['yes', 'no', 'unsure'] as const).find((o) => o === opRaw) ?? null
  if (op) f.values.op = op
  const refName =
    one(body, 'source') === 'doctor' ? f.str('ref_name', PORTAL_LIMITS.longNameMax) : ''
  const calendar = one(body, 'calendar') === 'routine' ? 'routine' : 'main'
  f.values.calendar = calendar
  return f.result(() => ({
    patientNumberHint: hint,
    surgeryHint: op,
    referralName: refName ?? '',
    calendar,
  }))
}

export interface PortalBookData {
  who: number[]
  reason: Reason
  surgeryHint: SurgeryHint | null
  /** Step 2 only: one per `who`, same order. */
  slots: string[]
  token: string | null
}

/** POST /portal/book/ (step 1) and /portal/book/confirm/ (PortalBookForm, R67). */
export function portalBookForm(
  config: SiteConfig,
  body: FormBody,
  step: 'who' | 'time',
): FormResult<PortalBookData> {
  const f = new PortalFields(body)
  const ids = many(body, 'who').map(parseId)
  const who = [...new Set(ids.filter((n): n is number => n !== null))]
  f.values.who = who.map(String)
  if (who.length === 0) f.fail('who', 'required')
  else if (ids.includes(null) || who.length > PORTAL_LIMITS.who) f.fail('who', 'invalid')
  const reason = f.choice('reason', portalReasons(config))
  const opRaw = one(body, 'op')
  const op = (['yes', 'no', 'unsure'] as const).find((o) => o === opRaw) ?? null
  if (op) f.values.op = op
  let slots: string[] = []
  if (step === 'time') {
    slots = many(body, 'slot').map((s) => cleanText(s))
    f.values.slot = slots
    if (slots.length === 0) f.fail('slot', 'required')
    else if (
      slots.length !== who.length ||
      slots.some((s) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))
    )
      f.fail('slot', 'invalid')
  }
  return f.result(() => ({
    who,
    reason: reason ?? '',
    surgeryHint: op,
    slots,
    token: formToken(body),
  }))
}

// ---------- Visits: payment and fee ----------

export interface PaymentData {
  state: PaymentState
  amount: number | null
  method: PayMethod | null
  receipt: string
  note: string
}

/** POST /staff/bookings/{id}/payment/ (PaymentForm, R80). */
export function paymentForm(body: FormBody): FormResult<PaymentData> {
  const f = new PortalFields(body)
  const state = f.choice('paid', ['paid', 'part', 'unpaid'] as const)
  const paying = state !== null && state !== 'unpaid'
  const amount = paying ? f.money('amount', true) : null
  const method = paying
    ? f.choice('pay_method', ['cash', 'card_machine', 'card_to_card', 'other'] as const)
    : null
  const receipt = f.str('receipt', PORTAL_LIMITS.receiptMax)
  const note = f.str('note', PORTAL_LIMITS.noteMax, false, true)
  return f.result(() => ({
    state: state ?? 'unpaid',
    amount: amount ?? null,
    method,
    receipt: receipt ?? '',
    note: note ?? '',
  }))
}

export type FeeData =
  | { kind: 'normal' }
  | { kind: 'free'; why: string }
  | { kind: 'adjust'; amount: number | null; percent: number | null; why: string }

/** POST /staff/bookings/{id}/fee/ (FeeForm, R80). */
export function feeForm(body: FormBody): FormResult<FeeData> {
  const f = new PortalFields(body)
  const kind = f.choice('fee', ['normal', 'free', 'adjust'] as const)
  let amount: number | null | undefined = null
  let percent: number | null = null
  if (kind === 'adjust') {
    amount = f.money('adj_amount', false)
    const p = f.text('adj_percent')
    if (p !== '') {
      const n = parseId(p)
      percent = n !== null && n <= 100 ? n : f.fail('adj_percent', 'invalid')
    }
    if (amount === undefined && p === '') f.fail('adj_amount', 'required')
  }
  const why =
    kind === 'free' || kind === 'adjust' ? f.str('why', PORTAL_LIMITS.noteMax, true, true) : ''
  return f.result((): FeeData => {
    if (kind === 'free') return { kind, why: why ?? '' }
    if (kind === 'adjust') return { kind, amount: amount ?? null, percent, why: why ?? '' }
    return { kind: 'normal' }
  })
}

// ---------- Notes, messages, pathway ----------

export interface NoteData {
  heading: string
  text: string
}

/** POST of a care note, private note or conversation message (NoteForm, R73 to R78). Private
 *  notes and messages to the patient take no heading (`headings: false`). */
export function noteForm(
  config: SiteConfig,
  body: FormBody,
  headings = true,
): FormResult<NoteData> {
  const f = new PortalFields(body)
  const heading = headings ? f.optChoice('heading', keys(config.portal.note_headings)) : ''
  const text = f.str('text', PORTAL_LIMITS.entryMax, true, true)
  return f.result(() => ({ heading: heading ?? '', text: text ?? '' }))
}

/** The `text` of an edit (notes, talk and staff messages: `/{op}/` with op `edit`). */
export function entryEditForm(body: FormBody): FormResult<{ text: string }> {
  const f = new PortalFields(body)
  const text = f.str('text', PORTAL_LIMITS.entryMax, true, true)
  return f.result(() => ({ text: text ?? '' }))
}

export interface StaffMessageData {
  /** A login id, or 'all'; null in a reply. */
  to: number | 'all' | null
  thread: number | null
  patient: number | null
  text: string
}

/** POST /staff/messages/ (StaffMessageForm, R76). */
export function staffMessageForm(body: FormBody): FormResult<StaffMessageData> {
  const f = new PortalFields(body)
  const thread = f.id('thread', false) ?? null
  let to: number | 'all' | null = null
  if (thread === null) {
    const raw = f.text('to')
    if (raw === '') f.fail('to', 'required')
    else to = raw === 'all' ? 'all' : (parseId(raw) ?? f.fail('to', 'invalid'))
  }
  const patient = f.id('patient', false) ?? null
  const text = f.str('text', PORTAL_LIMITS.entryMax, true, true)
  return f.result(() => ({ to, thread, patient, text: text ?? '' }))
}

export interface PathwayData {
  stage: PathwayStage
  surgery: { date: TehranDate; place: string } | null
  procedure: string
}

/** POST /staff/patients/{pid}/path/ (PathwayForm, R93): date and place required with
 *  `surgery_booked` (the place a key of `portal.hospitals` or `other`). */
export function pathwayForm(
  config: SiteConfig,
  body: FormBody,
  lang: CoreLang,
): FormResult<PathwayData> {
  const f = new PortalFields(body)
  const stage = f.choice('stage', PATHWAY_STAGES)
  let surgery: PathwayData['surgery'] = null
  if (stage === 'surgery_booked') {
    const date = f.date('', 'date', lang, true)
    const place = f.choice('place', [...keys(config.portal.hospitals), 'other'])
    if (date && place) surgery = { date, place }
  }
  const procedure = f.str('procedure', PORTAL_LIMITS.procedureMax)
  return f.result(() => ({ stage: stage ?? 'none', surgery, procedure: procedure ?? '' }))
}

/** POST /staff/patients/{pid}/path/next-step/: `op` set (a date and a note) or clear. */
export function nextStepForm(
  body: FormBody,
  lang: CoreLang,
): FormResult<{ op: 'set'; dueOn: TehranDate; note: string } | { op: 'clear' }> {
  const f = new PortalFields(body)
  const op = f.choice('op', ['set', 'clear'] as const)
  const dueOn = op === 'set' ? f.date('', 'date', lang, true) : null
  const note = op === 'set' ? f.str('note', PORTAL_LIMITS.noteMax, false, true) : ''
  return f.result(() =>
    op === 'set' ? { op, dueOn: dueOn ?? '', note: note ?? '' } : { op: 'clear' as const },
  )
}

export interface HoursData {
  hours: { day: Weekday; opens: string; closes: string }[]
  slotMinutes: number
}

/** A time as typed in the hours form: `HH:mm`, `H:mm`, or the same with `.` or `٫` for the colon,
 *  or 3 or 4 digits with none (`1600`, `930`: a phone's number pad has no colon, bug
 *  cr-8-sit5-mobile-2). Digits are normalised first. Returns `HH:mm`, or null. */
export function hoursTime(text: string): string | null {
  const m = /^(\d{1,2})[:.\u066B]?(\d{2})$/.exec(normaliseDigits(text))
  if (m === null) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** POST /staff/doctors/{did}/hours/ (HoursForm; 1.14.0, bugs cr-8-sit5-accessibility-1,
 *  -regression-3): every field sent is refilled as typed; an error names its own field
 *  (`<day>_opens` or `<day>_closes`: `required` when only the other one is given, `invalid` for a
 *  time that is not one or a closing time not after the opening time). */
export function hoursForm(body: FormBody): FormResult<HoursData> {
  const f = new PortalFields(body)
  const hours: HoursData['hours'] = []
  // (1.26.0, 1.27.0) With `ticks`, a day counts when its own tick is on; the times of any other
  // day are given back and not read. Without it, the forms of cr-8 (gone in cr-11-T63).
  const ticks = one(body, 'ticks') === 'on'
  let chosen = 0
  for (const day of WEEKDAYS) {
    const opensField: FieldName = `${day}_opens`
    const closesField: FieldName = `${day}_closes`
    const opensText = f.text(opensField)
    const closesText = f.text(closesField)
    if (ticks) {
      if (one(body, day) !== 'on') continue
      f.values[day] = 'on'
      chosen += 1
    } else if (opensText === '' && closesText === '') continue
    const opens = opensText === '' ? null : hoursTime(opensText)
    const closes = closesText === '' ? null : hoursTime(closesText)
    if (opensText === '') f.fail(opensField, 'required')
    else if (opens === null) f.fail(opensField, 'invalid')
    if (closesText === '') f.fail(closesField, 'required')
    else if (closes === null) f.fail(closesField, 'invalid')
    else if (opens !== null && closes <= opens) f.fail(closesField, ticks ? 'order' : 'invalid')
    if (opens !== null && closes !== null && closes > opens) hours.push({ day, opens, closes })
  }
  if (ticks && chosen === 0) f.fail('days', 'required')
  const raw = f.digits('slot_minutes')
  const n = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN
  const slotOk = n >= 10 && n <= 120 && (60 % n === 0 || n % 60 === 0)
  if (raw === '') f.fail('slot_minutes', 'required')
  else if (!slotOk) f.fail('slot_minutes', 'invalid')
  return f.result(() => ({ hours, slotMinutes: n }))
}

// ---------- Requests and admin ----------

export interface AdminRequestData {
  kind: 'general' | 'archive' | 'delete' | 'merge'
  patient: number | null
  otherPatient: PatientNumber | null
  reason: string
}

/** POST /staff/admin-requests/ (AdminRequestForm, R81). */
export function adminRequestForm(body: FormBody): FormResult<AdminRequestData> {
  const f = new PortalFields(body)
  const kind = f.choice('kind', ['general', 'archive', 'delete', 'merge'] as const)
  const needsPatient = kind !== null && kind !== 'general'
  const patient = f.id('patient', needsPatient) ?? null
  let otherPatient: PatientNumber | null = null
  if (kind === 'merge') {
    const raw = f.digits('other_patient')
    otherPatient =
      raw === ''
        ? f.fail('other_patient', 'required')
        : (normalisePatientNumber(raw) ?? f.fail('other_patient', 'invalid'))
  }
  const reason = f.str('reason', PORTAL_LIMITS.reasonMax, true, true)
  return f.result(() => ({ kind: kind ?? 'general', patient, otherPatient, reason: reason ?? '' }))
}

/** POST /staff/admin-requests/{rid}/decide/: `decision` done or declined, with a `reply`
 *  (required when declined). */
export function decideForm(
  body: FormBody,
): FormResult<{ decision: 'done' | 'declined'; reply: string }> {
  const f = new PortalFields(body)
  const decision = f.choice('decision', ['done', 'declined'] as const)
  const reply = f.str('reply', PORTAL_LIMITS.reasonMax, decision === 'declined', true)
  return f.result(() => ({ decision: decision ?? 'done', reply: reply ?? '' }))
}

export interface UsersFilterData {
  role: Role | ''
  status: 'active' | 'must_change' | 'locked' | 'disabled' | ''
  q: string
}

/** POST /staff/admin/users/ (UsersFilterForm, R84). Unknown values are refused. */
export function usersFilterForm(body: FormBody): FormResult<UsersFilterData> {
  const f = new PortalFields(body)
  const role = f.optChoice('role', ['admin', 'doctor', 'assistant', 'patient'] as const)
  const status = f.optChoice('status', ['active', 'must_change', 'locked', 'disabled'] as const)
  const q = f.str('q', PORTAL_LIMITS.filterMax)
  return f.result(() => ({ role: role ?? '', status: status ?? '', q: q ?? '' }))
}

export interface StaffLoginData {
  token: string | null
  role: StaffRole
  title: DoctorTitle | null
  /** The two names joined, first then last. */
  nameFa: string
  nameEn: string
  /** (cr-11, Q1) Null for a page from before cr-11, which sends two whole names. */
  names: NameVM | null
  email: string
  doctor: number | null
  /** (cr-11, R56) `doctor=new`: a calendar of their own. */
  newCalendar: boolean
}

/** POST /staff/admin/users/new/ (StaffLoginForm, R56). */
export function staffLoginForm(body: FormBody): FormResult<StaffLoginData> {
  const f = new PortalFields(body)
  const role = f.choice('role', ['admin', 'doctor', 'assistant'] as const)
  const titleRaw = role === 'doctor' ? f.optChoice('title', ['doctor', 'optometrist'] as const) : ''
  let names: NameVM | null = null
  let nameFa: string | null
  let nameEn: string | null
  if (f.sent('first_fa') || f.sent('last_fa')) {
    const fa = f.pair({ first: 'first_fa', last: 'last_fa', only: 'persian', need: 'both' })
    const en = f.pair({ first: 'first_en', last: 'last_en', only: 'latin', need: 'both' })
    if (fa && en) names = { ...fa, firstEn: en.first, lastEn: en.last }
    nameFa = fa && `${fa.first} ${fa.last}`
    nameEn = en && `${en.first} ${en.last}`
  } else {
    nameFa = f.str('name_fa', PORTAL_LIMITS.longNameMax, true)
    nameEn = f.str('name_en', PORTAL_LIMITS.longNameMax, true)
  }
  const email = f.email(true)
  const newCalendar = role === 'doctor' && one(body, 'doctor') === 'new'
  if (newCalendar) f.values.doctor = 'new'
  const doctor = role === 'doctor' && !newCalendar ? (f.id('doctor', false) ?? null) : null
  return f.result(() => ({
    token: formToken(body),
    role: role ?? 'assistant',
    title: role === 'doctor' ? (titleRaw === '' || titleRaw === null ? 'doctor' : titleRaw) : null,
    nameFa: nameFa ?? '',
    nameEn: nameEn ?? '',
    names,
    email: email ?? '',
    doctor,
    newCalendar,
  }))
}

export interface MergeData {
  keep: number
  other: number
  request: number | null
  /** One per differing field: which record's value is kept (default keep). */
  picks: Record<string, 'keep' | 'other'>
}

/** POST /staff/admin/merge/confirm/ (MergeForm, R63). `differing`: the fields the compare page
 *  showed; a `pick_<field>` for any other field is ignored. */
export function mergeForm(body: FormBody, differing: readonly string[]): FormResult<MergeData> {
  const f = new PortalFields(body)
  const keep = f.id('keep', true) ?? null
  const other = f.id('other', true) ?? null
  if (keep !== null && keep === other) f.fail('other', 'invalid')
  if (one(body, 'sure') !== 'yes') f.fail('sure', 'required')
  const request = f.id('request', false) ?? null
  const picks: Record<string, 'keep' | 'other'> = {}
  for (const field of differing)
    picks[field] = one(body, `pick_${field}`) === 'other' ? 'other' : 'keep'
  return f.result(() => ({ keep: keep ?? 0, other: other ?? 0, request, picks }))
}

/** POST /staff/find/ (cr-8, R62): `q` read in the order the contract gives. */
export type PatientQuery =
  | { kind: 'number'; number: PatientNumber }
  | { kind: 'ref'; ref: string }
  | { kind: 'nid'; nid: string }
  | { kind: 'phone'; phone: ParsedPhone }
  | { kind: 'email'; email: string }
  | { kind: 'passport'; passport: string }
  | { kind: 'name'; key: string }

export function patientSearchForm(
  body: FormBody,
): FormResult<{ query: PatientQuery; archived: boolean }> {
  const f = new PortalFields(body)
  const q = f.sized('q', 1, PORTAL_LIMITS.filterMax, true)
  let query: PatientQuery | null = null
  if (q !== null) {
    const digits = normaliseDigits(q).replace(/[\s\-\u200C]/g, '')
    const phone = parsePhone(q)
    const email = normaliseEmail(q)
    if (/^[1-9]\d{6}$/.test(digits)) query = { kind: 'number', number: digits }
    else if (/^[1-9]\d{7}$/.test(digits)) query = { kind: 'ref', ref: digits }
    else if (/^\d{10}$/.test(digits)) query = { kind: 'nid', nid: digits }
    else if (phone !== null) query = { kind: 'phone', phone }
    else if (email !== null) query = { kind: 'email', email }
    else if (/^[A-Za-z]{1,2}\d{6,9}$/.test(q))
      query = { kind: 'passport', passport: q.toUpperCase() }
    else {
      const key = nameKey(q)
      query = key.length >= 2 ? { kind: 'name', key } : f.fail('q', 'too_short')
    }
  }
  const archived = one(body, 'archived') === 'on'
  return f.result(() => ({ query: query ?? { kind: 'name', key: '' }, archived }))
}
