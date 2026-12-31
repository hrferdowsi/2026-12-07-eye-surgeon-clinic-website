// (cr-8) The clinic portal: the view models and codes of contracts/shared-types.ts, block
// "(cr-8) The clinic portal" (openapi.yaml rules P1 to P17), copied unchanged by cr-8-T1.
// Owner: tech lead. Re-exported from the main entry and from `@clinic/shared/core`.
// (cr-11-T63, closed 2026-12-31) A field marked "see the head": it stays optional. The server
// leaves it out, and so do the frozen Node server and the gallery's fixtures, where its state does
// not apply; the page is then drawn without that part. What protects a write (`shown` of the erase
// page, `was` of a move) is required by the server, whatever the type says.
import type {
  AgreementVM,
  AnyCr11Notice,
  ConversationListVM,
  EmailProblem,
  HomeCardVM,
  HomeServicesVM,
  MatchRowVM,
  MatchVM,
  MustChangeVM,
  PatientSuggestionVM,
  PhoneOpensVM,
  PickVM,
  RecordEmailsVM,
  SwitchesVM,
  SwitchProblem,
  VisitActionsVM,
  Whom,
} from './cr11-types.js'
import type {
  AllLang,
  BookingRowVM,
  CoreLang,
  FieldError,
  FormState,
  FormValues,
  HeardFrom,
  Instant,
  Phone,
  Reason,
  Reference,
  SlotValue,
  TehranDate,
  Weekday,
  WeekVM,
} from './types.js'

export type Role = 'admin' | 'doctor' | 'assistant' | 'patient'
export type StaffRole = Exclude<Role, 'patient'>
export type DoctorTitle = 'doctor' | 'optometrist'
/** 7 Latin digits, first not 0 (D38). web/ shows it in the page's digits, grouped 3+4. */
export type PatientNumber = string
export type Relationship = 'self' | 'mother' | 'father' | 'guardian' | 'spouse' | 'child' | 'other'
/** R69's six words, from `booking.status` and `booking.visit_state` (D36). */
export type VisitStatus = 'booked' | 'arrived' | 'in_exam' | 'seen' | 'no_show' | 'cancelled'
export type PathwayStage =
  'none' | 'consultation' | 'recommended' | 'surgery_booked' | 'operated' | 'follow_up_done'
export type PaymentState = 'paid' | 'part' | 'unpaid'
export type PayMethod = 'cash' | 'card_machine' | 'card_to_card' | 'other'
export type SurgeryHint = 'yes' | 'no' | 'unsure'
export type Satisfaction = 'good' | 'could_be_better' | 'poor'
export type LoginStatus = 'active' | 'must_change' | 'locked' | 'disabled'
export type AdminRequestKind = 'general' | 'archive' | 'delete' | 'merge' | 'detail_change'
export type AdminRequestStatus = 'open' | 'done' | 'declined'

/** The permission table of business-plan.md section 4, F, one value per row and column.
 *  `access.ts` (backend) holds the table; every route in openapi.yaml names its `x-action`. */
export type PortalAction =
  | 'own.password'
  | 'portal.view'
  | 'portal.book'
  | 'portal.reply'
  | 'portal.change_request'
  | 'portal.add_person'
  | 'portal.satisfaction'
  | 'calendar.view'
  | 'calendar.hours'
  | 'patients.search'
  | 'patients.open'
  | 'patients.create'
  | 'patients.edit'
  | 'links.edit'
  | 'logins.issue_otp'
  | 'visits.check_in'
  | 'visits.state'
  | 'payments.record'
  | 'payments.fee'
  | 'notes.write'
  | 'notes.edit'
  | 'notes.share'
  | 'notes.versions'
  | 'talk.write'
  | 'talk.edit'
  | 'messages.read'
  | 'messages.send'
  | 'messages.edit'
  | 'pathway.set'
  | 'requests.view'
  | 'requests.raise'
  | 'requests.decide_change'
  | 'requests.decide'
  | 'admin.view'
  | 'admin.users'
  | 'admin.export'
  | 'admin.staff_logins'
  | 'admin.act'
  | 'admin.merge'
  | 'admin.archive'
  | 'admin.audit'
  | 'admin.figures'

/** cr-8 field names, added to `FieldName`. */
export type PortalFieldName =
  | 'pass'
  | 'current'
  | 'new'
  | 'again'
  | 'first'
  | 'last'
  | 'father'
  | 'nid'
  | 'passport'
  | 'nationality'
  | 'birth'
  | 'sex'
  | 'landline'
  | 'province'
  | 'city'
  | 'address'
  | 'postal'
  | 'em_name'
  | 'em_rel'
  | 'em_tel'
  | 'insurer'
  | 'insurance_no'
  | 'supp'
  | 'supp_no'
  | 'lang'
  | 'ref_name'
  | 'patient_no'
  | 'op'
  // (1.18.0, change request field-names-booking-edit) form.values keys of contract 1.17.0
  | 'booking'
  | 'edit'
  | 'who'
  | 'text'
  | 'heading'
  | 'question'
  | 'to'
  | 'paid'
  | 'amount'
  | 'pay_method'
  | 'receipt'
  | 'fee'
  | 'adj_amount'
  | 'adj_percent'
  | 'why'
  | 'stage'
  | 'place'
  | 'procedure'
  | 'kind'
  | 'patient'
  | 'other_patient'
  | 'reply'
  | 'decision'
  | 'role'
  | 'title'
  | 'name_fa'
  | 'name_en'
  | 'login'
  | 'guardian'
  | 'rel'
  | 'checked'
  | 'sure'
  | 'answer'
  | 'comment'
  | 'keep'
  | 'other'
  | 'hours'
  | 'slot_minutes'
  // (1.14.0, bugs cr-8-sit5-accessibility-1, -regression-3) the hours form's own fields, refilled
  // and named by their errors; `hours` is no longer sent as an error.
  | `${Weekday}_opens`
  | `${Weekday}_closes`
  // (cr-8 cycle 1, tech lead) the three-field dates (P16) and the other refilled fields of the
  // cr-8 forms that the list above missed:
  | 'birth_year'
  | 'birth_month'
  | 'birth_day'
  | 'year'
  | 'month'
  | 'day'
  | 'calendar'
  | 'anyway'
  | 'thread'
  | 'doctor'
  | 'request'
  | 'status'
  | 'follow_up'
  // (1.12.0, change request admin-filters) the admin's filters, refilled (AdminAuditVM.filter,
  // AdminUsersVM.filter):
  | 'action'
  | 'from_year'
  | 'from_month'
  | 'from_day'
  | 'to_year'
  | 'to_month'
  | 'to_day'
/** cr-8 codes, added to `FieldErrorCode`: `mismatch` (again), `weak` (new password equals the
 *  one-time password, sign-in number or email), `checksum` (national code), `taken` (email of
 *  another login). */
export type PortalFieldErrorCode = 'mismatch' | 'weak' | 'checksum' | 'taken'

/** One-shot notice after a successful POST (P12), shown with role="status". */
export type PortalNotice =
  | 'password_changed'
  | 'cancelled'
  | 'sent'
  | 'change_sent'
  | 'person_added'
  | 'booked'
  | 'thanks'
  | 'checked_in'
  | 'state_set'
  | 'payment_saved'
  | 'fee_saved'
  | 'saved'
  | 'verified'
  | 'linked'
  | 'unlinked'
  | 'request_sent'
  | 'decided'
  | 'merged'
  | 'archived'
  | 'restored'
  | 'deleted'
  | 'act_ended'
  | 'login_disabled'
  | 'login_enabled'
  | 'hours_saved'
  /** (1.20.0, bug cr-8-audience-2-p1-3) A login linked to a record from the record's links section (not the check-in `linked`). */
  | 'account_linked'

export interface PersonRef {
  id: number
  number: PatientNumber
  first: string
  last: string
  /** (cr-11, see the head) The English spelling, '' when not given. */
  firstEn?: string
  lastEn?: string
}
export interface StaffRef {
  id: number
  name: string
  role: StaffRole
  title: DoctorTitle | null
}
/** "[admin] as [user]" (R58): `actingAdmin` is set when an admin wrote it while acting. */
export interface AuthorVM {
  /** (1.20.0, bug cr-8-audience-2-p1-5) A patient's `name` is the person's name (first and last) of the login's self record, else of the record the line was written on when the login has no self record; never the sign-in number. */
  login: StaffRef | { id: number; patient: true; name: string }
  actingAdmin: StaffRef | null
}

/** The chrome of every portal page (DS-53, DS-59). */
export interface PortalChromeVM {
  lang: CoreLang
  /** The same page in the other language: the path only (P1). */
  otherLangPath: string
  /** Who is signed in, as the acted-as user while acting. A patient: the sign-in they used. */
  me: { role: Role; name: string; title: DoctorTitle | null; signIn: string }
  csrf: string
  /** Seconds of the idle limit for session.js (R55): 1800 or 7200. */
  idleSeconds: number
  /** The admin's banner; null when not acting. On every page while set (DS-59). */
  acting: { admin: string; as: string; role: Role; minutesLeft: number } | null
  /** `portal.test_notice` (R90). */
  testNotice: boolean
  notice: PortalNotice | AnyCr11Notice | null
  /** Staff only: counts beside the section names (DS-76), and the open request count for the admin. (1.20.0, bug cr-8-audience-1-p1-6) `adminRequests` counts open requests other than detail changes for the admin only, 0 for every other role (a request waiting for the admin is not new to its sender). The Requests section's count is `callRequests + changeRequests + adminRequests`, and each sub-tab shows its own part, so the parts add up. */
  counts: {
    unread: number
    changeRequests: number
    adminRequests: number
    followUpsDue: number
    /** (cr-8 cycle 2) New and waiting call requests. Optional until cr-8-T12 and cr-8-T14 both fill and show it. */
    callRequests?: number
  } | null
  /** (1.20.0, cr-9-7, bug cr-8-sit9-mobile-4 item 3, DS-89) Patient only: questions from any staff member waiting on the open record (R77, BA-70: one reply from any login linked to the record answers every question waiting before it), for a count on the record tab on every patient page. Absent or 0 for staff. */
  questionsWaiting?: number
  /** Staff only: the cr-7 daily ceilings. */
  bookingsPaused: boolean
  requestsPaused: boolean
}

/** `expired` (cr-8 cycle 2): sign-in with a one-time password past its 7 days or already spent (state A4). */
export type AccountProblem = 'wrong' | 'locked' | 'ended' | 'failed' | 'token_reused' | 'expired'
export interface SignInVM {
  lang: CoreLang
  testNotice: boolean
  problem: AccountProblem | null
  user: string
  /** (cr-11, see the head) Q6 and Q20. */
  remembered?: PatientNumber | null
  switches?: SwitchesVM
}
export interface SignUpVM {
  lang: CoreLang
  testNotice: boolean
  form: FormState<'failed' | 'token_reused'>
  /** (cr-11, see the head) Q19 and Q20. */
  phoneCountry?: PhoneOpensVM
  switches?: SwitchesVM
}
/** A once-only page (P12). `kind` decides the words: sign-up, desk (new login at check-in or on
 *  a record), reset (staff-issued), staff (new staff login), own (R66). */
export interface OneTimePasswordVM {
  chrome: PortalChromeVM | null
  lang: CoreLang
  kind: 'signup' | 'desk' | 'reset' | 'staff' | 'own'
  /** The sign-in: a patient number, or a staff email. */
  signIn: string
  /** 10 characters; web/ shows it in two groups of five, left to right (DS-57). */
  password: string
  expiresAt: Instant
  /** Staff pages: the record or account to go back to. */
  back: string | null
  /** (1.27.14, bug cr-11-sit7-functional-2-02) Kind `staff`, and `reset` of a staff login: whose it
   *  is, for the page's `h1`; never on the printed slip. Absent for a patient. */
  owner?: string
}
export interface PasswordVM {
  chrome: PortalChromeVM
  first: boolean
  staff: boolean
  form: FormState<'locked'>
  /** (cr-11, see the head) Q8. */
  askAgreement?: boolean
}

// ---------- Patient portal ----------

export interface PersonCardVM extends PersonRef {
  relationship: Relationship
  open: boolean
  verified: boolean
}
export interface PortalBaseVM {
  chrome: PortalChromeVM
  /** "People on this account" (DS-65): every linked, not archived record. */
  people: PersonCardVM[]
  open: PersonCardVM | null
}
export interface PortalVisitRowVM {
  bookingId: number
  startsAt: Instant
  endsAt: Instant
  doctor: StaffRef
  reason: Reason
  /** Upcoming: booked; past: arrived, in_exam or seen only (DS-87). */
  status: VisitStatus
  /** False within 2 hours of the start (R72). */
  cancellable: boolean
  /** (cr-11, see the head) Q22. */
  mustChange?: boolean
}
export interface PortalHomeVM extends PortalBaseVM {
  /** (cr-8 cycle 2) Every record on the account is archived (state A10, R64); `people: []` alone also means "none linked yet". Optional until cr-8-T23 and cr-8-T27. */
  allArchived?: boolean
  next: PortalVisitRowVM | null
  questionsWaiting: number
  /** (1.20.0, cr-9-7, bug cr-8-sit9-mobile-4 item 3, DS-89) The oldest question from any staff member waiting on the open record (same rule as `questionsWaiting`; BA-89 limits where its text may appear), to quote on the home card. null when none. */
  question?: { text: string; author: StaffRef; askedAt: Instant } | null
  /** R95: the open follow-up's due date, and the stage line key while a stage has one. */
  nextStep: {
    dueOn: TehranDate | null
    note: string
    stage: PathwayStage
    surgery: { date: TehranDate; place: string } | null
  } | null
  /** R96: a seen visit within 14 days and not answered. */
  satisfaction: { bookingId: number; startsAt: Instant; doctor: StaffRef } | null
  /** (1.15.0, DS-82, bug cr-8-sit7-functional-5) The newest note shared with this person (R78). */
  latestShared?: { heading: string; author: StaffRef; sharedAt: Instant } | null
  /** (cr-11, see the head) Q9 and Q20. */
  cards?: HomeCardVM[]
  switches?: SwitchesVM
}
export interface PortalVisitsVM extends PortalBaseVM {
  /** (1.27.10, see the head) Q20: while booking is off the page gives the number. */
  switches?: SwitchesVM
  upcoming: PortalVisitRowVM[]
  past: PortalVisitRowVM[]
}
export interface PortalCancelVM extends PortalBaseVM {
  visit: PortalVisitRowVM
  problem: 'too_late' | null
}
export interface PatientMessageVM {
  id: number
  at: Instant
  /** A patient-side author is shown as "you" when it is the session's login. */
  author: AuthorVM
  fromPatient: boolean
  mine: boolean
  isQuestion: boolean
  answered: boolean
  text: string
  edited: boolean
  withdrawn: boolean
}
export interface SharedNoteVM {
  id: number
  at: Instant
  sharedAt: Instant
  author: StaffRef
  heading: string
  text: string
}
export interface PortalRecordVM extends PortalBaseVM {
  messages: PatientMessageVM[]
  shared: SharedNoteVM[]
  /** (1.27.9) `other_record`: another record was opened meanwhile; `values.text` is what was typed. */
  form: FormState<'other_record'>
}
/** R60's details as stored, for display and for the change form; dates as TehranDate. */
export interface RecordDetailsVM {
  first: string
  last: string
  father: string
  nid: string
  passport: string
  nationality: string
  birth: TehranDate | null
  sex: '' | 'female' | 'male'
  tel: Phone | null
  landline: Phone | null
  email: string
  province: string
  city: string
  address: string
  postal: string
  emName: string
  emRel: string
  emTel: Phone | null
  insurer: string
  insuranceNo: string
  supp: string
  suppNo: string
  lang: '' | AllLang
  source: HeardFrom | null
  refName: string
  /** (cr-11, see the head) `emName` is retired by `emFirst` and `emLast`. */
  firstEn?: string
  lastEn?: string
  nameCheck?: boolean
  emFirst?: string
  emLast?: string
  telCc?: string
  landlineCc?: string
  emTelCc?: string
  agreement?: AgreementVM | null
}
export interface ChangeRowVM {
  field: PortalFieldName
  old: string
  new: string
}
export interface PortalDetailsVM extends PortalBaseVM {
  details: RecordDetailsVM
  /** The open change request, if any: its rows mark the lines (DS-78). */
  waiting: { at: Instant; rows: ChangeRowVM[] } | null
  /** The last declined one, with the office's reason, until a new one is sent. */
  declined: { at: Instant; reply: string } | null
  /** (cr-11, see the head) R103. */
  eraseWaiting?: boolean
  /** (1.27.8, see the head) R103: the last declined erase request, with the office's reason,
   *  until a new one is sent. */
  eraseDeclined?: { at: Instant; reply: string } | null
  /** (1.27.10) 409 of the erase request: another record was opened meanwhile, nothing was sent. */
  problem?: 'other_record' | null
}
export interface PortalChangeVM extends PortalBaseVM {
  details: RecordDetailsVM
  form: FormState<'nothing_changed' | 'already_waiting' | 'other_record'>
}
export interface PortalAddPersonVM extends PortalBaseVM {
  /** (1.14.0, bug cr-8-sit5-pen-01) `failed`: the per-client limit (429). */
  form: FormState<'self_exists' | 'token_reused' | 'failed'>
}
export type PortalBookProblem =
  | 'taken'
  | 'phone_limit'
  | 'routine'
  | 'routine_by_phone'
  | 'no_times'
  | 'token_reused'
  /** (1.14.0, bug cr-8-sit5-pen-01) the per-client limit or the daily web-booking ceiling: 429. */
  | 'failed'
  | SwitchProblem
export interface PortalBookVM extends PortalBaseVM {
  step: 'who' | 'time'
  form: FormState<PortalBookProblem>
  /** Step 2: the routed doctor and its free times (45 days), as the public page's weeks. */
  doctor: StaffRef | null
  weeks: WeekVM[]
  /** Two or more people: the nearest adjacent free times of one doctor (DS-66, BA-59). */
  pairs: { slots: SlotValue[]; startsAt: Instant }[]
  /** `phone_limit`: whose limit was reached. */
  limited: PersonRef | null
  /** (cr-11, see the head) `hasBooked`: a linked record has an upcoming booked visit (Q20). */
  whom?: Whom
  switches?: SwitchesVM
  hasBooked?: boolean
}
export interface PortalBookDoneVM extends PortalBaseVM {
  visits: {
    person: PersonRef
    startsAt: Instant
    endsAt: Instant
    doctor: StaffRef
    reference: Reference
    /** (1.27.10, see the head) As TicketVM: the office closed the day meanwhile (Q22). */
    mustChange?: boolean
  }[]
}

// ---------- Staff pages ----------

export interface PatientMarksVM {
  verified: boolean
  possibleDuplicate: boolean
  archived: boolean
  stage: PathwayStage
  allergy: boolean
}
export interface PatientRowVM extends PersonRef, PatientMarksVM {
  birthYear: number | null
  /** (1.10.0, change request patient-row-birth-date) The birth date, so a Persian page shows the
   *  Jalali year and an English page the Gregorian one (P16); `birthYear` stays. */
  birth?: TehranDate | null
  tel: Phone | null
  /** What matched (similar page, link page): R61. */
  matched: ('tel' | 'landline' | 'email' | 'nid' | 'passport' | 'name' | 'number_hint')[]
  /** (cr-11, see the head) `email`: StaffSimilarVM and StaffLinkVM only (R105). `telEnd`: with `tel: null` on the
   *  rows of a plain search (Q17). */
  email?: string
  telEnd?: string
}
/** (cr-8) BookingRowVM gains these fields (the cr-7 fields stay). */
export interface BookingRowPortalFields {
  doctor: StaffRef
  patient: PatientRowVM | null
  visitStatus: VisitStatus
  arrivedAt: Instant | null
  patientNumberHint: PatientNumber | null
  surgeryHint: SurgeryHint | null
  referralName: string
  payment: { state: PaymentState; amount: number | null } | null
  /** (1.15.0, change request row-fee-reason) `why` and `by` as on the record's visits; optional. */
  fee: {
    kind: 'free' | 'adjust'
    amount: number | null
    percent: number | null
    why?: string
    by?: AuthorVM
  } | null
  bookedBy: 'guest' | 'portal' | 'staff'
  /** (cr-11, see the head) R100, and Q23 (`match`: null when linked, not booked, or for a doctor). */
  nextStep?: VisitActionsVM['nextStep']
  marks?: VisitActionsVM['marks']
  match?: MatchVM | null
}
export interface StaffLinkVM {
  chrome: PortalChromeVM
  booking: BookingRowVM & BookingRowPortalFields
  /** (cr-11, Q23) `same` and `kind` are optional, see the head. */
  likely: (PatientRowVM & { same?: MatchRowVM['same']; kind?: 'likely' | 'possible' })[]
  results: PatientRowVM[] | null
  /** (1.14.0, bug cr-8-sit5-functional-1, R70) True when the booking is on today's Tehran date:
   *  linking also checks in. False before (or after) its day: linking only links, the visit stays
   *  booked. Absent is read as true. */
  arrives?: boolean
  /** (cr-11, see the head) Q23: the record linked now; not in `likely` or `results`. */
  current?: (PatientRowVM & { /** (1.27.10) As in `likely`. */ same?: MatchRowVM['same'] }) | null
  /** (1.27.8) `seen`: the visit is over, its link no longer changes (Q23). */
  form: FormState<'already_linked' | 'not_booked' | 'search_limited' | 'seen'>
}
export interface StaffNewPatientVM {
  chrome: PortalChromeVM
  /** Set when creating at check-in (R70): the form is prefilled from it. */
  booking: (BookingRowVM & BookingRowPortalFields) | null
  insurers: { basic: string[]; supplementary: string[] }
  provinces: string[]
  /** (cr-11, see the head) BA-144. */
  fromBooking?: { age: number | null; numberHint: PatientNumber | null } | null
  form: FormState<'token_reused'>
}
export interface StaffSimilarVM {
  chrome: PortalChromeVM
  similar: PatientRowVM[]
  form: FormState<never>
  bookingId: number | null
  /** (1.27.8, see the head) As StaffLinkVM: linking also checks in. */
  arrives?: boolean
}

export interface EntryVM {
  id: number
  at: Instant
  author: AuthorVM
  heading: string
  text: string
  edited: boolean
  withdrawn: boolean
  /** Shared with the patient (general notes only, R78). */
  shared: boolean
  /** Controls the session may use (R75, R78): web shows only these. */
  can: { edit: boolean; withdraw: boolean; share: boolean; versions: boolean }
}
export interface StaffMessageVM {
  id: number
  threadId: number
  at: Instant
  author: AuthorVM
  /** null: all staff. */
  to: StaffRef | null
  patient: PersonRef | null
  text: string
  edited: boolean
  withdrawn: boolean
  unread: boolean
  can: { edit: boolean; withdraw: boolean; versions: boolean }
}
export interface VisitWithMoneyVM {
  booking: BookingRowVM & BookingRowPortalFields
  payment: {
    state: PaymentState
    amount: number | null
    method: PayMethod | null
    receipt: string
    note: string
    at: Instant
    by: AuthorVM
    corrected: boolean
  } | null
  fee: {
    kind: 'free' | 'adjust'
    amount: number | null
    percent: number | null
    why: string
    by: AuthorVM
  } | null
  can: { payment: boolean; fee: boolean; state: boolean }
}
export interface PathwayEventVM {
  stage: PathwayStage
  at: Instant
  by: AuthorVM
  surgeryDate: TehranDate | null
  place: string | null
  procedure: string
}
export interface FollowUpVM {
  id: number
  kind: 'post_op' | 'requested'
  dueOn: TehranDate
  note: string
  booking: { id: number; startsAt: Instant } | null
  /** (1.20.0, bug cr-8-sit10-mobile-7, DS-90) `post_op`: which check-up it is, from its due date counted from the operation's date: `day_1`, `week_1`, `month_1`, `month_3`, or null when the date fits none of the four; `requested`: null. `operatedOn`: the operation's date it is counted from (`post_op`), else null. */
  interval?: 'day_1' | 'week_1' | 'month_1' | 'month_3' | null
  operatedOn?: TehranDate | null
}
export interface LinkVM {
  login: { id: number; signIn: string; email: string; status: LoginStatus }
  relationship: Relationship
  canIssuePassword: boolean
}
export type RecordSection =
  | {
      section: 'details'
      details: RecordDetailsVM
      /** (1.16.0, change request admin-delete-tombstone) the admin's 409 `already` or `not_empty`. */
      form: FormState<'already' | 'not_empty' | EmailProblem>
      /** (cr-11, see the head) Q13. */
      emails?: RecordEmailsVM
      canEdit: boolean
      insurers: { basic: string[]; supplementary: string[] }
      provinces: string[]
    }
  // (1.13.0, change requests payment-not-checked-in, note-409-problem) the 409 problems.
  | { section: 'visits'; visits: VisitWithMoneyVM[]; form: FormState<'not_checked_in'> }
  | { section: 'care'; entries: EntryVM[]; headings: string[]; form: FormState<'withdrawn'> }
  | { section: 'private'; entries: EntryVM[]; form: FormState<'withdrawn'> }
  | { section: 'messages'; messages: StaffMessageVM[]; staff: StaffRef[]; form: FormState<never> }
  | {
      section: 'talk'
      messages: PatientMessageVM[]
      shared: SharedNoteVM[]
      form: FormState<never>
      /** (1.20.0, D43, bug cr-8-performance-p1-1) At most 50 lines. `earlier`: the id of the oldest line shown when older lines exist (link to GET .../talk/before/{earlier}/), else null. `older`: true on a page reached by that link. Optional on older answers. */
      earlier?: number | null
      older?: boolean
    }
  | {
      section: 'path'
      events: PathwayEventVM[]
      followUps: FollowUpVM[]
      hospitals: string[]
      canSet: boolean
      form: FormState<never>
    }
  | {
      section: 'links'
      links: LinkVM[]
      canEdit: boolean
      canGiveOwnLogin: boolean
      form: FormState<'self_exists' | 'already_linked' | 'token_reused'>
    }
export interface StaffRecordVM {
  chrome: PortalChromeVM
  /** The head on every section (DS-63). */
  patient: PatientRowVM & { age: number | null; mergedNumbers: PatientNumber[] }
  /** Sections the role may open, in order (DS-60). */
  sections: RecordSection['section'][]
  body: RecordSection
  /** Admin controls (archive, restore, delete, merge) shown when true. */
  admin: boolean
  /** (1.16.0, change request record-section-counts; DS-76) counts beside the section names: `talk`,
   *  the patient's replies on this record not yet read by staff; `messages`, the staff messages on
   *  this record unread by the session. A section left out, or 0, shows none. */
  counts?: Partial<Record<RecordSection['section'], number>>
}
export interface StaffVersionsVM {
  chrome: PortalChromeVM
  kind: 'note' | 'staff_message' | 'patient_message' | 'payment'
  versions: { version: number; at: Instant; editor: AuthorVM; text: string }[]
  back: string
}
export interface StaffMessagesVM {
  chrome: PortalChromeVM
  patientReplies: (PatientMessageVM & { patient: PersonRef })[]
  threads: StaffMessageVM[]
  /** (cr-11, see the head) It retires the two lists above. */
  conversations?: ConversationListVM
  staff: StaffRef[]
  form: FormState<never>
}
export interface StaffThreadVM {
  chrome: PortalChromeVM
  messages: StaffMessageVM[]
  /** (cr-11, see the head) R102. */
  conversations?: ConversationListVM
  patient?: { person: PersonRef; messages: PatientMessageVM[]; earlier: string | null } | null
  form: FormState<never>
}
export interface StaffFollowUpsVM {
  chrome: PortalChromeVM
  /** (1.20.0, DS-90, MK-50) Today's Tehran date, so web can tell whether an operation's year differs from the current year without reading a clock. Optional on older answers. */
  today?: TehranDate
  items: (FollowUpVM & { patient: PatientRowVM; doctor: StaffRef })[]
}
export interface StaffDoctorsVM {
  chrome: PortalChromeVM
  doctors: {
    doctor: StaffRef
    active: boolean
    configured: boolean
    hours: { day: Weekday; opens: string; closes: string }[]
    slotMinutes: number
  }[]
  /** (cr-11, see the head) The row a doctor may edit; never doctor 1. */
  ownId?: number | null
  /** (1.27.11) With the notice `hours_saved`: whose weekly hours. */
  saved?: StaffRef | null
  form: FormState<never>
}
export interface AdminRequestVM {
  id: number
  kind: AdminRequestKind
  status: AdminRequestStatus
  raisedBy: AuthorVM
  at: Instant
  patient: PersonRef | null
  otherPatient: PersonRef | null
  reason: string
  rows: ChangeRowVM[]
  reply: string
  history: { at: Instant; by: AuthorVM; event: 'raised' | 'done' | 'declined' }[]
  can: { decide: boolean }
  /** (cr-11, see the head) A patient's request to erase the record. */
  erase?: boolean
}
export interface StaffAdminRequestsVM {
  chrome: PortalChromeVM
  items: AdminRequestVM[]
  filter: { kind: string; status: string; raisedBy: string }
  form: FormState<'closed' | 'stale'>
  /** (1.20.0, bug cr-8-audience-1-p2-2) On a refused raise form that named a record (`form.values.patient`): that record, so the form says whom it is about. Else null or absent. */
  subject?: PatientRowVM | null
}

// ---------- Admin ----------

export interface AdminHomeVM {
  chrome: PortalChromeVM
  openRequests: AdminRequestVM[]
  counts: Record<Role, number>
  /** (cr-11, see the head) Q9, Q20 and Q22; `openRequests` is retired. */
  cards?: HomeCardVM[]
  services?: HomeServicesVM
  mustChange?: MustChangeVM | null
  /** (1.27.6) As on StaffHomeVM: today's visits in the office, and today's date. */
  inOffice?: number
  today?: TehranDate
}
export interface LinkedRecordVM {
  id: number
  number: PatientNumber
  first: string
  last: string
  /** (1.27.17, Q25) As in PersonRef. */
  firstEn?: string
  lastEn?: string
  relationship: Relationship
}
export interface UserRowVM {
  id: number
  /** (1.27.17, Q25) In the page's language. */
  name: string
  /** (1.27.17, Q25) A patient's name as typed when `name` is the English spelling; else ''. */
  typed?: string
  role: Role
  title: DoctorTitle | null
  signIn: string
  email: string
  status: LoginStatus
  linked: PatientNumber[]
  /** (1.27.9, see the head) The same records by name, each a link to the record. */
  linkedRecords?: LinkedRecordVM[]
  createdAt: Instant
  lastSignInAt: Instant | null
}
export interface AdminUsersVM {
  chrome: PortalChromeVM
  rows: UserRowVM[]
  page: number
  pages: number
  total: number
  filter: FormValues
  /** (1.13.0, change request admin-filter-errors) The filter's field errors on its 422; absent or
   *  [] otherwise. Optional, as every cr-8 addition, until the backend sets it. */
  errors?: FieldError[]
  /** (1.18.0, bugs cr-8-sit10-accessibility-1, -mobile-3) The 409 `self` / `last_admin` of a
   *  users op (`problem`), and the 422 of a new password sent from the users table
   *  (`values.login`, `errors`). Absent until the backend sets it. */
  form?: FormState<'self' | 'last_admin'>
  /** (1.27.10, bug cr-11-sit3-functional-3-01, see the head) P12: the one-use `form_token`
   *  of the "new password" forms; `reused`: the login whose form was already used (409). */
  issue?: { token: string; reused: number | null }
}
export interface AdminNewUserVM {
  chrome: PortalChromeVM
  /** (cr-11, R56) `upcoming` is optional, see the head. */
  calendarsWithoutLogin: (StaffRef & { upcoming?: number })[]
  form: FormState<'email_taken' | 'token_reused'>
}
export interface AdminActVM {
  chrome: PortalChromeVM
  users: UserRowVM[]
  /** (cr-11, see the head) `users` is empty until a search. */
  searched?: boolean
  /** (1.27.17) More than the 50 rows match. */
  more?: boolean
  form: FormState<'admin' | 'disabled' | 'search_limited'>
}
export interface AdminMergeVM {
  chrome: PortalChromeVM
  step: 'choose' | 'compare'
  keep: (PatientRowVM & { details: RecordDetailsVM }) | null
  other: (PatientRowVM & { details: RecordDetailsVM }) | null
  differing: PortalFieldName[]
  moves: { visits: number; notes: number; messages: number; payments: number; links: number }
  /** (cr-11, see the head) Q16, the choose step. */
  pick?: { keep: PickVM<PatientSuggestionVM>; other: PickVM<PatientSuggestionVM> } | null
  form: FormState<'same' | 'merged' | 'search_limited'>
}
export interface AuditRowVM {
  at: Instant
  actor: StaffRef | { id: number; patient: true; name: string } | null
  actingAdmin: StaffRef | null
  action: string
  patient: PatientNumber | null
  targetLogin: string | null
  fields: string[]
  /** (1.10.0, change request act-reason-audit) The admin's reason on an `act_start` line (R58,
   *  BA-48); null on every other line. */
  reason?: string | null
}
export interface AdminAuditVM {
  chrome: PortalChromeVM
  rows: AuditRowVM[]
  page: number
  pages: number
  filter: FormValues
  /** (1.13.0) As AdminUsersVM.errors. */
  errors?: FieldError[]
  /** (1.27.7) The doctors named by `doctor=<id>` in the page's rows. */
  doctors?: StaffRef[]
}
export interface AdminFiguresVM {
  chrome: PortalChromeVM
  /** (1.17.0, change request figures-form) The period form as sent and its errors, as on
   *  AdminAuditVM; on the GET and a 200, `filter` holds the period shown and `errors` is empty. */
  filter?: FormValues
  errors?: FieldError[]
  from: TehranDate
  to: TehranDate
  doctor: StaffRef | null
  doctors: StaffRef[]
  /** R85 (should). */
  byStatus: { doctor: StaffRef; booked: number; seen: number; noShow: number; cancelled: number }[]
  newPatients: number
  paymentsByDay: { date: TehranDate; total: number; count: number }[]
  paymentsByMethod: Record<PayMethod, number>
  free: number
  adjusted: number
  /** R97 (should); marketing's K9 to K16. */
  success: {
    seenSurgical: number
    seenRoutine: number
    reachedRecommended: number
    reachedBooked: number
    bookedBySource: { source: HeardFrom | 'none'; referrer: string; count: number }[]
    followUpsDue: number
    followUpsBooked: number
    satisfaction: Record<Satisfaction, number>
    comments: { at: Instant; doctor: StaffRef; answer: Satisfaction; comment: string }[]
    minutesArrivedToExam: number | null
  }
}

/** (cr-8) The renderer gains, beside `staff`: */
export interface PortalRenderer {
  account: {
    signIn(vm: SignInVM): string
    signUp(vm: SignUpVM): string
    oneTimePassword(vm: OneTimePasswordVM): string
    password(vm: PasswordVM): string
  }
  portal: {
    home(vm: PortalHomeVM): string
    visits(vm: PortalVisitsVM): string
    cancel(vm: PortalCancelVM): string
    record(vm: PortalRecordVM): string
    details(vm: PortalDetailsVM): string
    change(vm: PortalChangeVM): string
    addPerson(vm: PortalAddPersonVM): string
    book(vm: PortalBookVM): string
    bookDone(vm: PortalBookDoneVM): string
  }
  /** Added to `staff` (whose cr-7 functions now take PortalChromeVM and render fa or en). */
  staffPortal: {
    link(vm: StaffLinkVM): string
    newPatient(vm: StaffNewPatientVM): string
    similar(vm: StaffSimilarVM): string
    oneTimePassword(vm: OneTimePasswordVM): string
    record(vm: StaffRecordVM): string
    versions(vm: StaffVersionsVM): string
    messages(vm: StaffMessagesVM): string
    thread(vm: StaffThreadVM): string
    followUps(vm: StaffFollowUpsVM): string
    doctors(vm: StaffDoctorsVM): string
    adminRequests(vm: StaffAdminRequestsVM): string
    changeRequests(vm: StaffAdminRequestsVM): string
  }
  admin: {
    home(vm: AdminHomeVM): string
    users(vm: AdminUsersVM): string
    newUser(vm: AdminNewUserVM): string
    act(vm: AdminActVM): string
    merge(vm: AdminMergeVM): string
    audit(vm: AdminAuditVM): string
    figures(vm: AdminFiguresVM): string
  }
}
