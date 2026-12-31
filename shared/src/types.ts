// Contract, part (b): the types both developers build against.
// Owner: tech lead. Task T1 copies this file into product/shared/src/ unchanged and adds the
// runtime parts listed at the end. The backend builds these view models; web/ renders them.
// A view model carries data and codes, never a sentence: all wording is web's dictionary or
// the configuration. Routes and statuses are in openapi.yaml.
// (cr-8) The portal's types are in portal-types.ts; the changes to the types below are optional
// fields until both sides adopt them (contracts/shared-types.ts, closing note of the cr-8 block).
// The staff pages' `chrome` stays `StaffChromeVM` until web renders both chromes (cr-8-T14).
// (cr-11-T63, closed 2026-12-31) A field marked "see the head": it stays optional. The server
// leaves it out, and so do the frozen Node server and the gallery's fixtures, where its state does
// not apply; the page is then drawn without that part. What protects a write (`shown` of the erase
// page, `was` of a move) is required by the server, whatever the type says.
import type {
  AnyCr11FieldErrorCode,
  AnyCr11FieldName,
  AnyCr11Notice,
  MonthVM,
  NameVM,
  PatientSuggestionVM,
  PhoneOpensVM,
  PickVM,
  StateCode,
  SwitchesVM,
  SwitchProblem,
  TicketCr11,
  Whom,
} from './cr11-types.js'
import type {
  PatientNumber,
  PatientRowVM,
  PersonRef,
  PortalChromeVM,
  PortalFieldErrorCode,
  PortalFieldName,
  PortalNotice,
  StaffRef,
} from './portal-types.js'

/** (cr-2) Every language a page, booking or request can have. `ALL_LANGS` lands in cr-2-T1. */
export const ALL_LANGS = ['fa', 'en', 'ar', 'tg'] as const
export type AllLang = (typeof ALL_LANGS)[number]
/** (cr-2-T2) Key pages, booking, outcomes, check, the abroad form: four values. */
export type Lang = AllLang
/** (cr-2-T2) Topics, articles, questions, the call request and the staff pages. */
export const CORE_LANGS = ['fa', 'en'] as const
export type CoreLang = (typeof CORE_LANGS)[number]
/** ISO 8601 instant in UTC with seconds, e.g. "2026-12-14T15:15:00Z". Only web/ formats it. */
export type Instant = string
/** A Tehran calendar day, Gregorian, "YYYY-MM-DD". */
export type TehranDate = string
/** Start of a time in Tehran local time, "YYYY-MM-DDTHH:mm": the value of the `slot` field. */
export type SlotValue = string
/** E.164, Latin digits, e.g. "+989120000000". web/ formats it for display and for `tel:`. */
export type Phone = string
/** 8 Latin digits, never starting with 0. web/ groups it 4+4 and sets the page's digits (R22). */
export type Reference = string
/** An area id from the configuration, or "other". */
export type Reason = string
export type Weekday = 'sat' | 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri'
export type HeardFrom =
  | 'acquaintance' | 'doctor' | 'search' | 'hospital' | 'booking-site' | 'instagram' | 'map' | 'other'

// ---------- Form answers ----------

export type FieldName =
  | 'slot' | 'name' | 'tel' | 'child' | 'age' | 'reason' | 'note' | 'source' | 'consent'
  | 'days' | 'country' | 'country_other' | 'via' | 'email' | 'ref'
  | 'user' | 'pass' | 'q' | 'date' | 'span' | 'from' | 'to' | 'free'
  | PortalFieldName
  | AnyCr11FieldName
/** web/ maps (form, field, code) to one sentence; e.g. (booking, age, required) is state 06's
 *  "Write the child's age in years." */
export type FieldErrorCode = 'required' | 'invalid' | 'too_short' | 'too_long' | PortalFieldErrorCode | AnyCr11FieldErrorCode
export interface FieldError { field: FieldName; code: FieldErrorCode }
/** What was sent, to fill the form again. Never holds the trap field or a password. */
export type FormValues = Partial<Record<FieldName, string | string[]>>
export interface FormState<Problem extends string> {
  /** Fresh one-time value for the hidden `form_token` field; '' on staff forms. */
  token: string
  values: FormValues
  errors: FieldError[]
  problem: Problem | null
}

// ---------- Public pages ----------

export interface SlotVM {
  value: SlotValue
  startsAt: Instant
  /** `taken`: booked, or closed by the office. Shown struck through, not an input (design decision 5). */
  state: 'free' | 'taken'
}
export interface DayVM {
  date: TehranDate
  /** `closed`: the whole day is closed by the office (its note is never sent). `none_free`: no free time left. */
  state: 'open' | 'closed' | 'none_free'
  /** Grid times of the day in order. Times that are past or inside the 2-hour limit are left out;
   *  a day left with none is left out of its week. Empty when `closed`. */
  slots: SlotVM[]
  /** (cr-11, see the head) Set when `closed` (MK-93); never the note or a reason. */
  closedBy?: 'office' | 'doctor'
}
/** A Saturday-to-Friday week holding at least one office day inside the 45-day limit. */
export interface WeekVM { days: DayVM[] }

export type BookingProblem =
  | 'taken' | 'token_reused' | 'phone_limit' | 'under_age' | 'failed'
  /** (1.27.17, BA-168) This form was sent after the day's ceiling was reached (429). */
  | 'paused'
  /** (cr-8) `routine` on the main calendar (state 17); `routine_by_phone`: no routine times. */
  | 'routine' | 'routine_by_phone'
  /** (cr-11, Q20) */
  | 'switched_off'
export interface BookingPageVM {
  /** `request_first`: the request form leads (design state 03). */
  mode: 'times' | 'request_first'
  requestFirstCause: 'none_free' | 'paused' | null
  nextFree: SlotVM | null
  weeks: WeekVM[]
  booking: FormState<BookingProblem> & {
    /** With `taken`: up to three nearest free times, by distance from the one asked for (state 04). */
    nearest: SlotVM[]
    /** With `token_reused`: the view key of the booking the earlier send made (D5). */
    earlierViewKey: string | null
  }
  /** The request form on the same page (kind `call`). */
  request: FormState<'failed'>
  /** (cr-8) Which page: `/booking/` (doctor 1) or `/booking/routine/`. Optional until cr-8-T17
   *  and cr-8-T20 have both merged; absent means `main`. */
  calendar?: 'main' | 'routine'
  /** (cr-8) A doctor with the routine title has hours and free times (DS-71). */
  routineBookable?: boolean
  /** (cr-11, see the head) Q6. */
  rememberedNumber?: PatientNumber | null
  /** (cr-11, see the head) Q19. */
  phoneCountry?: PhoneOpensVM
  /** (cr-11, see the head) Q20. While `booking` is not `on`, `weeks` is empty and `nextFree` null. */
  switches?: SwitchesVM
}

export interface TicketVM extends Partial<TicketCr11> {
  /** (cr-11, see the head) Q22. */
  mustChange?: boolean
  switches?: SwitchesVM
  viewKey: string
  reference: Reference
  startsAt: Instant
  endsAt: Instant
  status: 'booked' | 'cancelled'
  /** When the booking was made: the calendar file's DTSTAMP, so the file is the same on every load. */
  createdAt: Instant
  /** The number is not Iranian: the configured variant replaces the sentence about phoning (R22). */
  abroad: boolean
}

export interface RequestFormVM {
  kind: 'call' | 'abroad'
  form: FormState<'failed' | SwitchProblem>
  /** (cr-11, see the head) `whom` and `phoneCountry` with kind `call` only. */
  whom?: Whom
  phoneCountry?: PhoneOpensVM
  switches?: SwitchesVM
}
export interface RequestDoneVM {
  reference: Reference
  kind: 'call' | 'abroad'
  promise: 'two_working_days' | 'abroad_answer'
  /** (cr-11, see the head) */
  switches?: SwitchesVM
}

/** (cr-11) `switches` and `phoneCountry` are optional, see the head. */
export type CheckVM =
  | { step: 'form'; form: FormState<'not_found' | 'limited'>; phoneCountry?: PhoneOpensVM; switches?: SwitchesVM }
  /** `form.values` holds `ref` and `tel` for the hidden fields of the cancel form. */
  | { step: 'result' | 'confirm' | 'cancelled'; ticket: TicketVM; canCancel: boolean; form: FormState<never>; switches?: SwitchesVM }

/** (1.13.0, bug cr-8-sit4-accessibility-1; DS-59, R58) `chrome`: set on a 403 or 404 answered to a
 *  signed-in session on a portal path (`/{plang}/staff/...`, `/{plang}/portal/...`,
 *  `/{plang}/password/`), so the error page keeps the acting banner with "Stop", the sections and
 *  "Sign out". Absent otherwise: the public error page. */
export interface ErrorVM {
  status: 400 | 403 | 404 | 405 | 413 | 415 | 429 | 500 | 503
  chrome?: PortalChromeVM
  /** (cr-11, Q20) Absent on a built error page, which offers nothing. */
  switches?: SwitchesVM
}

// ---------- Staff pages (Persian only) ----------

export interface StaffChromeVM {
  username: string
  /** For the hidden `csrf` field of every staff form. */
  csrf: string
  newRequests: number
  /** Today's daily ceilings reached (R26a; architecture section 7). */
  bookingsPaused: boolean
  requestsPaused: boolean
  /** Set on the first page after a correction or a deletion only (one-shot, held in the session,
   *  never in an address); web shows the design's notice with role="status". */
  done: 'corrected' | 'deleted' | null
  /** (1.20.0, bug cr-8-accessibility-p3-1) On a staff page answered with a portal session (the day list after a staff booking, a check-in or a desk new record): the one-shot notice, drawn with role="status". Absent on cr-1 to cr-7 answers. */
  notice?: PortalNotice | AnyCr11Notice | null
}
export interface StaffSignInVM { problem: 'wrong' | 'locked' | 'ended' | null; user: string }

export interface BookingRowVM {
  id: number
  reference: Reference
  startsAt: Instant
  endsAt: Instant
  status: 'booked' | 'cancelled'
  /** False shows the tag "تازه" (R31). */
  confirmed: boolean
  cancelledBy: 'patient' | 'staff' | null
  name: string
  phone: Phone
  abroad: boolean
  child: boolean
  age: number | null
  reason: Reason
  note: string
  lang: Lang
  source: 'web' | 'staff'
  heardFrom: HeardFrom | null
  /** (cr-11, see the head) `name` stays the first and last name joined; `phoneCc` is the code of `phone`. */
  person?: NameVM
  nameCheck?: boolean
  phoneCc?: string
  email?: string
  /** Q22. `canMove`: `booked`, not arrived, and the reader is the admin or an assistant. */
  mustChange?: boolean
  canMove?: boolean
}
export type DayRowVM =
  | { kind: 'booking'; booking: BookingRowVM }
  | { kind: 'free'; slot: SlotValue; startsAt: Instant; bookable: boolean }
  /** One row per grid time inside a closure; `startsAt` and `endsAt` are that time's. */
  | { kind: 'closed'; closureId: number; startsAt: Instant; endsAt: Instant; note: string }
export interface StaffDayVM {
  chrome: StaffChromeVM
  /** (cr-8, optional until cr-8-T18 and cr-8-T19) The doctor shown; null: every doctor. */
  doctor?: StaffRef | null
  doctors?: StaffRef[]
  date: TehranDate
  today: TehranDate
  /** The day before and the day after, for the links; web/ does no date arithmetic. `next` is
   *  null on the last day inside the 45-day limit unless a later day holds a booking. */
  previous: TehranDate
  next: TehranDate | null
  /** False: not an office day and nothing booked; the page says so. */
  officeDay: boolean
  /** In time order: every grid time as a booking, a free row or a closed row, bookings off the
   *  grid in their place, cancelled bookings after the row of their time. */
  rows: DayRowVM[]
  counts: { booked: number; free: number; unconfirmed: number }
  /** (openapi 1.9.0, change request staff-409-problems; optional as every cr-8 addition to a cr-7
   *  view model) Why a check-in, state change or move answered 409 with this page; null otherwise. */
  problem?: 'not_booked' | 'already' | 'not_linked' | 'order' | 'taken' | 'seen' | null
  /** (1.9.0) The "go to a date" form's errors (`year`, `month`, `day`: `invalid`) on its 422. */
  form?: FormState<never>
  /** (cr-11, see the head) Q23: the earlier record, when its email equals the booking's after a changed link. */
  checkEmail?: PersonRef | null
  /** The booking a notice speaks of (`visit_moved`, `visit_relinked`). */
  about?: number | null
}
export interface RequestRowVM {
  id: number
  reference: Reference
  kind: 'call' | 'abroad'
  status: 'new' | 'called' | 'closed'
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  phone: Phone | null
  email: string | null
  /** ISO 3166-1 alpha-2 code, or the text typed under "another country". web/ names a code in Persian. */
  country: { code: string } | { other: string } | null
  via: 'call' | 'whatsapp' | 'email'
  reason: Reason
  preferredDays: Weekday[]
  note: string
  lang: Lang
  abroad: boolean
  createdAt: Instant
  /** Second office working day after the Tehran day of arrival, skipping days closed in full
   *  (R31). Null for a request from abroad and once the status is not `new`. */
  promiseDay: TehranDate | null
  bookingId: number | null
  /** (cr-11, see the head) As on BookingRowVM. */
  person?: NameVM
  nameCheck?: boolean
  phoneCc?: string
  whom?: Whom
}
export interface StaffRequestsVM { chrome: StaffChromeVM; page: number; pages: number; total: number; items: RequestRowVM[] }
export interface StaffFindVM {
  chrome: StaffChromeVM
  form: FormState<'search_limited'>
  searched: boolean
  bookings: BookingRowVM[]
  requests: RequestRowVM[]
  /** (cr-8, optional until cr-8-T10 and cr-8-T14) Patients found (R62); archived ones only when asked. */
  patients?: PatientRowVM[]
  archived?: boolean
}
export interface StaffConfirmVM {
  chrome: StaffChromeVM
  action: 'cancel' | 'delete'
  target: { kind: 'booking'; booking: BookingRowVM } | { kind: 'request'; request: RequestRowVM }
  /** (1.9.0) `linked`: a booking linked to a record cannot be deleted (409). */
  form: FormState<'linked'>
}
export interface StaffEditVM {
  chrome: StaffChromeVM
  target: { kind: 'booking'; booking: BookingRowVM } | { kind: 'request'; request: RequestRowVM }
  form: FormState<never>
}
export interface StaffBookingFormVM {
  chrome: StaffChromeVM
  /** Set when the form was opened from a free row; otherwise the time is chosen from `choices`. */
  fixedSlot: SlotVM | null
  /** Free grid times, grouped by day, when no slot is fixed or the fixed one was taken. */
  choices: DayVM[]
  requestId: number | null
  /** (1.9.0) `routine`: a routine visit cannot be booked with doctor 1 (422, as on the public page). */
  form: FormState<'taken' | 'routine' | 'search_limited'>
  /** (cr-8, optional until cr-8-T17 and cr-8-T19) The calendar booked into, and the record booked for. */
  doctor?: StaffRef
  patient?: PatientRowVM | null
  /** (cr-11, see the head) Q16, the look-up of the record booked for; Q24, `choices` is the shown month's. */
  pick?: PickVM<PatientSuggestionVM>
  months?: MonthVM[]
  /** (1.27.8, see the head) The calendars offered beside `show`; absent or one: no select. */
  doctors?: StaffRef[]
}
export interface ClosureVM {
  id: number
  startsAt: Instant
  endsAt: Instant
  wholeDay: boolean
  note: string
  bookings: BookingRowVM[]
  /** (cr-8, optional until cr-8-T17 and cr-8-T19) null: the whole office. */
  doctor?: StaffRef | null
}
export interface StaffClosuresVM { chrome: StaffChromeVM; items: ClosureVM[]; officeDays: TehranDate[]; form: FormState<never> }
export interface StaffWeekVM {
  chrome: StaffChromeVM
  weekStart: TehranDate
  previous: TehranDate
  next: TehranDate | null
  bookings: number
  requests: number
  cancellations: number
  byLang: Record<Lang, number>
  byReason: Record<Reason, number>
  children: number
  adults: number
  byHeardFrom: Partial<Record<HeardFrom | 'none', number>>
  openTimes: number
  bookedTimes: number
  requestsNoneFree: number
  bookingsAbroad: number
  requestsAbroad: { country: string; total: number; answered: number }[]
}

// ---------- The renderer: what web/ gives the server ----------

/** Every function returns a whole document (doctype to </html>) and never throws on a valid model. */
export interface Renderer {
  booking(vm: BookingPageVM, lang: Lang): string
  ticket(vm: TicketVM, lang: Lang): string
  /** iCalendar text, CRLF line ends. */
  visitIcs(vm: TicketVM, lang: Lang): string
  /** (cr-2-T2) Four languages: the abroad request's refusal is re-rendered here in every language.
   *  The call request (`kind: 'call'`) is served only for `CoreLang` (routes, cr-2-T9). */
  requestForm(vm: RequestFormVM, lang: Lang): string
  requestDone(vm: RequestDoneVM, lang: Lang): string
  check(vm: CheckVM, lang: Lang): string
  error(vm: ErrorVM, lang: Lang): string
  staff: {
    signIn(vm: StaffSignInVM): string
    day(vm: StaffDayVM): string
    find(vm: StaffFindVM): string
    requests(vm: StaffRequestsVM): string
    bookingForm(vm: StaffBookingFormVM): string
    confirm(vm: StaffConfirmVM): string
    edit(vm: StaffEditVM): string
    closures(vm: StaffClosuresVM): string
    week(vm: StaffWeekVM): string
  }
}
/** web/ exports `createRenderer(outDir: string): Renderer`. It reads `manifest.json`,
 *  `site.config.json` and `web-render.json` (written and read by web/ only) from the build
 *  output once. Only backend/src/main.ts calls it. */

/** `OUT_DIR/manifest.json`, written by the static build, read by the server. */
export interface BuildManifest {
  version: 1
  builtAt: Instant
  /** Directory of servable files, relative to OUT_DIR: "public". Each text file has .br and .gz copies. */
  publicDir: string
  /** Error pages for the proxy and for unknown static paths, relative to OUT_DIR. */
  errorPages: Record<Lang, { notFound: string; fault: string }>
  /** Logical name to served path, e.g. "forms.js" -> "/assets/forms.3f9a1c2e.js". */
  assets: Record<string, string>
  /** For the Content-Security-Policy: base64 SHA-256 of every inlined style and script as emitted. */
  csp: { styleHashes: string[]; scriptHashes: string[] }
  /** Every built page, for the sitemap test and the page checks. */
  pages: { path: string; lang: Lang; type: string; counterpart: string }[]
  /** (cr-11, see the head) Q20: the states built for each language beside the normal one; the page of `path` in
   *  state `code` is `_state/<code><path>`. */
  states?: Record<Lang, StateCode[]>
  /** Q18: the files served at `/`. */
  homes?: Record<Lang, string>
}

// ---------- Added by T1 in product/shared/src (runtime; reviewed with T1, not here) ----------
// config.ts     zod schema of config/site.yaml; `SiteConfig` (resolved: a class 3 value that is
//               unset is null); `loadConfig(path)`; `readBuiltConfig(outDir)`.
// forms.ts      `normaliseDigits`, `parsePhone` (E.164, iranian: boolean, kind), `parseReference`,
//               `cleanText` (openapi rule 6); the limits as constants; one schema per form in
//               openapi.yaml, each a function of `SiteConfig` (area ids, office days, ways to be
//               reached, minimum age, countries) returning `FieldError[]`;
//               `COUNTRY_CODES` (ISO 3166-1 alpha-2, a fixed array in the repository, no package)
//               and `countryCodes(config)`, which removes the configured entries.
// routes.ts     `paths`: one builder per route in openapi.yaml, taking `lang`. No path is written by hand elsewhere.
// time.ts       Tehran helpers: `toSlotValue(instant)`, `fromSlotValue(value)`, `tehranDate(instant)`,
//               `instantOf(tehranDate)` (the day's start, for web/ to format a TehranDate).
// fixtures/     sample and "filled" configurations (M7), valid and invalid form bodies, test phone
//               numbers and names, `FIXED_NOW`.
