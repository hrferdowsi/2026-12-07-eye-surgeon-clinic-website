// (cr-8) Test data for the portal (standards 13g, "Test data"). No real person: names are
// "نمونه" / "Sample", phones come from the unassigned-looking sets of data.ts, emails use the
// reserved domain example.com, national codes follow the 00123... pattern. The seed (cr-8-T13)
// writes `portalScenario` into local D1; web/ builds its gallery fixtures from the same people.
// Passwords are never here: the seed reads them from SEED_PASSWORD.
import type {
  AdminRequestKind,
  DoctorTitle,
  PathwayStage,
  PatientNumber,
  PayMethod,
  PaymentState,
  Relationship,
  Role,
  SurgeryHint,
  VisitStatus,
} from '../portal-types.js'
import type { Reason } from '../types.js'

/** Patient numbers (D38: 7 digits, first not 0); the alias is a merged record's old number. */
export const PATIENT_NUMBERS = {
  mother: '2000011',
  son: '2000012',
  guardianOnly: '2000013',
  ward: '2000014',
  adult: '2000015',
  archived: '2000016',
  duplicate: '2000017',
  mergedAlias: '2000018',
  /** The same as `mother`, in Persian digits and grouped 3+4 as web/ shows it (P17). */
  motherPersian: '۲۰۰ ۰۰۱۱',
} as const satisfies Record<string, string>

export const NATIONAL_CODES = {
  valid: '0012345679',
  valid2: '1234567891',
  /** The check digit is wrong (BA-51, `checksum`). */
  wrongCheck: '0012345670',
  /** Ten equal digits pass the arithmetic but are refused. */
  allSame: '1111111111',
} as const

export const PORTAL_EMAILS = {
  admin: 'admin@example.com',
  drFerdousi: 'doctor1@example.com',
  doctor2: 'doctor2@example.com',
  optometrist: 'optometrist@example.com',
  assistant: 'assistant@example.com',
  mother: 'mother@example.com',
  /** The mother's email in another case: sign-in ignores case (R55). */
  motherUpper: 'Mother@Example.COM',
} as const

/** Names with the spellings R61's loose match must join (Arabic yeh and kaf written as \u escapes, the R2 scan refuses the letters; half-space; case). */
export const PORTAL_NAMES = {
  mother: { first: 'مریم', last: 'نمونه‌زاده' },
  motherLoose: { first: '\u0645\u0631\u064A\u0645', last: 'نمونه زاده' },
  son: { first: 'علی', last: 'نمونه‌زاده' },
  guardian: { first: 'حسین', last: 'نمونه‌پور' },
  ward: { first: 'کیان', last: 'نمونه‌پور' },
  wardArabicLetters: { first: '\u0643\u064A\u0627\u0646', last: 'نمونه پور' },
  adult: { first: 'Sample', last: 'Adult' },
  adultUpper: { first: 'SAMPLE', last: 'adult' },
} as const

export type DayOffset = -1 | 0 | 30

export interface ScenarioLogin {
  key: string
  role: Role
  title: DoctorTitle | null
  name: { fa: string; en: string }
  /** Staff sign in by email; patients by number (or email when they have one). */
  email: string | null
  number: PatientNumber | null
  status: 'active' | 'must_change' | 'locked' | 'disabled'
  /** Staff with a calendar: the doctor row id it is linked to (doctor 1 is Dr Ferdousi, D39). */
  doctorId: number | null
}

export interface ScenarioPatient {
  key: string
  number: PatientNumber
  first: string
  last: string
  birth: string | null
  sex: '' | 'female' | 'male'
  tel: string | null
  email: string | null
  nid: string
  verified: boolean
  possibleDuplicate: boolean
  archived: boolean
  stage: PathwayStage
  allergy: boolean
}

export interface ScenarioLink {
  login: string
  patient: string
  relationship: Relationship
}

export interface ScenarioBooking {
  key: string
  doctorId: number
  patient: string | null
  day: DayOffset
  time: string
  status: VisitStatus
  reason: Reason
  bookedBy: 'guest' | 'portal' | 'staff'
  surgeryHint: SurgeryHint | null
  payment: { state: PaymentState; amount: number | null; method: PayMethod | null } | null
  fee: { kind: 'free' | 'adjust'; amount: number | null; percent: number | null } | null
}

export interface ScenarioNote {
  patient: string
  author: string
  kind: 'general' | 'private'
  heading: string
  text: string
  shared: boolean
}

export interface ScenarioMessage {
  patient: string | null
  author: string
  /** A staff login key, 'all', or 'patient' for the conversation with the patient. */
  to: string
  text: string
  isQuestion: boolean
}

export interface ScenarioRequest {
  kind: AdminRequestKind
  raisedBy: string
  patient: string | null
  otherPatient: string | null
  status: 'open' | 'done' | 'declined'
  reason: string
}

export interface ScenarioPathway {
  patient: string
  stage: PathwayStage
  by: string
}

export interface PortalScenario {
  logins: ScenarioLogin[]
  patients: ScenarioPatient[]
  links: ScenarioLink[]
  bookings: ScenarioBooking[]
  notes: ScenarioNote[]
  messages: ScenarioMessage[]
  requests: ScenarioRequest[]
  pathway: ScenarioPathway[]
  /** Calendars (doctor rows): doctor 1 is Dr Ferdousi; 3 is the optometrist (routine reason). */
  doctors: {
    id: number
    title: DoctorTitle
    name: { fa: string; en: string }
    login: string | null
  }[]
}

const staff = (
  key: string,
  role: Role,
  title: DoctorTitle | null,
  fa: string,
  en: string,
  email: string,
  doctorId: number | null,
): ScenarioLogin => ({
  key,
  role,
  title,
  name: { fa, en },
  email,
  number: null,
  status: 'active',
  doctorId,
})

const patient = (
  key: string,
  number: PatientNumber,
  name: { first: string; last: string },
  extra: Partial<ScenarioPatient> = {},
): ScenarioPatient => ({
  key,
  number,
  first: name.first,
  last: name.last,
  birth: null,
  sex: '',
  tel: null,
  email: null,
  nid: '',
  verified: false,
  possibleDuplicate: false,
  archived: false,
  stage: 'none',
  allergy: false,
  ...extra,
})

const booking = (
  key: string,
  day: DayOffset,
  time: string,
  status: VisitStatus,
  extra: Partial<ScenarioBooking> = {},
): ScenarioBooking => ({
  key,
  doctorId: 1,
  patient: null,
  day,
  time,
  status,
  reason: 'strabismus',
  bookedBy: 'guest',
  surgeryHint: null,
  payment: null,
  fee: null,
  ...extra,
})

/** Every role and title, a mother with a son, a guardian-only login, every visit status, every
 *  request kind and a pathway at each stage (cr-8-T1 acceptance criteria). */
export const portalScenario: PortalScenario = {
  doctors: [
    {
      id: 1,
      title: 'doctor',
      name: { fa: 'دکتر احمدعلی فردوسی', en: 'Dr Ahmadali Ferdousi' },
      login: 'drFerdousi',
    },
    { id: 2, title: 'doctor', name: { fa: 'دکتر نمونه', en: 'Dr Sample' }, login: 'doctor2' },
    {
      id: 3,
      title: 'optometrist',
      name: { fa: 'بینایی‌سنج نمونه', en: 'Sample Optometrist' },
      login: 'optometrist',
    },
  ],
  logins: [
    staff('admin', 'admin', null, 'مدیر نمونه', 'Sample Admin', PORTAL_EMAILS.admin, null),
    staff(
      'drFerdousi',
      'doctor',
      'doctor',
      'دکتر احمدعلی فردوسی',
      'Dr Ahmadali Ferdousi',
      PORTAL_EMAILS.drFerdousi,
      1,
    ),
    staff('doctor2', 'doctor', 'doctor', 'دکتر نمونه', 'Dr Sample', PORTAL_EMAILS.doctor2, 2),
    staff(
      'optometrist',
      'doctor',
      'optometrist',
      'بینایی‌سنج نمونه',
      'Sample Optometrist',
      PORTAL_EMAILS.optometrist,
      3,
    ),
    staff(
      'assistant',
      'assistant',
      null,
      'منشی نمونه',
      'Sample Assistant',
      PORTAL_EMAILS.assistant,
      null,
    ),
    {
      key: 'mother',
      role: 'patient',
      title: null,
      name: { fa: 'مریم نمونه‌زاده', en: 'Maryam Sample' },
      email: PORTAL_EMAILS.mother,
      number: PATIENT_NUMBERS.mother,
      status: 'active',
      doctorId: null,
    },
    {
      key: 'guardian',
      role: 'patient',
      title: null,
      name: { fa: 'حسین نمونه‌پور', en: 'Hossein Sample' },
      email: null,
      number: PATIENT_NUMBERS.guardianOnly,
      status: 'active',
      doctorId: null,
    },
    {
      key: 'adult',
      role: 'patient',
      title: null,
      name: { fa: 'نمونه بزرگسال', en: 'Sample Adult' },
      email: null,
      number: PATIENT_NUMBERS.adult,
      status: 'must_change',
      doctorId: null,
    },
  ],
  patients: [
    patient('mother', PATIENT_NUMBERS.mother, PORTAL_NAMES.mother, {
      birth: '1988-04-02',
      sex: 'female',
      tel: '+989120000011',
      email: PORTAL_EMAILS.mother,
      nid: NATIONAL_CODES.valid,
      verified: true,
      stage: 'surgery_booked',
      allergy: true,
    }),
    patient('son', PATIENT_NUMBERS.son, PORTAL_NAMES.son, {
      birth: '2018-09-10',
      sex: 'male',
      stage: 'operated',
    }),
    patient('ward', PATIENT_NUMBERS.ward, PORTAL_NAMES.ward, {
      birth: '2015-01-20',
      sex: 'male',
      stage: 'consultation',
    }),
    patient('adult', PATIENT_NUMBERS.adult, PORTAL_NAMES.adult, {
      tel: '+96890000011',
      nid: NATIONAL_CODES.valid2,
      stage: 'recommended',
    }),
    patient(
      'archived',
      PATIENT_NUMBERS.archived,
      { first: 'بایگانی', last: 'نمونه' },
      {
        tel: '+989120000013',
        archived: true,
        stage: 'follow_up_done',
      },
    ),
    patient('duplicate', PATIENT_NUMBERS.duplicate, PORTAL_NAMES.motherLoose, {
      tel: '+989120000011',
      possibleDuplicate: true,
    }),
  ],
  links: [
    { login: 'mother', patient: 'mother', relationship: 'self' },
    { login: 'mother', patient: 'son', relationship: 'mother' },
    { login: 'guardian', patient: 'ward', relationship: 'guardian' },
    { login: 'adult', patient: 'adult', relationship: 'self' },
  ],
  bookings: [
    booking('seenYesterday', -1, '16:00', 'seen', {
      patient: 'mother',
      bookedBy: 'portal',
      surgeryHint: 'yes',
      payment: { state: 'paid', amount: 1_500_000, method: 'card_machine' },
    }),
    booking('noShowYesterday', -1, '16:30', 'no_show', { patient: 'adult', reason: 'eyelids' }),
    booking('cancelledYesterday', -1, '17:00', 'cancelled', { reason: 'other' }),
    booking('bookedToday', 0, '16:00', 'booked', { surgeryHint: 'unsure' }),
    booking('arrivedToday', 0, '16:15', 'arrived', {
      patient: 'son',
      bookedBy: 'portal',
      reason: 'post-op',
    }),
    booking('inExamToday', 0, '16:30', 'in_exam', {
      patient: 'ward',
      bookedBy: 'staff',
      fee: { kind: 'adjust', amount: null, percent: 50 },
    }),
    booking('seenToday', 0, '16:45', 'seen', {
      patient: 'adult',
      payment: { state: 'part', amount: 500_000, method: 'cash' },
      fee: { kind: 'free', amount: null, percent: null },
    }),
    booking('routineToday', 0, '17:00', 'booked', { doctorId: 3, reason: 'routine' }),
    booking('secondDoctorToday', 0, '16:00', 'booked', { doctorId: 2, reason: 'orbit' }),
    booking('nextMonth', 30, '16:00', 'booked', { patient: 'mother', bookedBy: 'portal' }),
    booking('nextMonthSon', 30, '16:15', 'booked', { patient: 'son', bookedBy: 'portal' }),
  ],
  notes: [
    {
      patient: 'mother',
      author: 'drFerdousi',
      kind: 'general',
      heading: 'allergies',
      text: 'حساسیت نمونه به یک داروی قطره‌ای (دادهٔ آزمایشی).',
      shared: false,
    },
    {
      patient: 'mother',
      author: 'drFerdousi',
      kind: 'general',
      heading: 'visit',
      text: 'Sample plan: operation advised (test data).',
      shared: true,
    },
    {
      patient: 'mother',
      author: 'doctor2',
      kind: 'private',
      heading: '',
      text: 'Sample private note of the second doctor (test data).',
      shared: false,
    },
    {
      patient: 'son',
      author: 'assistant',
      kind: 'general',
      heading: 'history',
      text: 'یادداشت نمونهٔ منشی (دادهٔ آزمایشی).',
      shared: false,
    },
  ],
  messages: [
    {
      patient: 'mother',
      author: 'drFerdousi',
      to: 'assistant',
      text: 'Sample staff message about a record.',
      isQuestion: false,
    },
    {
      patient: null,
      author: 'assistant',
      to: 'all',
      text: 'پیام نمونه به همهٔ کارکنان.',
      isQuestion: false,
    },
    {
      patient: 'mother',
      author: 'drFerdousi',
      to: 'patient',
      text: 'Sample question to the patient?',
      isQuestion: true,
    },
    {
      patient: 'mother',
      author: 'mother',
      to: 'patient',
      text: 'پاسخ نمونهٔ بیمار.',
      isQuestion: false,
    },
  ],
  requests: [
    {
      kind: 'general',
      raisedBy: 'doctor2',
      patient: null,
      otherPatient: null,
      status: 'open',
      reason: 'Sample general request.',
    },
    {
      kind: 'archive',
      raisedBy: 'assistant',
      patient: 'archived',
      otherPatient: null,
      status: 'done',
      reason: 'Sample archive request.',
    },
    {
      kind: 'delete',
      raisedBy: 'assistant',
      patient: 'adult',
      otherPatient: null,
      status: 'declined',
      reason: 'Sample delete request.',
    },
    {
      kind: 'merge',
      raisedBy: 'assistant',
      patient: 'mother',
      otherPatient: 'duplicate',
      status: 'open',
      reason: 'Sample merge request.',
    },
    {
      kind: 'detail_change',
      raisedBy: 'mother',
      patient: 'mother',
      otherPatient: null,
      status: 'open',
      reason: '',
    },
  ],
  pathway: [
    { patient: 'ward', stage: 'consultation', by: 'drFerdousi' },
    { patient: 'adult', stage: 'recommended', by: 'drFerdousi' },
    { patient: 'mother', stage: 'surgery_booked', by: 'drFerdousi' },
    { patient: 'son', stage: 'operated', by: 'drFerdousi' },
    { patient: 'archived', stage: 'follow_up_done', by: 'drFerdousi' },
    { patient: 'duplicate', stage: 'none', by: 'admin' },
  ],
}
