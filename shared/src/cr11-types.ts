// (cr-11) The types of the second review (contracts/shared-types.ts, openapi.yaml 1.27.x, rules Q1
// to Q24), copied from the contract. Owner: tech lead. Fields added to an existing view model are
// optional in types.ts and portal-types.ts; the interfaces here are new and whole.
// (cr-11-T63, closed 2026-12-31) A field marked "see the head": it stays optional. The server
// leaves it out, and so do the frozen Node server and the gallery's fixtures, where its state does
// not apply; the page is then drawn without that part. What protects a write (`shown` of the erase
// page, `was` of a move) is required by the server, whatever the type says.
import type {
  AdminRequestVM,
  AuthorVM,
  BookingRowPortalFields,
  DoctorTitle,
  EntryVM,
  LinkedRecordVM,
  LoginStatus,
  PathwayEventVM,
  PatientMessageVM,
  PatientRowVM,
  PersonRef,
  PortalChromeVM,
  PortalFieldName,
  Role,
  StaffMessageVM,
  StaffRef,
  VisitWithMoneyVM,
} from './portal-types.js'
import type {
  BookingRowVM,
  CoreLang,
  DayVM,
  FormState,
  Instant,
  Lang,
  Phone,
  TehranDate,
  Weekday,
} from './types.js'

/** Added to `FieldName`: `first`, `last` move there from `PortalFieldName`. */
export type Cr11FieldName =
  | 'first_en'
  | 'last_en'
  | 'tel_cc'
  | 'landline_cc'
  | 'em_first'
  | 'em_last'
  | 'em_tel_cc'
  | 'first_fa'
  | 'last_fa'
  | 'whom'
  | 'remember'
  | 'agree'
  | 'erase'
  | 'asked_by'
  | 'also'
/** Added to `FieldErrorCode`: Q1 (`chars`, `script`) and Q2 (`digits`). */
export type NameErrorCode = 'chars' | 'script'
export type PhoneErrorCode = 'digits'
/** Q7, on `new`. `weak` is retired. */
export type PasswordErrorCode =
  'space' | 'too_short' | 'too_long' | 'repeat' | 'personal' | 'common'
/** (1.23.0) Q7, cr-11-42: one length for every role. web/ puts it in the page's sentence. */
export const PASSWORD_MIN = 8
/** Added to `PortalNotice`. */
export type Cr11Notice =
  'erase_asked' | 'erased' | 'email_set' | 'email_added' | 'email_record_only' // (1.22.0) Q13
/** (1.22.0) Added to the `details` section's `form.problem`: Q13, `/details/email/`. */
export type EmailProblem = 'email_changed' | 'email_in_use' | 'has_email'
/** Added to `PortalAction`: own.profile (every role), portal.erase_request (patient), admin.erase. */
export type Cr11Action = 'own.profile' | 'portal.erase_request' | 'admin.erase'

export type Whom = 'doctor' | 'optometrist'
/** A person's name as stored; the English pair is '' when not given. */
export interface NameVM {
  first: string
  last: string
  firstEn: string
  lastEn: string
}
/** E.164 and its derived country code (digits only): web/ shows `+98 912 000 0000`, left to right. */
export interface PhoneVM {
  e164: Phone
  cc: string
}

/** TicketVM gains (see the head): */
export interface TicketCr11 {
  whom: Whom
  /** Name shown for the optometrist when configured, else ''. */
  whomName: string
  /** Null unless Q6 (confirmation) or a matched pair (check, cancel) allows it. */
  details: { name: NameVM; phone: PhoneVM; email: string; emailMasked: boolean } | null
}
/** web/ builds both calendar forms from one function: `visitEvent(vm, lang)` gives the title,
 *  UTC start and end, place and text; `visitIcs` and `googleCalendarUrl` only format it. */

/** BookingPageVM: `request` is retired (Q5); gains `rememberedNumber: PatientNumber | null` (Q6). */
/** RequestFormVM gains `whom: Whom` (kind `call`). */
/** RequestRowVM, BookingRowVM and StaffEditVM gain `person: NameVM`, `nameCheck: boolean`,
 *  `phone: PhoneVM | null` and `email: string`; RequestRowVM also `whom: Whom`. `name` is retired:
 *  a row written before migration 0015's split is read by falling back to the old column. */
/** PersonRef, RecordDetailsVM gain `firstEn`, `lastEn`; RecordDetailsVM gains `nameCheck`,
 *  `emFirst`, `emLast` (`emName` retired), `telCc`, `landlineCc`, `emTelCc` and `agreement`.
 *  (1.22.0) The account's email is not here, because patients see RecordDetailsVM: the staff
 *  record's `details` section gains `emails: RecordEmailsVM` instead. */
/** Q13, R104. "Not recorded" only when `record` is '' and `account` is '' or null. */
export interface RecordEmailsVM {
  record: string
  /** The own (self) login's email, '' when it has none; null when the record has no own login. */
  account: string | null
  /** Another login holds the record's address, so it cannot become the own login's (R104). */
  recordInUse: boolean
  /** Admin and assistant, when `account` is not null and differs from `record`: web/ draws "use
   *  this for both" beside each address that is not '', but not beside the record's with `recordInUse`. */
  canSettle: boolean
}
/** (1.22.0, R105) PatientRowVM gains `email?: string`, set only on StaffSimilarVM and StaffLinkVM
 *  ('' shows as "no email"); absent everywhere else. The typed one is `form.values.email`. */
export interface AgreementVM {
  at: Instant
  source: 'booking' | 'sign_up' | 'first_sign_in' | 'staff_form'
}

/** SignInVM gains `remembered: PatientNumber | null` ((1.25.0) no notice: the forget route is gone). */
/** PasswordVM gains `askAgreement: boolean`. */

/** One card of a home (Q9, R98). web/ owns the icon, name, line and address of each key. */
export type HomeCardKey =
  | 'visits'
  | 'patients'
  | 'messages'
  | 'requests'
  | 'my_requests'
  | 'follow_ups'
  | 'hours'
  | 'users'
  | 'reports'
  | 'history'
  | 'act'
  | 'sealed'
  | 'services' // (1.27.0) the list of online services, every staff role; no count
  | 'my_days' // (1.27.2, R98, R68a) "my working days", every doctor, to /staff/closures/; no count
  | 'book'
  | 'records'
  | 'my_visits'
  | 'details'
  | 'people'
export interface HomeCardVM {
  key: HomeCardKey
  /** What waits; null where a count means nothing. The same number as the section's (DS-113). */
  count: number | null
}
/** The next three visits on the visits card (assistant, doctor). */
export interface NextVisitVM {
  bookingId: number
  startsAt: Instant
  name: NameVM
  doctor: StaffRef
}
export interface StaffHomeVM {
  chrome: PortalChromeVM
  cards: HomeCardVM[]
  nextVisits: NextVisitVM[]
  services: HomeServicesVM
  /** Null for a doctor, and at none. */
  mustChange: MustChangeVM | null
  /** (1.27.6, see the head) Today's visits that have arrived or are in examination; a
   *  doctor's own only. */
  inOffice?: number
  /** (1.27.6, see the head) The date beside the heading. */
  today?: TehranDate
}
/** AdminHomeVM and PortalHomeVM gain `cards: HomeCardVM[]`; `AdminHomeVM.openRequests` is retired. */

/** The profile page (R99) and the admin's view of any login (R58). */
export interface ProfileFactsVM {
  id: number
  nameFa: { first: string; last: string }
  nameEn: { first: string; last: string }
  role: Role
  title: DoctorTitle | null
  signIn: string
  email: string
  phone: PhoneVM | null
  status: LoginStatus
  createdAt: Instant
  lastSignInAt: Instant | null
  linked: PersonRef[]
}
export interface ProfileVM {
  chrome: PortalChromeVM
  profile: ProfileFactsVM
}
export interface AdminProfileVM {
  chrome: PortalChromeVM
  profile: ProfileFactsVM
  canAct: boolean
  form: FormState<'admin' | 'disabled'>
  /** (1.27.10, see the head) As AdminUsersVM.issue. */
  issue?: { token: string }
}
/** AdminActVM: `users` is empty until a search; gains `searched: boolean`; `form.values.q` and
 *  (1.23.0) `form.values.role`, one of ActRoleFilter. */
export type ActRoleFilter = '' | 'patient' | 'doctor' | 'optometrist' | 'assistant' | 'admin'

/** BookingRowPortalFields gains (R100): the one main button, and only the marks that need action. */
export interface VisitActionsVM {
  nextStep: 'check_in' | 'in_exam' | 'seen' | null
  marks: ('not_confirmed' | 'no_record' | 'possible_surgery' | 'abroad')[]
}

/** One row of the conversation list (R102). */
export interface ConversationVM {
  kind: 'colleague' | 'patient'
  /** The thread id, or the record id for a patient. */
  id: number
  with: StaffRef[] | PersonRef
  /** True for a thread to all staff. */
  everyone: boolean
  /** The last message's first 80 characters; '' with `withdrawn`. */
  preview: string
  withdrawn: boolean
  mine: boolean
  at: Instant
  unread: boolean
  /** (1.27.7) The patient a colleagues' thread is about, when the reader may open that record, else
   *  null; `lang`: the language of the patient's account, on a patient's row. */
  about?: PersonRef | null
  lang?: CoreLang | null
}
export interface ConversationListVM {
  list: 'all' | 'colleagues' | 'patients'
  items: ConversationVM[]
  /** Unread per filter; the sum equals the section's count. */
  unread: { colleagues: number; patients: number }
  /** Path of the next 50, or null. */
  earlier: string | null
  /** (1.27.7) For "today", "yesterday" and the time on each row. */
  today?: TehranDate
}
/** StaffMessagesVM: gains `conversations: ConversationListVM`; `patientReplies`, `threads` retired.
 *  StaffThreadVM: gains `conversations` and
 *  `patient: { person: PersonRef; messages: PatientMessageVM[]; earlier: string | null } | null`. */

/** AdminNewUserVM: `calendarsWithoutLogin` items gain `upcoming: number` (R56). */
/** PortalBookVM gains `whom: Whom`. */
/** PortalDetailsVM gains `eraseWaiting: boolean`; AdminRequestVM gains `erase: boolean`. */

export interface AdminEraseVM {
  chrome: PortalChromeVM
  patient: PatientRowVM
  /** `sealed`: the record holds medical content and the switch is off; else `all`. */
  scope: 'sealed' | 'all'
  goes: {
    fields: PortalFieldName[]
    upcoming: NextVisitVM[]
    requests: number
    /** (1.27.11) `opens`: the records a kept login still opens. (1.27.13, see the head) `own`: the record is the login's own, so its email and names go. */
    logins: { signIn: string; deleted: boolean; own?: boolean; opens?: LinkedRecordVM[] }[]
  }
  /** (1.27.13, `followUps` see the head) Check-ups and the next step (Q11 g). */
  stays: {
    visits: number
    notes: number
    messages: number
    payments: number
    pathway: number
    followUps?: number
  }
  /** Unlinked rows with the same phone or email, for the admin to tick; `value` is `booking:<id>` or `request:<id>`. */
  also: { value: string; name: NameVM; at: Instant; kind: 'booking' | 'request' }[]
  request: AdminRequestVM | null
  /** (1.27.11, see the head) Sent back hidden: a hash of what the page listed. */
  shown?: string
  form: FormState<'already' | 'changed'>
}
export interface AdminSealedVM {
  chrome: PortalChromeVM
  rows: (PersonRef & { sealedAt: Instant })[]
  page: number
  pages: number
}
export interface AdminSealedRecordVM {
  chrome: PortalChromeVM
  person: PersonRef
  father: string
  birth: TehranDate | null
  sex: '' | 'female' | 'male'
  sealedAt: Instant
  visits: VisitWithMoneyVM[]
  notes: EntryVM[]
  messages: PatientMessageVM[]
  staffMessages: StaffMessageVM[]
  pathway: PathwayEventVM[]
  /** (1.27.13, see the head) Check-ups and the next step, soonest first; `cleared`:
   *  replaced or done. */
  followUps?: {
    dueOn: TehranDate
    kind: 'post_op' | 'requested'
    /** (1.27.14) As FollowUpVM.interval: which check-up it is. */
    interval?: 'day_1' | 'week_1' | 'month_1' | 'month_3' | null
    note: string
    cleared: boolean
  }[]
  /** `portal.medical_records_may_be_deleted`. */
  mayDelete: boolean
  form: FormState<never>
}
/** PortalRenderer gains: account.profile(ProfileVM); staffPortal.home(StaffHomeVM);
 *  admin.profile(AdminProfileVM), admin.erase(AdminEraseVM), admin.sealed(AdminSealedVM),
 *  admin.sealedRecord(AdminSealedRecordVM). Renderer.ticket and visitIcs are unchanged in form. */

// (1.24.0) The look-up (cr-11-52, R106; rules Q15 to Q17). `StaffRole`, `PersonRef` as above.
export const SUGGEST = {
  minLetters: 2,
  minDigits: 4,
  max: 8,
  perMinute: 60,
  perHour: 600,
  waitMs: 250,
  giveUpMs: 3000,
  pauseSeconds: 60,
} as const
export const SEARCH_LIMIT = { perMinute: 30, perHour: 300 } as const
export type SuggestPlace = 'find' | 'visit' | 'check_in' | 'message' | 'merge'
/** All the page may show of a patient, here and in a PickVM. `birth` gives the Persian page its
 *  Jalali year (P16) and is never written into the answer whole. */
export interface PatientSuggestionVM extends PersonRef {
  birthYear: number | null
  birth: TehranDate | null
  /** The mobile's last four digits, else the landline's; '' without a phone. */
  telEnd: string
  verified: boolean
  possibleDuplicate: boolean
  archived: boolean
}
/** A patient login (`logins`) or any login (`users`). */
export interface LoginSuggestionVM {
  id: number
  name: string
  /** (1.27.17, Q25) As in UserRowVM. */
  typed?: string
  role: Role
  title: DoctorTitle | null
  signIn: string
  disabled: boolean
}
interface SuggestBase {
  lang: CoreLang
  state: 'results' | 'none' | 'paused'
  q: string
  more: boolean
}
export type SuggestVM =
  | (SuggestBase & {
      kind: 'patients'
      place: SuggestPlace
      items: PatientSuggestionVM[]
      /** What `none` offers. */ offer: 'create' | 'continue' | null
    })
  | (SuggestBase & { kind: 'logins' | 'users'; items: LoginSuggestionVM[] })
/** Q16: one field that takes a chosen person. `results` is null before a search. */
export interface PickVM<T> {
  q: string
  chosen: T | null
  results: T[] | null
  more: boolean
}
export interface StaffLinkLoginVM {
  chrome: PortalChromeVM
  patient: PersonRef
  login: PickVM<LoginSuggestionVM>
  form: FormState<'self_exists' | 'already_linked' | 'search_limited'>
}
export interface StaffNewMessageVM {
  chrome: PortalChromeVM
  staff: StaffRef[]
  patient: PickVM<PatientSuggestionVM>
  form: FormState<'search_limited'>
}
/** Added to `FieldErrorCode`: text typed and nobody chosen (Q16). */
export type PickErrorCode = 'choose'
/** StaffBookingFormVM gains `patient: PickVM<PatientSuggestionVM>`; AdminMergeVM gains
 *  `pick: { keep: PickVM<PatientSuggestionVM>; other: PickVM<PatientSuggestionVM> } | null` (the
 *  choose step). StaffFindVM, StaffLinkVM, StaffBookingFormVM, AdminActVM and AdminMergeVM: the
 *  problem `search_limited`. PatientRowVM gains `telEnd?: string`, set with `tel: null` on the rows of
 *  a plain search (StaffFindVM.patients, StaffLinkVM.results; Q17). */
/** Beside `nameKey`: the part of a shown name that the typed letters matched, as indexes into
 *  `name`, for the underline (design decision 32); null when the match is not in this name. */
export type MatchRange = (name: string, typed: string) => { start: number; end: number } | null
/** PortalRenderer.staffPortal gains: suggest(SuggestVM), a piece of HTML and not a document;
 *  linkLogin(StaffLinkLoginVM); newMessage(StaffNewMessageVM). */

// ---------- (cr-11, 1.25.0 to 1.27.0) The fourth corrections (openapi.yaml Q2, Q18 to Q24) ----------
// As above: fields added to an existing view model are optional, see the head.

/** Q2 in three parts. `X_cc` stands above. */
export type PhonePartName =
  'tel_country' | 'tel_was' | 'landline_country' | 'landline_was' | 'em_tel_country' | 'em_tel_was'
export type Cr11FieldName2 =
  PhonePartName | 'remember_country' | 'to_date' | 'stand' | 'doctors' | 'month' | 'slot' | Weekday // (1.27.0) the tick of a day on the hours form
/** `mismatch` (country and code disagree) on `X_cc`; the two others on `date` and `stand`. */
export type Cr11FieldErrorCode2 = 'mismatch' | 'works_that_day' | 'choose' | 'order' // (1.26.0) an end not after its start: `to`, `<day>_closes`
/** ISO 3166-1 alpha-2, or `other`. */
export type PhoneCountry = string
/** What a page needs to draw one phone field. `was` is the hidden `X_was`. */
export interface PhoneFieldVM {
  country: PhoneCountry
  cc: string
  number: string
  was: PhoneCountry
}
/** Q2 a to e. `named: false`: a code in use whose country the list does not name. */
export type PhoneResult =
  | { ok: true; e164: Phone; cc: string; country: PhoneCountry; named: boolean }
  | {
      ok: false
      on: 'country' | 'cc' | 'number'
      code: 'required' | 'invalid' | 'digits' | 'mismatch'
    }
export type ReadPhone = (sent: {
  country?: string
  cc?: string
  number: string
  was?: string
}) => PhoneResult

/** Q18. Pure: the Worker calls it, and BA-136 is its table test. */
export type RootLanguage = (from: {
  remembered: Lang | null
  country: string | null
  acceptLanguage: string | null
}) => Lang
/** Q19. `__Host-prefs`; either part may be missing, never both. */
export interface Prefs {
  lang: Lang | null
  country: string | null
}
export type ReadPrefs = (cookie: string | null) => Prefs
export type WritePrefs = (prefs: Prefs) => string | null
/** BookingPageVM, RequestFormVM (kind `call`), CheckVM (step `form`) and SignUpVM gain
 *  `phoneCountry: { country: PhoneCountry; remembered: boolean }`: what the phone field opens with
 *  and whether the tick is drawn on. */

/** Q20 (1.27.0). The rows of the list; the runtime constant `SWITCH_ROWS` (T153) is typed by these and is
 *  the one place that says which rows and languages exist. */
export type SwitchFeature = 'booking' | 'call' | 'abroad'
export type SwitchPlace = 'public' | 'portal'
export type SwitchRowKey = 'booking.public' | 'booking.portal' | 'call.public' | 'abroad.public'
export interface SwitchRow {
  key: SwitchRowKey
  feature: SwitchFeature
  place: SwitchPlace
  langs: readonly Lang[]
}
/** Letters of what is off in one language's public rows, in this order. Arabic and Tajik have no `c`. */
export type StateCode = 'b' | 'c' | 'a' | 'bc' | 'ba' | 'ca' | 'bca'
/** `unknown`: D1 could not be read; the page then says to call the office. */
export type SwitchState = 'on' | 'off' | 'unknown'
/** The state for the page's own language and place. Null: no such row there (`call` in Arabic and Tajik;
 *  `call` and `abroad` in the portal), so nothing is offered. (1.27.12) On the portal's booking page
 *  `call` is the state of the public pages' call requests: PortalBookVM. */
export interface SwitchesVM {
  booking: SwitchState
  call: SwitchState | null
  abroad: SwitchState | null
}
/** BookingPageVM, RequestFormVM (both kinds), PortalBookVM and PortalHomeVM gain `switches: SwitchesVM`; so
 *  do the pages that only point to a form or carry the public footer: TicketVM, RequestDoneVM, CheckVM,
 *  SignInVM, SignUpVM and ErrorVM (there never `unknown`; absent on a built error page, which offers
 *  nothing). While `booking` is not `on`, `weeks` is empty and `nextFree` null. BookingProblem,
 *  RequestFormVM's problem and PortalBookProblem gain `switched_off`. (1.27.2) PortalBookVM gains
 *  `hasBooked: boolean`: a linked record has an upcoming booked visit; the page while booking is off reads it. */
export type SwitchProblem = 'switched_off'
/** DayVM gains `closedBy?: 'office' | 'doctor'` (MK-93), set when `closed`; never the note or a reason. */
/** One row's change in one save; either list may be empty, never both. */
export interface SwitchChangeVM {
  row: SwitchRowKey
  off: Lang[]
  on: Lang[]
}
export interface SwitchRowVM {
  row: SwitchRowKey
  /** Every language of the row, in the order of `SWITCH_ROWS`. */
  langs: { lang: Lang; on: boolean }[]
  /** The row's last change, set while any of its languages is off (R26b, "since when and by whom"). */
  last: { at: Instant; by: AuthorVM } | null
}
export interface StaffSwitchesVM {
  chrome: PortalChromeVM
  rows: SwitchRowVM[]
  /** False for a doctor: no tick, button or form. */
  canChange: boolean
  /** The hidden `was` of the form with the ticks. */
  was: string
  /** With the notice `switches_saved`: what that save changed. */
  saved: SwitchChangeVM[] | null
  /** The newest 20, newest first. */
  history: (SwitchChangeVM & { at: Instant; by: AuthorVM })[]
  problem: 'unchanged' | 'not_saved' | null
}
export interface StaffSwitchConfirmVM {
  chrome: PortalChromeVM
  changes: SwitchChangeVM[]
  /** Everything goes off: its own heading and button. */
  all: boolean
  /** The languages on after the save: decides which sentence of the request page is previewed, and
   *  whether "it stays on in the other languages and places" is said. */
  after: Record<SwitchRowKey, Lang[]>
  /** The hidden `change`, the only thing the form sends beside `csrf` (1.27.1: for a row or everything,
   *  every language of it; `changes` above lists only what really changes). */
  change: string
}
/** StaffHomeVM and AdminHomeVM gain `services: { off: SwitchRowVM[]; allOff: boolean }` (`off`: the rows with
 *  something off; every staff role, MK-88), the card key `services` ((1.27.1) in words: everything on when `off` is empty, everything off when
 *  `allOff`, else some off; also while the admin acts as one of them; BA-106), and
 *  `mustChange: { count: number; first: TehranDate } | null` (null for a doctor, and at none). */

/** Q21. One calendar in the month view: the office, or a doctor. */
export type CalendarWho = 'office' | number
export interface DaySpanVM {
  from: Instant
  to: Instant
}
export interface WorkDayVM {
  date: TehranDate
  /** `none`: not in the weekly hours and not opened. A closure wins over an opening; (1.27.0) an
   *  opening stands in place of the weekly hours, so `hours` is never the two together. */
  state: 'open' | 'closed' | 'part_closed' | 'opened' | 'none'
  /** Whose closure it is; for a doctor's calendar an `office` one has no control there. */
  closedBy: 'office' | 'doctor' | null
  hours: DaySpanVM[]
  closedHours: DaySpanVM[]
  visits: number
  mustChange: number
  past: boolean
}
/** (1.26.0) One closed day. A run is one row of the page and one closure for each of its days. */
export interface ClosureDayVM {
  /** The closure of this day, for its own reopen control. */
  id: number
  date: TehranDate
  /** Without the closure there would be hours on this day (weekly or opened; for the office, of any
   *  doctor). web/ lists these days of a run; any other is reopened from the month, as `chosen`. */
  works: boolean
  mustChange: number
}
export interface ClosureRowVM {
  /** In order, one for a single day; `from` and `to` are the first and the last still closed. */
  days: ClosureDayVM[]
  doctor: StaffRef | null
  from: TehranDate
  to: TehranDate
  /** Null: whole days. */
  hours: DaySpanVM | null
  note: string
  canReopen: boolean
}
export interface OpeningRowVM {
  id: number
  doctor: StaffRef
  date: TehranDate
  hours: DaySpanVM
  note: string
  canDelete: boolean
}
/** The thirteen months staff may reach, this one and the twelve after it; `first` is the day used in the address or the submit value. */
export interface MonthVM {
  first: TehranDate
  current: boolean
}
export interface StaffDaysVM {
  chrome: PortalChromeVM
  who: CalendarWho
  /** `office` and every active doctor, for the select. */
  doctors: StaffRef[]
  canChange: boolean
  /** The day the form buttons act on. */
  chosen: TehranDate
  /** (1.27.10, see the head) As on the two day forms: a day past the last bookable one is
   *  no link. */
  today?: TehranDate
  days: WorkDayVM[]
  months: MonthVM[]
  previous: TehranDate | null
  next: TehranDate | null
  closures: ClosureRowVM[]
  openings: OpeningRowVM[]
  /** (1.26.0) The weekly hours of the doctor shown; null for the office. `canEdit`: the control that
   *  opens the hours page; never for doctor 1. */
  weekly: { doctor: StaffRef; hours: WeekHoursVM[]; slotMinutes: number; canEdit: boolean } | null
  /** (1.27.2, Q22) With the notice `day_reopened`: another closure still on that day (`doctor` null: the
   *  office; `hours` null: the whole day). Null: the day is open. */
  stillClosed: { doctor: StaffRef | null; hours: DaySpanVM | null } | null
  form: FormState<'has_visits'>
}
/** (1.26.0) A weekday's own hours, `HH:mm`. */
export interface WeekHoursVM {
  day: Weekday
  opens: string
  closes: string
}
/** (1.26.0, Q21, BA-157) The one hours form. `own`: the doctor's own page, else staff for that doctor. */
export interface StaffHoursVM {
  chrome: PortalChromeVM
  doctor: StaffRef
  own: boolean
  hours: WeekHoursVM[]
  slotMinutes: number
  form: FormState<never>
}
export interface StaffCloseVM {
  chrome: PortalChromeVM
  /** Empty for a doctor, who closes their own calendar only. */
  doctors: StaffRef[]
  own: StaffRef | null
  /** The booked visits inside what is typed; with any, `stand` is required and starts unanswered. */
  visits: { id: number; startsAt: Instant; name: NameVM; phone: PhoneVM | null; doctor: StaffRef }[]
  closures: ClosureRowVM[]
  /** (1.27.8, see the head) The lists of days start here. */
  today?: TehranDate
  form: FormState<never>
}
export interface StaffOpenVM {
  chrome: PortalChromeVM
  doctors: StaffRef[]
  own: StaffRef | null
  /** (1.27.8, see the head) The lists of days start here. */
  today?: TehranDate
  form: FormState<'office_closed' | 'closed' | 'has_visits'>
}
/** StaffClosuresVM and ClosureVM are replaced by StaffDaysVM; only the frozen Node server uses them. StaffDoctorsVM gains
 *  `ownId: number | null`: the row a doctor may edit; never doctor 1. (1.26.0) Its form is StaffHoursVM's
 *  page; the forms folded under the rows go. */

/** Q22. BookingRowVM, TicketVM and PortalVisitRowVM gain `mustChange: boolean`. BookingRowVM also
 *  gains `canMove: boolean`: (1.26.0) `booked`, not arrived, and the reader is the admin or an assistant. */
export interface StaffMoveVM {
  chrome: PortalChromeVM
  booking: BookingRowVM & BookingRowPortalFields
  doctors: StaffRef[]
  doctor: number
  months: MonthVM[]
  choices: DayVM[]
  /** (1.27.12) `moved`: the visit no longer has the time or the doctor the page showed. */
  form: FormState<'taken' | 'not_booked' | 'already' | 'moved'>
}

/** Q23. BookingRowPortalFields gains `match: MatchVM | null`: null when the visit is linked, not
 *  booked, or the reader is a doctor (web/ then says "not linked" for an unlinked one). */
export interface MatchVM {
  kind: 'likely' | 'possible' | 'none'
  /** All that agree on something, so it may exceed the three rows. */
  count: number
  rows: MatchRowVM[]
}
export interface MatchRowVM extends PersonRef {
  /** (1.27.9, see the head) The whole date, so that the page writes the year of its own
   *  calendar. */
  birth?: TehranDate | null
  birthYear: number | null
  same: ('number' | 'phone' | 'name')[]
  /** The typed number is this record's, and name and phone are both different. */
  conflict: boolean
  mark: 'unverified' | 'duplicate' | 'archived' | null
}
/** The question before a link is removed. */
export interface StaffUnlinkVM {
  chrome: PortalChromeVM
  booking: BookingRowVM & BookingRowPortalFields
  patient: PersonRef
}
/** (1.26.0) StaffLinkVM gains `current: PatientRowVM | null`, the record linked now; it is not in
 *  `likely` or `results`. There every row has the whole `tel` and its `email`, `results` included. */
/** (1.27.0, Q23) StaffDayVM gains `checkEmail: PersonRef | null`: after a link was changed or removed, the
 *  earlier record when its email equals the booking's; the page links to that record's details. */
/** StaffLinkVM.likely rows gain `same` and `kind`; StaffNewPatientVM gains `fromBooking:
 *  { age: number | null; numberHint: PatientNumber | null } | null` (BA-144). */

/** Q24. StaffBookingFormVM gains `months: MonthVM[]`; `choices` is the shown month's. */

/** Added to `PortalNotice`.  */
/** (1.26.0) `visit_unlinked` and `visit_relinked` in place of `unlinked`, which is the account link's.
 *  StaffDayVM gains `about: number | null`, the booking a notice speaks of: `visit_moved` and
 *  `visit_relinked` name the person, the time and the record from that row. */
export type Cr11Notice2 =
  | 'day_closed'
  | 'day_opened'
  | 'day_reopened'
  | 'opening_removed'
  | 'visit_moved'
  | 'visit_unlinked'
  | 'visit_relinked'
  | 'switches_saved' // (1.27.0) one word; StaffSwitchesVM.saved says what changed
/** Added to `PortalAction`. `calendar.hours` and `calendar.days` are `own` for a doctor. */
export type Cr11Action2 = 'calendar.days' | 'site.switches'
/** Renderer.staff gains days(StaffDaysVM), closeDay(StaffCloseVM), openDay(StaffOpenVM),
 *  unlink(StaffUnlinkVM), move(StaffMoveVM) and (1.26.0) hours(StaffHoursVM); `closures` is retired. PortalRenderer.staffPortal gains
 *  switches(StaffSwitchesVM) and (1.27.0) switchConfirm(StaffSwitchConfirmVM). */
/** BuildManifest gains `states: Record<Lang, StateCode[]>`, the states built for each language beside the
 *  normal one (the page of `path` in state `code` is `_state/<code><path>`, Q20), and `homes: Record<Lang, string>`, the files served at `/`. */

export type AnyCr11FieldName = Cr11FieldName | Cr11FieldName2
/** `PasswordErrorCode` is on `new` only; `Cr11FieldErrorCode2` repeats `mismatch` and `choose`. */
export type AnyCr11FieldErrorCode =
  NameErrorCode | PhoneErrorCode | PasswordErrorCode | PickErrorCode | Cr11FieldErrorCode2
export type AnyCr11Notice = Cr11Notice | Cr11Notice2

/** What StaffHomeVM and AdminHomeVM carry about the online services (Q20, R26b, MK-88). */
export interface HomeServicesVM {
  /** The rows with something off. */
  off: SwitchRowVM[]
  allOff: boolean
}
export interface MustChangeVM {
  count: number
  first: TehranDate
}
/** What a public phone field opens with (Q19), and whether the tick is drawn on. */
export interface PhoneOpensVM {
  country: PhoneCountry
  remembered: boolean
}

/** The renderer gains, beside `Renderer` and `PortalRenderer`. web/ exports every one from its
 *  first cr-11 cycle, as a placeholder page until the task that builds it (as cr-8-T6 did). */
export interface Cr11Renderer {
  account: { profile(vm: ProfileVM): string }
  staff: {
    days(vm: StaffDaysVM): string
    closeDay(vm: StaffCloseVM): string
    openDay(vm: StaffOpenVM): string
    unlink(vm: StaffUnlinkVM): string
    move(vm: StaffMoveVM): string
    hours(vm: StaffHoursVM): string
  }
  staffPortal: {
    home(vm: StaffHomeVM): string
    /** A piece of HTML, not a document (Q15). */
    suggest(vm: SuggestVM): string
    linkLogin(vm: StaffLinkLoginVM): string
    newMessage(vm: StaffNewMessageVM): string
    switches(vm: StaffSwitchesVM): string
    switchConfirm(vm: StaffSwitchConfirmVM): string
  }
  admin: {
    profile(vm: AdminProfileVM): string
    erase(vm: AdminEraseVM): string
    sealed(vm: AdminSealedVM): string
    sealedRecord(vm: AdminSealedRecordVM): string
  }
}
