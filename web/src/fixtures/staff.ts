// The staff gallery (W9; standards section 8, S4): one typed view model per staff view and state
// the design draws (mockups/staff.fa.html, design-spec F8 "States"). With the cr-7 chrome each is
// Persian, under /_gallery/ alone. (cr-8-T14a) portalStaffStates gives every state again in the
// portal chrome, in Persian and English, for an assistant, a doctor and the admin. Fixture data:
// names and numbers from the shared fixtures; a note holding markup proves it renders as text.
import {
  fromGregorian,
  fromJalali,
  fromSlotValue,
  jalaliOf,
  portalPaths,
  toInstant,
  type BookingRowPortalFields,
  type BookingRowVM,
  type CoreLang,
  type DayRowVM,
  type DayVM,
  type FormState,
  type MatchRowVM,
  type MatchVM,
  type MonthVM,
  type NextVisitVM,
  type ProfileFactsVM,
  type PatientRowVM,
  type PatientSuggestionVM,
  type PickVM,
  type PortalChromeVM,
  type PortalNotice,
  type RequestRowVM,
  type SiteConfig,
  type StaffChromeVM,
  type StaffDayVM,
  type AuthorVM,
  type FollowUpVM,
  type PathwayEventVM,
  type EmailProblem,
  type StaffLinkLoginVM,
  type StaffLinkVM,
  type StaffMessageVM,
  type VisitWithMoneyVM,
  type AdminUsersVM,
  type UserRowVM,
  type StaffNewPatientVM,
  type StaffRecordVM,
  type StaffRef,
  type TehranDate,
  type VisitStatus,
} from '@clinic/shared/core'
import { FIXED_NOW, NAMES, PATIENT_NUMBERS, PHONES, PORTAL_NAMES } from '@clinic/shared/fixtures'
import type { StaffPagesRenderer, WebRenderer } from '../renderer-core.js'
import { isPortalChrome, type AnyStaffChrome, type WithChrome } from '../pages/staff/view.js'
import { comboLogins } from './combo.js'
import { adminStates2 } from './admin-2.js'
import { historyStates } from './history.js'
import { hoursStates } from './hours.js'
import { messageStates } from './messages.js'
import { portalChrome } from './portal.js'
import { ADMIN_CARDS, homeCards } from './home.js'
import { fixtureWeeks } from './weeks.js'

export interface StaffState {
  id: string
  label: string
  render: (r: { staff: StaffPagesRenderer }) => string
}
/** (cr-8-T15a) A portal staff state may use the cr-8 staff renderers too. */
export interface PortalStaffState {
  id: string
  label: string
  render: (r: Pick<WebRenderer, 'staff' | 'staffPortal' | 'admin'>) => string
}

/** What a state changes in the chrome (cr-7 names; the portal chrome maps them). */
export interface ChromeExtra {
  newRequests?: number
  bookingsPaused?: boolean
  requestsPaused?: boolean
  done?: StaffChromeVM['done']
  /** (cr-9-T4, 1.20.0) the one-shot notice of a staff page (a staff booking: `booked`) */
  notice?: PortalNotice | null
}
export type ChromeOf = (extra?: ChromeExtra) => AnyStaffChrome

export const STAFF_CSRF = 'fixture-csrf-0000000001'
/** A note with markup: it must show as these characters, never run (W9 criterion 1). */
export const SCRIPT_NOTE = '<script>document.title="x"</script> چشم چپ وقتی خسته است می‌چرخد.'
/** 80 characters (R36). */
export const NOTE_80 = 'یادداشت آزمون '.repeat(6).slice(0, 80)

/** (cr-8-T14b) Search results (R62, DS-61): one of each mark; the archived one shows only with
 *  the tick. A name in Latin letters too, and one with no phone or birth year. */
export const PATIENT_ROWS: PatientRowVM[] = [
  {
    id: 11,
    number: PATIENT_NUMBERS.mother,
    ...PORTAL_NAMES.mother,
    verified: true,
    possibleDuplicate: false,
    archived: false,
    stage: 'surgery_booked',
    allergy: false,
    // (bug cr-8-sit3-functional-1) `birth` (openapi 1.10.0): 1367 on a Persian page, 1988 on an
    // English one. The second row has no `birth`, so `birthYear` shows.
    birthYear: 1988,
    birth: '1988-04-02',
    tel: PHONES.mobile,
    matched: [],
  },
  {
    id: 17,
    number: PATIENT_NUMBERS.duplicate,
    ...PORTAL_NAMES.motherLoose,
    verified: false,
    possibleDuplicate: true,
    archived: false,
    stage: 'none',
    allergy: false,
    birthYear: 2000,
    tel: PHONES.mobile2,
    matched: [],
  },
  {
    id: 15,
    number: PATIENT_NUMBERS.adult,
    ...PORTAL_NAMES.adult,
    verified: true,
    possibleDuplicate: false,
    archived: false,
    stage: 'none',
    allergy: false,
    birthYear: null,
    tel: null,
    matched: [],
  },
  {
    id: 16,
    number: PATIENT_NUMBERS.archived,
    first: 'مریم',
    last: 'نمونه‌زاده',
    verified: false,
    possibleDuplicate: false,
    archived: true,
    stage: 'none',
    allergy: false,
    birthYear: 1962,
    tel: PHONES.foreign,
    matched: [],
  },
]

/** (cr-11-T48, Q17) The same people as a plain search sends them: the last four digits of the
 *  phone, never the whole number. */
export const SEARCH_ROWS: PatientRowVM[] = PATIENT_ROWS.map((p) => ({
  ...p,
  tel: null,
  ...(p.tel === null ? {} : { telEnd: p.tel.slice(-4) }),
}))

/** (cr-11-T50, Q16) A row as the look-up shows it, chosen or found. */
const suggestionOf = (p: PatientRowVM): PatientSuggestionVM => ({
  id: p.id,
  number: p.number,
  first: p.first,
  last: p.last,
  birthYear: p.birthYear,
  birth: p.birth ?? null,
  telEnd: (p.tel ?? '').slice(-4),
  verified: p.verified,
  possibleDuplicate: p.possibleDuplicate,
  archived: p.archived,
})
const PICKED = ((): PatientSuggestionVM => {
  const [first] = PATIENT_ROWS
  if (first === undefined) throw new Error('no patient rows')
  return suggestionOf(first)
})()
const pickOf = (extra: Partial<PickVM<PatientSuggestionVM>>): PickVM<PatientSuggestionVM> => ({
  q: '',
  chosen: null,
  results: null,
  more: false,
  ...extra,
})
/** A name of the fixtures in the two fields a form has (Q1). */
const split = (name: string) => {
  const at = name.lastIndexOf(' ')
  return at === -1
    ? { first: name, last: '' }
    : { first: name.slice(0, at), last: name.slice(at + 1) }
}

const DAY = '2026-12-12'
const cr7Chrome: ChromeOf = (extra = {}): StaffChromeVM => ({
  username: 'office',
  csrf: STAFF_CSRF,
  newRequests: 2,
  bookingsPaused: false,
  requestsPaused: false,
  done: null,
  ...extra,
  notice: extra.notice ?? null,
})

const at = (date: string, hhmm: string) => {
  const i = fromSlotValue(`${date}T${hhmm}`)
  if (i === null) throw new Error(`fixture: bad time ${date} ${hhmm}`)
  return i
}
const after = (instant: string, minutes: number) =>
  toInstant(new Date(Date.parse(instant) + minutes * 60_000))

function grid(config: SiteConfig, date: string): string[] {
  const m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
  const out: string[] = []
  for (let x = m(config.hours.opens); x < m(config.hours.closes); x += config.booking.slot_minutes)
    out.push(
      at(date, `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`),
    )
  return out
}

let nextId = 1
// Requests count on their own from 18, where they began when a day had twelve times, so the
// gallery's request addresses (the preview's /staff/requests/18/…) do not move when the
// configured hours add or remove times (cr-1-10).
const FIRST_REQUEST = 18
let nextRequestId = FIRST_REQUEST
function booking(config: SiteConfig, startsAt: string, extra: Partial<BookingRowVM>): BookingRowVM {
  const id = nextId++
  return {
    id,
    reference: String(48_291_700 + id),
    startsAt,
    endsAt: after(startsAt, config.booking.slot_minutes),
    status: 'booked',
    confirmed: true,
    cancelledBy: null,
    name: NAMES.fa,
    phone: PHONES.mobile,
    abroad: false,
    child: false,
    age: null,
    reason: 'strabismus',
    note: '',
    lang: 'fa',
    source: 'web',
    heardFrom: null,
    ...extra,
  }
}

function request(extra: Partial<RequestRowVM>): RequestRowVM {
  const id = nextRequestId++
  return {
    id,
    reference: String(30_654_100 + id),
    kind: 'call',
    status: 'new',
    cause: 'chosen',
    name: NAMES.fa2,
    phone: PHONES.mobile2,
    email: null,
    country: null,
    via: 'call',
    reason: 'eyelids',
    preferredDays: ['sat'],
    note: '',
    lang: 'fa',
    abroad: false,
    createdAt: '2026-12-11T19:40:00Z',
    promiseDay: '2026-12-16',
    bookingId: null,
    ...extra,
  }
}

function dayVM(
  chrome: AnyStaffChrome,
  rows: DayRowVM[],
  extra: Partial<WithChrome<StaffDayVM>> = {},
): WithChrome<StaffDayVM> {
  const booked = rows.filter((r) => r.kind === 'booking' && r.booking.status === 'booked').length
  return {
    chrome,
    date: DAY,
    today: DAY,
    previous: '2026-12-11',
    next: '2026-12-13',
    officeDay: true,
    rows,
    counts: {
      booked,
      free: rows.filter((r) => r.kind === 'free').length,
      unconfirmed: rows.filter(
        (r) => r.kind === 'booking' && r.booking.status === 'booked' && !r.booking.confirmed,
      ).length,
    },
    ...extra,
  }
}

/** The first day of the month `ahead` of the fixtures' own, in the page's calendar (Q24). */
function monthFirst(lang: CoreLang, ahead: number): TehranDate {
  const { year, month } = lang === 'fa' ? jalaliOf(DAY) : { year: 2026, month: 12 }
  const at = month - 1 + ahead
  const [y, m] = [year + Math.floor(at / 12), (at % 12) + 1]
  const first = lang === 'fa' ? fromJalali(y, m, 1) : fromGregorian(y, m, 1)
  if (first === null) throw new Error('fixture: no such month')
  return first
}

export function staffStates(
  config: SiteConfig,
  chrome: ChromeOf = cr7Chrome,
  prefix = 'staff',
): StaffState[] {
  const day = (rows: DayRowVM[], extra: Partial<WithChrome<StaffDayVM>> = {}) =>
    dayVM(chrome(), rows, extra)
  nextId = 1
  nextRequestId = FIRST_REQUEST
  const times = grid(config, DAY)
  const t = (i: number) => times[i] ?? times[0] ?? FIXED_NOW
  const free = (i: number, bookable = true): DayRowVM => ({
    kind: 'free',
    slot: t(i).slice(0, 16),
    startsAt: t(i),
    bookable,
  })

  const confirmed = booking(config, t(0), { name: 'حسین نمونه', reason: 'eyelids' })
  const byOffice = booking(config, t(1), {
    source: 'staff',
    child: true,
    age: 2,
    reason: 'tear-ducts',
    phone: PHONES.mobile3,
  })
  const fresh = booking(config, t(2), {
    confirmed: false,
    child: true,
    age: 8,
    note: SCRIPT_NOTE,
  })
  const english = booking(config, t(4), {
    confirmed: false,
    name: NAMES.en,
    phone: PHONES.foreign,
    abroad: true,
    lang: 'en',
    reason: 'orbit',
  })
  const cancelled = booking(config, t(5), {
    status: 'cancelled',
    cancelledBy: 'staff',
    name: NAMES.fa2,
  })
  const mixed: DayRowVM[] = [
    { kind: 'booking', booking: confirmed },
    { kind: 'booking', booking: byOffice },
    { kind: 'booking', booking: fresh },
    free(3),
    { kind: 'booking', booking: english },
    { kind: 'closed', closureId: 7, startsAt: t(5), endsAt: t(6), note: 'جلسهٔ بیمارستان' },
    { kind: 'booking', booking: cancelled },
    free(6),
    { kind: 'closed', closureId: 8, startsAt: t(7), endsAt: t(8), note: '' },
    { kind: 'closed', closureId: 8, startsAt: t(8), endsAt: t(9), note: '' },
    ...times.slice(9).map((_, i) => free(9 + i)),
  ]
  const full: DayRowVM[] = times.map((start, i) => ({
    kind: 'booking',
    booking: booking(config, start, {
      confirmed: i % 3 !== 0,
      child: i % 2 === 0,
      age: i % 2 === 0 ? 6 : null,
      note: NOTE_80,
      lang: i % 4 === 3 ? 'en' : 'fa',
    }),
  }))

  const requests: RequestRowVM[] = [
    request({ note: 'از شیراز می‌آیم؛ شنبه‌ها می‌توانم.', whom: 'doctor', nameCheck: true }),
    request({
      kind: 'abroad',
      name: NAMES.en2,
      phone: PHONES.foreign2,
      abroad: true,
      country: { code: 'OM' },
      lang: 'en',
      reason: 'orbit',
      preferredDays: [],
      promiseDay: null,
      createdAt: '2026-12-10T10:32:00Z',
      note: 'Thyroid eye disease. My doctor has raised orbital decompression.',
    }),
    request({
      kind: 'abroad',
      name: NAMES.en,
      phone: null,
      email: 'patient@example.com',
      via: 'email',
      abroad: true,
      country: { other: 'Atlantis' },
      lang: 'en',
      preferredDays: [],
      promiseDay: null,
      cause: 'none_free',
    }),
    request({
      status: 'called',
      promiseDay: null,
      cause: 'paused',
      createdAt: '2026-12-05T06:10:00Z',
    }),
    request({
      status: 'closed',
      promiseDay: null,
      bookingId: 3,
      createdAt: '2026-12-01T06:10:00Z',
    }),
  ]

  const weeks = fixtureWeeks(config, { days: 7 })
  const firstFree = weeks[0]?.days[0]?.slots.find((s) => s.state === 'free') ?? null
  // (cr-11-T130, Q24) The thirteen months of the page's calendar and the days of one of them, with
  // a full and a closed one among them.
  const page = chrome()
  const lang = isPortalChrome(page) ? page.lang : 'fa'
  const monthFirsts = Array.from({ length: 13 }, (_, i) => monthFirst(lang, i))
  const monthsAt = (shown: number): MonthVM[] =>
    monthFirsts.map((first, i) => ({ first, current: i === shown }))
  const monthDays = (shown: number): DayVM[] =>
    fixtureWeeks(config, { days: 120, full: [2, 41, 86], closed: [4, 48, 91] })
      .flatMap((w) => w.days)
      .filter(
        (d) => d.date >= (monthFirsts[shown] ?? '') && d.date < (monthFirsts[shown + 1] ?? ''),
      )
  const formState = <P extends string = never>(
    extra: Partial<FormState<P>> = {},
  ): FormState<P> => ({ token: '', values: {}, errors: [], problem: null, ...extra })

  const closures = [
    {
      id: 9,
      startsAt: at('2026-12-16', config.hours.opens),
      endsAt: at('2026-12-16', config.hours.closes),
      wholeDay: true,
      note: 'روز جراحی',
      bookings: [booking(config, at('2026-12-16', config.hours.opens), { name: NAMES.fa2 })],
    },
    { id: 10, startsAt: t(8), endsAt: t(9), wholeDay: false, note: '', bookings: [] },
  ]
  const officeDays = ['2026-12-12', '2026-12-14', '2026-12-16', '2026-12-19']

  const list: StaffState[] = [
    { id: 'signin', label: 'Sign in', render: (r) => r.staff.signIn({ problem: null, user: '' }) },
    {
      id: 'signin-wrong',
      label: 'Sign in: wrong user or password (R30)',
      render: (r) => r.staff.signIn({ problem: 'wrong', user: 'office' }),
    },
    {
      id: 'signin-locked',
      label: 'Sign in: locked for 15 minutes (R30)',
      render: (r) => r.staff.signIn({ problem: 'locked', user: 'office' }),
    },
    {
      id: 'signin-ended',
      label: 'Session ended after 8 idle hours',
      render: (r) => r.staff.signIn({ problem: 'ended', user: '' }),
    },
    {
      id: 'day',
      label: 'S14: the day, every row kind (R31)',
      render: (r) => r.staff.day(day(mixed)),
    },
    {
      id: 'day-full',
      label: 'R36: twelve bookings with 80-character notes (print)',
      render: (r) => r.staff.day(day(full, { next: null })),
    },
    {
      id: 'day-empty',
      label: 'Empty: no bookings, every time free',
      render: (r) =>
        r.staff.day(
          day(
            times.map((_, i) => free(i)),
            { chrome: chrome({ newRequests: 0 }) },
          ),
        ),
    },
    {
      id: 'day-off',
      label: 'Not an office day',
      render: (r) => r.staff.day(day([], { date: '2026-12-18', officeDay: false, today: DAY })),
    },
    {
      id: 'day-paused',
      label: 'R26a: both daily ceilings reached',
      render: (r) =>
        r.staff.day(day(mixed, { chrome: chrome({ bookingsPaused: true, requestsPaused: true }) })),
    },
    {
      id: 'day-corrected',
      label: 'W13: after a correction',
      render: (r) => r.staff.day(day(mixed, { chrome: chrome({ done: 'corrected' }) })),
    },
    {
      id: 'day-booked',
      label:
        'cr-9-T4, bug cr-8-accessibility-p3-1 (1.20.0): the day list after a staff booking, notice booked, focus on the h1',
      render: (r) => r.staff.day(day(mixed, { chrome: chrome({ notice: 'booked' }) })),
    },
    {
      id: 'day-deleted',
      label: 'W13: after a booking was deleted',
      render: (r) => r.staff.day(day(mixed, { chrome: chrome({ done: 'deleted' }) })),
    },
    {
      id: 'requests-deleted',
      label: 'W13: after a request was deleted',
      render: (r) =>
        r.staff.requests({
          chrome: chrome({ done: 'deleted' }),
          page: 1,
          pages: 2,
          total: 55,
          items: requests,
        }),
    },
    {
      id: 'requests',
      label: 'S17: requests, new first (R31)',
      render: (r) =>
        r.staff.requests({ chrome: chrome(), page: 1, pages: 2, total: 55, items: requests }),
    },
    {
      id: 'requests-empty',
      label: 'Empty: no requests',
      render: (r) =>
        r.staff.requests({
          chrome: chrome({ newRequests: 0 }),
          page: 1,
          pages: 1,
          total: 0,
          items: [],
        }),
    },
    {
      id: 'find',
      label: 'R36: find, results',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: '0912 000 0011' } }),
          searched: true,
          bookings: [fresh, cancelled],
          requests: requests.slice(0, 1),
        }),
    },
    {
      id: 'find-none',
      label: 'R36: find, nothing found',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: '12345678' } }),
          searched: true,
          bookings: [],
          requests: [],
        }),
    },
    {
      id: 'patients',
      label: 'cr-8-T14b, S47 (R62, DS-61): patients found, with their marks',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'نمونه' } }),
          searched: true,
          bookings: [],
          requests: [],
          patients: SEARCH_ROWS.filter((p) => !p.archived),
          archived: false,
        }),
    },
    {
      id: 'patients-start',
      label: 'bug cr-8-sit3-accessibility-3: the Patients page before a search (openapi 1.11.0)',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({}),
          searched: false,
          bookings: [],
          requests: [],
          patients: [],
          archived: false,
        }),
    },
    {
      id: 'find-name-check',
      label: 'bug cr-11-sit2-functional-2-04, BA-93: bookings found, one with a name to check',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: '70000002' } }),
          searched: true,
          bookings: [
            { ...fresh, nameCheck: true },
            { ...confirmed, nameCheck: false },
          ],
          requests: [],
        }),
    },
    {
      id: 'patients-archived',
      label: 'cr-8-T14b, S47: with the tick, archived records too, marked',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'نمونه' } }),
          searched: true,
          bookings: [fresh],
          requests: [],
          patients: SEARCH_ROWS,
          archived: true,
        }),
    },
    {
      id: 'patients-none',
      label: 'cr-8-T14b, F12: nobody found, with "create a new record"',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'ناشناس' } }),
          searched: true,
          bookings: [],
          requests: [],
          patients: [],
          archived: false,
        }),
    },
    {
      id: 'patients-limited',
      label: 'cr-11-T48, Q17: too many searches (429): the words, no rows, what was typed kept',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: { token: '', values: { q: 'نمونه' }, errors: [], problem: 'search_limited' },
          searched: true,
          bookings: [],
          requests: [],
          patients: [],
          archived: false,
        }),
    },
    {
      id: 'patients-short',
      label: 'cr-8-T14b: one character is too short',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'م' }, errors: [{ field: 'q', code: 'too_short' }] }),
          searched: false,
          bookings: [],
          requests: [],
          patients: [],
          archived: false,
        }),
    },
    {
      id: 'find-invalid',
      label: 'R36: find, neither a reference nor a number',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'abc' }, errors: [{ field: 'q', code: 'invalid' }] }),
          searched: false,
          bookings: [],
          requests: [],
        }),
    },
    {
      id: 'booking-new',
      label: 'S25 (R34): phone booking from a free row',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({}),
          form: formState(),
        }),
    },
    {
      id: 'booking-calendar',
      label:
        'bug cr-11-T130-techlead-1: a free row of another calendar; the button to its months keeps it',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          doctor: {
            id: 2,
            name: 'دکتر نمونه',
            role: 'doctor',
            title: 'optometrist',
          },
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({}),
          form: formState(),
        }),
    },
    {
      id: 'booking-follow-up',
      label:
        'cr-8-T36, R94: a check-up booked from the list keeps its follow-up; no other day here',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ chosen: PICKED }),
          form: formState({ values: { follow_up: '7', patient: String(PICKED.id) } }),
        }),
    },
    {
      id: 'booking-found',
      label:
        'cr-11-T50, Q16: text typed and nobody chosen: refused beside the field, with the rows',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ q: 'نمونه', results: [PICKED] }),
          form: formState({
            values: { child: 'no', reason: 'eyelids' },
            errors: [{ field: 'patient', code: 'choose' }],
          }),
        }),
    },
    {
      id: 'booking-search',
      label: 'bug cr-11-sit2-accessibility-2-3: the plain search of the look-up, a patient found',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ q: 'نمونه', results: [PICKED] }),
          form: formState({ values: { child: 'no' } }),
        }),
    },
    {
      id: 'booking-nobody',
      label: 'cr-11-T50, DS-145: nobody found; the form goes on without a record',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ q: 'کریمیان', results: [] }),
          form: formState(),
        }),
    },
    {
      id: 'booking-chosen',
      label: 'cr-11-T50, DS-145: a patient chosen: the name and the phone of the record',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ chosen: PICKED }),
          form: formState({
            values: {
              patient: String(PICKED.id),
              first: PICKED.first,
              last: PICKED.last,
              tel: PHONES.mobile2,
            },
          }),
        }),
    },
    {
      id: 'booking-limited',
      label: 'cr-11-T50, Q17: too many searches (429); what was typed is kept',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: firstFree,
          choices: [],
          requestId: null,
          pick: pickOf({ q: 'نمونه' }),
          form: formState({
            problem: 'search_limited' as const,
            values: { child: 'no' },
          }),
        }),
    },
    {
      id: 'booking-request',
      label: 'R34: a request turned into a booking, the time chosen here',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: monthDays(0),
          months: monthsAt(0),
          requestId: 1,
          pick: pickOf({}),
          form: formState({
            values: { ...split(NAMES.fa2), tel: PHONES.mobile2, reason: 'eyelids' },
          }),
        }),
    },
    {
      id: 'booking-month',
      label:
        'cr-11-T130, DS-163: a later month, asked for with its button: the patient, the names and the note kept',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: monthDays(3),
          months: monthsAt(3),
          requestId: null,
          pick: pickOf({ chosen: PICKED }),
          form: formState({
            values: {
              patient: String(PICKED.id),
              first: PICKED.first,
              last: PICKED.last,
              tel: PHONES.mobile2,
              child: 'no',
              reason: 'eyelids',
              note: 'یادداشت آزمون',
            },
          }),
        }),
    },
    {
      id: 'booking-month-slot',
      label: 'cr-11-T130: the form sent with no time chosen: the sentence under the list',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: monthDays(3),
          months: monthsAt(3),
          requestId: null,
          pick: pickOf({}),
          form: formState({
            values: { ...split(NAMES.fa2), tel: PHONES.mobile2, child: 'no', reason: 'eyelids' },
            errors: [{ field: 'slot', code: 'required' }],
          }),
        }),
    },
    {
      id: 'booking-month-chosen',
      label: 'cr-11-T130: a refused form, its time still chosen in the open day',
      render: (r) => {
        const choices = monthDays(3)
        const chosen = choices[1]?.slots.find((s) => s.state === 'free')?.value ?? ''
        return r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices,
          months: monthsAt(3),
          requestId: null,
          pick: pickOf({}),
          form: formState({
            values: {
              ...split(NAMES.fa2),
              tel: '0912',
              child: 'no',
              reason: 'eyelids',
              slot: chosen,
            },
            errors: [{ field: 'tel', code: 'invalid' }],
          }),
        })
      },
    },
    {
      id: 'booking-month-none',
      label: 'cr-11-T130: a month with no office day left; the other months stay in reach',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: [],
          months: monthsAt(0),
          requestId: null,
          pick: pickOf({}),
          form: formState({}),
        }),
    },
    {
      id: 'booking-taken',
      label: 'The time was taken meanwhile; entries kept, errors beside fields',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: weeks.slice(0, 1).flatMap((w) => w.days),
          months: monthsAt(0),
          requestId: null,
          pick: pickOf({}),
          form: formState({
            problem: 'taken' as const,
            values: {
              ...split(NAMES.fa),
              tel_country: 'IR',
              tel_cc: '98',
              tel_was: 'IR',
              tel: '0912',
              child: 'yes',
              age: '',
              reason: 'strabismus',
            },
            errors: [
              { field: 'tel', code: 'invalid' },
              { field: 'age', code: 'required' },
            ],
          }),
        }),
    },
    {
      id: 'cancel',
      label: 'S16 (R32, D10): the cancel question',
      render: (r) =>
        r.staff.confirm({
          chrome: chrome(),
          action: 'cancel',
          target: { kind: 'booking', booking: fresh },
          form: formState(),
        }),
    },
    {
      id: 'cancel-abroad',
      label: 'R32: cancel, a number outside Iran',
      render: (r) =>
        r.staff.confirm({
          chrome: chrome(),
          action: 'cancel',
          target: { kind: 'booking', booking: english },
          form: formState(),
        }),
    },
    {
      id: 'delete-booking',
      label: 'R37 (D10): delete a booking on the patient’s demand',
      render: (r) =>
        r.staff.confirm({
          chrome: chrome(),
          action: 'delete',
          target: { kind: 'booking', booking: fresh },
          form: formState(),
        }),
    },
    {
      id: 'delete-request',
      label: 'R37 (D10): delete a request',
      render: (r) =>
        r.staff.confirm({
          chrome: chrome(),
          action: 'delete',
          target: { kind: 'request', request: requests[0] ?? request({}) },
          form: formState(),
        }),
    },
    {
      id: 'edit-booking',
      label: 'S26 (R32a): correct a booking',
      render: (r) =>
        r.staff.edit({
          chrome: chrome(),
          target: { kind: 'booking', booking: fresh },
          form: formState(),
        }),
    },
    {
      id: 'edit-name-check',
      label: 'bug cr-11-sit2-functional-2-04, BA-93: a name the migration split, until it is saved',
      render: (r) =>
        r.staff.edit({
          chrome: chrome(),
          target: {
            kind: 'booking',
            booking: {
              ...fresh,
              name: 'رضا',
              person: { first: 'رضا', last: '', firstEn: '', lastEn: '' },
              nameCheck: true,
            },
          },
          form: formState(),
        }),
    },
    {
      id: 'edit-request',
      label: 'R32a: correct a request kept with an email',
      render: (r) =>
        r.staff.edit({
          chrome: chrome(),
          target: { kind: 'request', request: requests[2] ?? request({}) },
          form: formState(),
        }),
    },
    {
      id: 'edit-invalid',
      label: 'R32a: correction refused, errors beside fields',
      render: (r) =>
        r.staff.edit({
          chrome: chrome(),
          target: { kind: 'booking', booking: confirmed },
          form: formState({
            values: {
              first: '',
              last: 'نمونه۲',
              tel_country: 'AE',
              tel_cc: '98',
              tel_was: 'IR',
              tel: '',
              child: 'no',
              note: '',
            },
            errors: [
              { field: 'first', code: 'required' },
              { field: 'last', code: 'chars' },
              { field: 'tel_cc', code: 'mismatch' },
              { field: 'tel', code: 'required' },
            ],
          }),
        }),
    },
    {
      id: 'edit-child-invalid',
      label: 'R32a: correction refused on the child question (bug cr-8-sit1-accessibility-2)',
      render: (r) =>
        r.staff.edit({
          chrome: chrome(),
          target: { kind: 'booking', booking: confirmed },
          form: formState({
            values: { ...split(confirmed.name), tel: confirmed.phone, note: '' },
            errors: [{ field: 'child', code: 'required' }],
          }),
        }),
    },
    {
      id: 'closures',
      label: 'S18 (R33): closed spans, one holding a booking',
      render: (r) =>
        r.staff.closures({ chrome: chrome(), items: closures, officeDays, form: formState() }),
    },
    {
      id: 'closures-empty',
      label: 'Empty: nothing closed',
      render: (r) =>
        r.staff.closures({ chrome: chrome(), items: [], officeDays, form: formState() }),
    },
    {
      id: 'closures-invalid',
      label: 'R33: closing refused',
      render: (r) =>
        r.staff.closures({
          chrome: chrome(),
          items: [],
          officeDays,
          form: formState({
            values: { date: '2026-12-14', span: 'hours', from: '18:00', to: '17:00' },
            errors: [{ field: 'to', code: 'invalid' }],
          }),
        }),
    },
    {
      id: 'week',
      label: 'S19 (R35): the week’s counts',
      render: (r) =>
        r.staff.week({
          chrome: chrome(),
          weekStart: '2026-12-05',
          previous: '2026-11-28',
          next: null,
          bookings: 14,
          requests: 5,
          cancellations: 2,
          byLang: { fa: 17, en: 2, ar: 1, tg: 0 },
          byReason: { strabismus: 8, eyelids: 5, 'tear-ducts': 3, orbit: 2, other: 1 },
          children: 9,
          adults: 10,
          byHeardFrom: { acquaintance: 7, doctor: 4, search: 3, none: 5 },
          openTimes: 36,
          bookedTimes: 14,
          requestsNoneFree: 1,
          bookingsAbroad: 1,
          requestsAbroad: [{ country: 'OM', total: 1, answered: 1 }],
        }),
    },
    {
      id: 'week-empty',
      label: 'R35: a week with nothing',
      render: (r) =>
        r.staff.week({
          chrome: chrome(),
          weekStart: '2026-12-12',
          previous: '2026-12-05',
          next: null,
          bookings: 0,
          requests: 0,
          cancellations: 0,
          byLang: { fa: 0, en: 0, ar: 0, tg: 0 },
          byReason: {},
          children: 0,
          adults: 0,
          byHeardFrom: {},
          openTimes: 36,
          bookedTimes: 0,
          requestsNoneFree: 0,
          bookingsAbroad: 0,
          requestsAbroad: [],
        }),
    },
  ]
  return list
    .filter((x) => prefix === 'staff' || !x.id.startsWith('signin'))
    .map((x) => ({ ...x, id: `${prefix}-${x.id}` }))
}

type Who = 'assistant' | 'drFerdousi' | 'admin'

/** (cr-8-T14a) The chrome of a staff page for `who`, as the Worker sends it since cr-8-T18
 *  (backend/worker/src/http/staff-kit.ts `chrome`): both the portal's `PortalChromeVM` and cr-7's
 *  `StaffChromeVM`, with a state's changes: the call request count, the ceilings, and cr-7's
 *  `done` (W13). A deletion also sets the portal notice `deleted`, as the session holds it; a
 *  correction sets no portal notice. */
export function portalStaffChromeOf(
  lang: CoreLang,
  who: Who,
): (extra?: ChromeExtra) => PortalChromeVM & StaffChromeVM {
  return (extra = {}) => {
    const base = portalChrome(lang, who, {}, portalPaths.staff.today)
    const newRequests = extra.newRequests ?? 2
    const done = extra.done ?? null
    return {
      ...base,
      counts: base.counts === null ? null : { ...base.counts, callRequests: newRequests },
      bookingsPaused: extra.bookingsPaused ?? false,
      requestsPaused: extra.requestsPaused ?? false,
      notice: extra.notice ?? (done === 'deleted' ? 'deleted' : null),
      username: base.me.signIn,
      newRequests,
      done,
    }
  }
}
const portalStaffChrome = (lang: CoreLang, who: Who): ChromeOf => portalStaffChromeOf(lang, who)

/** (cr-8-T15a) The new-record form, the similar-patient page (S44, S45; DS-62), in `lang`, for
 *  an assistant: empty, from a booking at check-in, sent back with errors, and the similar page
 *  with two records (one archived) and what matched in each. */
function recordStates(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const chrome = portalStaffChromeOf(lang, 'assistant')()
  const lists = {
    insurers: {
      basic: config.portal.insurers.basic.map((i) => i.key),
      supplementary: config.portal.insurers.supplementary.map((i) => i.key),
    },
    provinces: config.portal.provinces.map((p) => p.key),
  }
  const empty: StaffNewPatientVM = {
    chrome,
    booking: null,
    ...lists,
    form: { token: 'fixture-token-new-record', values: {}, errors: [], problem: null },
  }
  const startsAt = at(DAY, '16:45')
  const desk: BookingRowVM & BookingRowPortalFields = {
    ...booking(config, startsAt, { name: 'سارا نادری', phone: PHONES.mobile3 }),
    doctor: { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' },
    patient: null,
    visitStatus: 'booked',
    arrivedAt: null,
    patientNumberHint: null,
    surgeryHint: null,
    referralName: '',
    payment: null,
    fee: null,
    bookedBy: 'guest',
  }
  const sent = {
    first: '',
    last: 'نادری',
    tel: '',
    email: '',
    nid: '0012345670',
    birth_year: '1368',
    birth_month: '12',
    birth_day: '31',
    landline_country: 'AE',
    landline_cc: '98',
    landline: '04 000 0000',
    landline_was: 'IR',
    em_first: 'زهرا',
    em_last: '',
    em_tel_country: 'IR',
    em_tel_cc: '98',
    em_tel: '0912',
    em_tel_was: 'IR',
    login: 'new',
  }
  return [
    {
      id: 'record-new',
      label: 'cr-8-T15a, S44 (R60): create a record, empty',
      render: (r) => r.staffPortal.newPatient(empty),
    },
    {
      id: 'record-new-guardian-invalid',
      label:
        'cr-9-T4, bug cr-8-audience-1-p3-1: a guardian account that is not found (invalid), the text kept',
      render: (r) =>
        r.staffPortal.newPatient({
          ...empty,
          form: {
            token: 'fixture-token-new-record-3',
            values: {
              first: 'کیان',
              last: 'نادری',
              tel: '09120001234',
              login: 'guardian',
              guardian: 'Maryam',
            },
            errors: [{ field: 'guardian', code: 'invalid' }],
            problem: null,
          },
        }),
    },
    {
      id: 'record-new-desk',
      label: 'cr-8-T15a, S44 (R70): create a record at check-in, from the booking',
      render: (r) =>
        r.staffPortal.newPatient({
          ...empty,
          booking: desk,
          // (cr-11-T129, BA-144) What the form only tells.
          fromBooking: { age: 7, numberHint: PATIENT_NUMBERS.adult },
          // As check-in sends them: the stored number whole, the English spelling with the name.
          form: {
            ...empty.form,
            values: {
              first: 'سارا',
              last: 'نادری',
              first_en: 'Sara',
              last_en: 'Naderi',
              tel: PHONES.mobile3,
              login: 'new',
            },
          },
        }),
    },
    {
      id: 'record-new-started',
      label: 'cr-11-T48, BA-126: opened from the look-up, with the name typed there',
      render: (r) =>
        r.staffPortal.newPatient({
          ...empty,
          form: { ...empty.form, values: { first: 'سارا', last: 'نادری' } },
        }),
    },
    {
      id: 'record-new-errors',
      label:
        'cr-8-T15a, S44, cr-11-T48: sent back: names, the three phones, national code and date',
      render: (r) =>
        r.staffPortal.newPatient({
          ...empty,
          form: {
            token: 'fixture-token-new-record-2',
            values: sent,
            errors: [
              { field: 'first', code: 'required' },
              { field: 'tel', code: 'required' },
              { field: 'email', code: 'required' },
              { field: 'nid', code: 'checksum' },
              { field: 'birth', code: 'invalid' },
              { field: 'landline_cc', code: 'mismatch' },
              { field: 'em_last', code: 'required' },
              { field: 'em_tel', code: 'invalid' },
            ],
            problem: null,
          },
        }),
    },
    {
      id: 'record-similar-long',
      label: 'bug cr-8-sit3-mobile-1: a long name and email on the similar step wrap',
      render: (r) =>
        r.staffPortal.similar({
          chrome,
          similar: PATIENT_ROWS.filter((p) => p.id === 11).map((p) => ({
            ...p,
            matched: ['name'] as const,
            email: '',
          })),
          form: {
            token: 'fixture-token-new-record-4',
            values: {
              first: 'مریم',
              last: 'حسینی‌تهرانی‌نمونه‌زاده‌پوربهرامی',
              email: 'maryam.hosseini.tehrani1368.sample@example.com',
              login: 'new',
            },
            errors: [],
            problem: null,
          },
          bookingId: null,
        }),
    },
    {
      id: 'record-similar-desk',
      label: 'cr-11-T70, R105: at check-in the second button links the booking and adds the email',
      render: (r) =>
        r.staffPortal.similar({
          chrome,
          similar: PATIENT_ROWS.filter((p) => p.id === 11 || p.id === 16).map((p) => ({
            ...p,
            matched: ['name'] as const,
            // The archived one has none either: a link to it is refused (404), so no button.
            email: '',
          })),
          form: {
            token: 'fixture-token-new-record-5',
            values: {
              first: PORTAL_NAMES.mother.first,
              last: PORTAL_NAMES.mother.last,
              email: 'maryam.sample@example.com',
              login: 'new',
            },
            errors: [],
            problem: null,
          },
          bookingId: desk.id,
          arrives: true,
        }),
    },
    {
      id: 'record-similar-desk-before',
      label:
        'cr-11-T129, R105: before the day of the visit the second button links and adds the email',
      render: (r) =>
        r.staffPortal.similar({
          chrome,
          similar: PATIENT_ROWS.filter((p) => p.id === 11 || p.id === 16).map((p) => ({
            ...p,
            matched: ['name'] as const,
            // The archived one has none either: a link to it is refused (404), so no button.
            email: '',
          })),
          form: {
            token: 'fixture-token-new-record-6',
            values: {
              first: PORTAL_NAMES.mother.first,
              last: PORTAL_NAMES.mother.last,
              email: 'maryam.sample@example.com',
              login: 'new',
            },
            errors: [],
            problem: null,
          },
          bookingId: desk.id,
          arrives: false,
        }),
    },
    {
      id: 'record-similar',
      label: 'cr-8-T15a, S45 (R61, DS-62): a similar patient exists',
      render: (r) =>
        r.staffPortal.similar({
          chrome,
          similar: PATIENT_ROWS.filter((p) => p.id === 11 || p.id === 16).map((p) => ({
            ...p,
            matched: p.id === 11 ? (['name', 'tel'] as const) : (['name'] as const),
            // (cr-11-T70, R105) One record without an email, one with another.
            email: p.id === 11 ? '' : 'sample.other@example.com',
          })),
          form: {
            token: 'fixture-token-new-record-3',
            values: {
              first: PORTAL_NAMES.mother.first,
              last: PORTAL_NAMES.mother.last,
              first_en: 'Maryam',
              last_en: 'Nemouneh',
              tel_country: 'IR',
              tel_cc: '98',
              tel_was: 'IR',
              tel: '0912 000 0011',
              email: 'maryam.sample@example.com',
              em_first: 'زهرا',
              em_last: 'نمونه',
              login: 'new',
            },
            errors: [],
            problem: null,
          },
          bookingId: null,
        }),
    },
  ]
}

/** (cr-8-T15b) A record (S46, S48; DS-60, DS-63; R54, R66; staff.fa.html#rec-details, #issue):
 *  its details for an assistant (unchecked, with an allergy, a pathway stage and an earlier
 *  number), the same for a doctor (no control), refused; its linked accounts for an assistant (a
 *  self account and a mother's waiting for her first password), for a doctor, refused (the tick
 *  missing, the account already linked) and with none (the patient's own account offered). */
function recordPageStates(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const [mother] = PATIENT_ROWS
  if (mother === undefined) return []
  const patient: StaffRecordVM['patient'] = {
    ...mother,
    verified: false,
    allergy: true,
    age: 38,
    mergedNumbers: [PATIENT_NUMBERS.mergedAlias],
  }
  const lists = {
    insurers: {
      basic: config.portal.insurers.basic.map((i) => i.key),
      supplementary: config.portal.insurers.supplementary.map((i) => i.key),
    },
    provinces: config.portal.provinces.map((p) => p.key),
  }
  const details = {
    first: mother.first,
    last: mother.last,
    father: lang === 'fa' ? 'محمود' : 'Mahmoud',
    nid: '0012345679',
    passport: '',
    nationality: '',
    birth: '1988-04-02',
    sex: 'female',
    tel: PHONES.mobile,
    landline: null,
    email: '',
    province: config.portal.provinces[0]?.key ?? '',
    city: lang === 'fa' ? 'تهران' : 'Tehran',
    address: lang === 'fa' ? 'خیابان نمونه، پلاک ۷' : '7 Sample Street',
    postal: '1234567890',
    emName: lang === 'fa' ? 'زهرا نمونه' : 'Zahra Sample',
    emFirst: lang === 'fa' ? 'زهرا' : 'Zahra',
    emLast: lang === 'fa' ? 'نمونه' : 'Sample',
    firstEn: 'Maryam',
    lastEn: 'Nemounehzadeh',
    nameCheck: false,
    agreement: { at: '2026-12-01T06:30:00Z', source: 'booking' },
    emRel: lang === 'fa' ? 'خواهر' : 'sister',
    emTel: PHONES.mobile2,
    insurer: config.portal.insurers.basic[0]?.key ?? '',
    insuranceNo: '0012345678',
    supp: '',
    suppNo: '',
    lang: 'fa',
    source: 'doctor',
    refName: lang === 'fa' ? 'دکتر نمونه' : 'Dr Sample',
  } as const
  const vm = (who: Who, body: StaffRecordVM['body']): StaffRecordVM => ({
    chrome: portalStaffChromeOf(lang, who)(),
    patient,
    sections: ['details', 'links'],
    body,
    admin: who === 'admin',
  })
  type DetailsForm = Extract<StaffRecordVM['body'], { section: 'details' }>['form']
  const adminDetails = (f: Partial<DetailsForm>): StaffRecordVM['body'] => ({
    section: 'details',
    details,
    form: { token: '', values: {}, errors: [], problem: null, ...f },
    canEdit: true,
    ...lists,
  })
  const form = (extra: Partial<FormState<never>> = {}): FormState<never> => ({
    token: '',
    values: {},
    errors: [],
    problem: null,
    ...extra,
  })
  const detailsBody = (
    canEdit: boolean,
    f: DetailsForm = form(),
    extra: Partial<Extract<StaffRecordVM['body'], { section: 'details' }>> = {},
  ): StaffRecordVM['body'] => ({
    section: 'details',
    details,
    form: f,
    canEdit,
    ...lists,
    ...extra,
  })
  const emails = (
    record: string,
    account: string | null,
    extra: { recordInUse?: boolean; canSettle?: boolean } = {},
  ) => ({
    emails: { record, account, recordInUse: false, canSettle: false, ...extra },
  })
  /** (cr-11-T68, Q13) Two emails that differ, for a role that settles them; a refused press. */
  const settle = { canSettle: true }
  const [recordMail, accountMail] = ['maryam.record@example.com', 'maryam.account@example.com']
  const refusedEmail = (
    problem: EmailProblem,
    op: 'both' | 'add',
    email: string,
    now: ReturnType<typeof emails>,
  ): PortalStaffState => ({
    id: `record-emails-refused-${problem.replaceAll('_', '-')}`,
    label: `cr-11-T68, MK-70: refused, ${problem} (409)`,
    render: (r) =>
      r.staffPortal.record(
        vm('assistant', detailsBody(true, { ...form(), values: { op, email }, problem }, now)),
      ),
  })
  const self = {
    login: { id: 41, signIn: PATIENT_NUMBERS.mother, email: '', status: 'active' as const },
    relationship: 'self' as const,
  }
  const parent = {
    login: {
      id: 42,
      signIn: 'parent.sample@example.com',
      email: 'parent.sample@example.com',
      status: 'must_change' as const,
    },
    relationship: 'mother' as const,
  }
  type LinksForm = Extract<StaffRecordVM['body'], { section: 'links' }>['form']
  const linksBody = (
    canEdit: boolean,
    f: Partial<LinksForm> = {},
    links = [self, parent],
  ): StaffRecordVM['body'] => ({
    section: 'links',
    links: links.map((l) => ({ ...l, canIssuePassword: canEdit })),
    canEdit,
    canGiveOwnLogin: canEdit && !links.some((l) => l.relationship === 'self'),
    form: { token: 'fixture-token-links', values: {}, errors: [], problem: null, ...f },
  })
  return [
    {
      id: 'record-details-account-email',
      label:
        'cr-11-T49, cr-11-25: no email on the record, one on its own account; agreement missing',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            detailsBody(true, form(), {
              ...emails('', accountMail, settle),
              details: { ...details, nameCheck: true, agreement: null },
            }),
          ),
        ),
    },
    {
      id: 'record-details-two-emails',
      label: 'cr-11-T49, R104: the record’s email and the account’s, which differ',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'drFerdousi',
            detailsBody(false, form(), {
              ...emails('maryam.record@example.com', 'maryam.account@example.com'),
            }),
          ),
        ),
    },
    {
      id: 'record-emails-settle',
      label: 'cr-11-T68, DS-129: two emails, each with "use this for both"',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', detailsBody(true, form(), emails(recordMail, accountMail, settle))),
        ),
    },
    {
      id: 'record-emails-taken',
      label: 'cr-11-T68, R104: another account has the record’s email, so no button beside it',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            detailsBody(
              true,
              form(),
              emails(recordMail, accountMail, { recordInUse: true, canSettle: true }),
            ),
          ),
        ),
    },
    {
      id: 'record-emails-same',
      label: 'cr-11-T68, DS-129: the same email in both is one row',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', detailsBody(true, form(), emails(recordMail, recordMail))),
        ),
    },
    refusedEmail(
      'email_changed',
      'both',
      'maryam.earlier@example.com',
      emails(recordMail, accountMail, settle),
    ),
    refusedEmail(
      'email_in_use',
      'both',
      recordMail,
      emails(recordMail, accountMail, { recordInUse: true, canSettle: true }),
    ),
    refusedEmail('has_email', 'add', recordMail, emails(recordMail, null)),
    {
      id: 'record-details-postal',
      label: 'cr-11-T49: only a postal code; only a parent’s account, so no email of their own',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            detailsBody(true, form(), {
              ...emails('', null),
              details: { ...details, province: '', city: '', address: '' },
            }),
          ),
        ),
    },
    {
      id: 'record-details-admin',
      label: 'cr-8-T40 part 2, R64, BA-56: the admin’s archive and delete forms on the details',
      render: (r) => r.staffPortal.record(vm('admin', adminDetails({}))),
    },
    // (cr-9-T4, DS-64; bugs cr-8-sit11-mobile-5, -functional-2) the head of an archived record,
    // and a refused `request` drawn on its own action
    {
      id: 'record-details-admin-archived',
      label: 'cr-9-T4, DS-64: an archived record, its head with "Bring the record back" (admin)',
      render: (r) =>
        r.staffPortal.record({
          ...vm('admin', adminDetails({})),
          patient: { ...patient, archived: true },
        }),
    },
    {
      id: 'record-details-restored',
      label: 'bug cr-11-sit5-accessibility-1: the record after "Restore the record" (admin)',
      render: (r) => {
        const state = vm('admin', adminDetails({}))
        return r.staffPortal.record({
          ...state,
          chrome: { ...state.chrome, notice: 'restored' },
        })
      },
    },
    {
      id: 'record-details-archived',
      label: 'cr-9-T4, DS-64: an archived record as the assistant sees it: the notice, no restore',
      render: (r) =>
        r.staffPortal.record({
          ...vm('assistant', adminDetails({})),
          patient: { ...patient, archived: true },
        }),
    },
    {
      id: 'record-details-admin-request-refused',
      label:
        'cr-9-T4, bug cr-8-sit11-functional-2 (1.20.0): an archive citing a request already answered (422 request invalid, op)',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'admin',
            adminDetails({
              values: { op: 'archive', reason: 'x y', sure: 'yes', request: '7' },
              errors: [{ field: 'request', code: 'invalid' }],
            }),
          ),
        ),
    },
    {
      id: 'record-details-admin-refused',
      label: 'cr-8-T40 part 2: a delete sent without reason or “I am sure” (422)',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'admin',
            adminDetails({
              values: { op: 'delete', reason: '' },
              errors: [
                { field: 'reason', code: 'required' },
                { field: 'sure', code: 'required' },
              ],
            }),
          ),
        ),
    },
    {
      id: 'record-details-admin-archive-refused',
      label: 'change request admin-action-op (1.18.0): an archive sent without a reason (422, op)',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'admin',
            adminDetails({
              values: { op: 'archive', reason: '' },
              errors: [{ field: 'reason', code: 'required' }],
            }),
          ),
        ),
    },
    {
      id: 'record-details-admin-not-empty',
      label: 'cr-8-T40 part 2 (1.16.0): delete refused, the record is not empty (409 not_empty)',
      render: (r) => r.staffPortal.record(vm('admin', adminDetails({ problem: 'not_empty' }))),
    },
    {
      id: 'record-details-admin-already',
      label: 'cr-8-T40 part 2 (1.16.0): already archived (409 already)',
      render: (r) => r.staffPortal.record(vm('admin', adminDetails({ problem: 'already' }))),
    },
    {
      id: 'record-details',
      label: 'cr-8-T15b, S48, DS-63: a record’s head and details, for an assistant',
      render: (r) => r.staffPortal.record(vm('assistant', detailsBody(true))),
    },
    {
      id: 'record-details-doctor',
      label: 'cr-8-T15b, DS-60: a record’s details for a doctor: no edit or check control',
      render: (r) => r.staffPortal.record(vm('drFerdousi', detailsBody(false))),
    },
    {
      id: 'record-details-invalid',
      label: 'cr-8-T15b, S48: the correction refused: the form open with its summary',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            detailsBody(
              true,
              form({
                values: { first: '', last: details.last, nid: '0012345670' },
                errors: [
                  { field: 'first', code: 'required' },
                  { field: 'nid', code: 'checksum' },
                ],
              }),
            ),
          ),
        ),
    },
    {
      id: 'record-links',
      label: 'cr-8-T15b, S48, R54: the linked accounts, for an assistant',
      render: (r) => r.staffPortal.record(vm('assistant', linksBody(true))),
    },
    {
      id: 'record-links-linked',
      label: 'cr-11-T90, cr-11-sit3-accessibility-2-3: the accounts after one was linked',
      render: (r) => {
        const state = vm('assistant', linksBody(true))
        return r.staffPortal.record({
          ...state,
          chrome: { ...state.chrome, notice: 'account_linked' },
        })
      },
    },
    {
      id: 'record-links-doctor',
      label: 'cr-8-T15b, DS-60: the linked accounts for a doctor: no link or password control',
      render: (r) => r.staffPortal.record(vm('drFerdousi', linksBody(false))),
    },
    {
      id: 'record-links-tick',
      label: 'cr-8-T15b, S46, R54, BA-43: a password asked for without the tick',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', linksBody(true, { errors: [{ field: 'checked', code: 'required' }] })),
        ),
    },
    {
      // (change request issue-password-which-login) The 422 names the account it was for.
      id: 'record-links-tick-one',
      label: 'cr-8-T15b, R54: the tick missing on the second account’s form: only that form open',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            linksBody(true, {
              values: { login: String(parent.login.id) },
              errors: [{ field: 'checked', code: 'required' }],
            }),
          ),
        ),
    },
    {
      id: 'record-links-problem',
      label: 'cr-8-T15b: a form of this section sent twice',
      render: (r) =>
        r.staffPortal.record(vm('assistant', linksBody(true, { problem: 'token_reused' }))),
    },
    {
      id: 'record-links-none',
      label: 'cr-8-T15b, R66: no account linked: the patient’s own account offered',
      render: (r) => r.staffPortal.record(vm('assistant', linksBody(true, {}, []))),
    },
    ...linkLoginVMs(lang).map(({ id, label, vm: page }) => ({
      id,
      label,
      render: (r: Pick<WebRenderer, 'staffPortal'>) => r.staffPortal.linkLogin(page),
    })),
    ...noteStates(config, lang, patient),
  ]
}

/** (cr-11-T90, DS-145) The page that links a record to another account: new, each refusal at its
 *  field, each problem, the plain search with and without a result, and a long name. */
export function linkLoginVMs(
  lang: CoreLang,
): { id: string; label: string; vm: StaffLinkLoginVM }[] {
  const chosen = comboLogins(lang)[0] ?? null
  const none = { q: '', chosen: null, results: null, more: false }
  const typed = lang === 'fa' ? 'نمونه' : 'nemou'
  const son = PORTAL_NAMES.son
  const state = (
    id: string,
    label: string,
    login: StaffLinkLoginVM['login'],
    form: Partial<StaffLinkLoginVM['form']> = {},
    patient: Partial<StaffLinkLoginVM['patient']> = {},
  ) => ({
    id: `record-link-login${id}`,
    label: `cr-11-T90, DS-145: ${label}`,
    vm: {
      chrome: portalStaffChromeOf(lang, 'assistant')(),
      patient: {
        id: 12,
        number: PATIENT_NUMBERS.son,
        first: son.first,
        last: son.last,
        ...patient,
      },
      login,
      form: { token: '', values: {}, errors: [], problem: null, ...form },
    },
  })
  const rel = { values: { rel: 'mother' } }
  return [
    state('', 'link a record to another account', none),
    state('-empty', 'sent with nothing chosen: both refused', none, {
      errors: [
        { field: 'login', code: 'required' },
        { field: 'rel', code: 'required' },
      ],
    }),
    state(
      '-choose',
      'a name typed and nobody chosen: the people found, the relationship kept',
      { ...none, q: typed, results: comboLogins(lang).slice(0, 1) },
      { ...rel, errors: [{ field: 'login', code: 'choose' }] },
    ),
    state('-invalid', 'an account that no patient has', none, {
      ...rel,
      errors: [{ field: 'login', code: 'invalid' }],
    }),
    state(
      '-rel',
      'the account chosen, the relationship not',
      { ...none, chosen },
      { errors: [{ field: 'rel', code: 'required' }] },
    ),
    state('-self', '409 self_exists', { ...none, chosen }, { ...rel, problem: 'self_exists' }),
    state(
      '-linked',
      '409 already_linked',
      { ...none, chosen },
      { ...rel, problem: 'already_linked' },
    ),
    state(
      '-limited',
      '429 search_limited: what was typed kept',
      { ...none, q: typed },
      { ...rel, problem: 'search_limited' },
    ),
    state('-none', 'the plain search found nobody', { ...none, q: typed, results: [] }, rel),
    state(
      '-long',
      'DS-52: a long name in the sentence and the label',
      none,
      {},
      { first: 'سارا', last: 'محمدحسینی‌نژادعبدالرحمانی' },
    ),
  ]
}

/** (cr-8-T35) The record's four writing sections and the versions page (staff.fa.html
 *  #rec-care, #rec-private, #rec-msgs, #rec-talk; DS-73 to DS-76), for the assistant and for
 *  Dr Ferdousi: entries edited, withdrawn and shared; controls only as `can` allows; a refused
 *  form; the empty sections. */
function noteStates(
  config: SiteConfig,
  lang: CoreLang,
  patient: StaffRecordVM['patient'],
): PortalStaffState[] {
  const SECTIONS: StaffRecordVM['sections'] = [
    'details',
    'care',
    'private',
    'messages',
    'talk',
    'visits',
    'path',
    'links',
  ]
  const chromeOf = (who: 'assistant' | 'drFerdousi') => portalStaffChromeOf(lang, who)()
  const me = chromeOf('assistant').me.name
  const dr: StaffRef = { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' }
  const sec: StaffRef = { id: 5, name: me, role: 'assistant', title: null }
  const opt: StaffRef = {
    id: 3,
    name: lang === 'fa' ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
    role: 'doctor',
    title: 'optometrist',
  }
  const admin: StaffRef = {
    id: 9,
    name: lang === 'fa' ? 'مدیر نمونه' : 'Sample Administrator',
    role: 'admin',
    title: null,
  }
  const by = (login: StaffRef, actingAdmin: StaffRef | null = null) => ({ login, actingAdmin })
  const none = { edit: false, withdraw: false, share: false, versions: false }
  const fa = lang === 'fa'
  const formOf = <P extends string = never>(extra: Partial<FormState<P>> = {}): FormState<P> => ({
    token: 'fixture-token-notes',
    values: {},
    errors: [],
    problem: null,
    ...extra,
  })
  const empty = formOf()
  /** (cr-9-T4, DS-92) `count` conversation lines from id `first`, oldest first, from `start`
   *  every `hours` hours, the patient and the office in turn. */
  const talkLines = (first: number, count: number, start: string, hours: number) =>
    Array.from({ length: count }, (_, i) => {
      const fromPatient = i % 2 === 1
      return {
        id: first + i,
        at: new Date(new Date(start).getTime() + i * hours * 3_600_000)
          .toISOString()
          .replace(/\.000Z$/, 'Z'),
        author: fromPatient
          ? {
              login: { id: 41, patient: true as const, name: `${patient.first} ${patient.last}` },
              actingAdmin: null,
            }
          : by(sec),
        fromPatient,
        mine: !fromPatient,
        isQuestion: false,
        answered: false,
        text: `${fa ? 'پیام' : 'Line'} ${String(first + i)}`,
        edited: false,
        withdrawn: false,
      }
    })
  const vm = (who: 'assistant' | 'drFerdousi', body: StaffRecordVM['body']): StaffRecordVM => ({
    chrome: chromeOf(who),
    patient,
    sections: SECTIONS,
    body,
    admin: false,
  })
  const care = (forAssistant: boolean, form = formOf<'withdrawn'>()): StaffRecordVM['body'] => ({
    section: 'care',
    headings: config.portal.note_headings.map((h) => h.key),
    form,
    entries: [
      {
        id: 301,
        at: '2026-11-28T13:40:00Z',
        author: by(dr),
        heading: config.portal.note_headings[0]?.key ?? '',
        text: fa
          ? 'افتادگی پلک بالای راست. جراحی پیشنهاد شد؛ بیمار موافق است.'
          : 'Drooping right upper eyelid. Surgery suggested; the patient agrees.',
        edited: false,
        withdrawn: false,
        shared: true,
        can: forAssistant ? none : { edit: true, withdraw: true, share: true, versions: false },
      },
      {
        id: 302,
        at: '2026-11-28T13:10:00Z',
        author: by(sec),
        heading: '',
        text: fa
          ? 'بیمار گفت صبح‌ها فقط تا ساعت ۱۰ می‌تواند تلفن جواب بدهد.'
          : 'The patient said they can answer the phone only until 10 in the morning.',
        edited: true,
        withdrawn: false,
        shared: false,
        can: forAssistant ? { edit: true, withdraw: true, share: false, versions: true } : none,
      },
      {
        id: 303,
        at: '2026-10-04T13:25:00Z',
        author: by(dr),
        heading: 'allergies',
        text: fa ? 'پنی‌سیلین (کهیر).' : 'Penicillin (hives).',
        edited: false,
        withdrawn: false,
        shared: false,
        can: none,
      },
      {
        id: 304,
        at: '2026-10-04T12:50:00Z',
        author: by(opt),
        heading: '',
        text: fa ? 'قطرهٔ نمونه، روزی دو بار.' : 'Sample drops, twice a day.',
        edited: false,
        withdrawn: true,
        shared: false,
        can: none,
      },
      {
        id: 305,
        at: '2026-10-04T12:30:00Z',
        author: by(dr, admin),
        heading: '',
        text: fa ? 'فشار خون، با دارو کنترل شده.' : 'Blood pressure, controlled with medicine.',
        edited: false,
        withdrawn: false,
        shared: false,
        can: none,
      },
    ],
  })
  const msgCan = { edit: true, withdraw: true, versions: false }
  const msgNone = { edit: false, withdraw: false, versions: false }
  const thread: [StaffMessageVM, StaffMessageVM] = [
    {
      id: 321,
      threadId: 21,
      at: '2026-12-09T07:50:00Z',
      author: by(sec),
      to: dr,
      patient: null,
      text: fa
        ? 'بیمارستان برای ۲۸ آذر جا دارد. تأیید می‌کنید؟'
        : 'The hospital has a place on 19 December. Do you agree?',
      edited: false,
      withdrawn: false,
      unread: false,
      can: msgCan,
    },
    {
      id: 322,
      threadId: 21,
      at: '2026-12-09T16:15:00Z',
      author: by(dr),
      to: sec,
      patient: null,
      text: fa
        ? 'بله. به بیمار بگویید آزمایش‌ها را تا ۲۵ آذر بیاورد.'
        : 'Yes. Ask the patient to bring the tests by 16 December.',
      edited: false,
      withdrawn: false,
      unread: true,
      can: msgNone,
    },
  ]
  return [
    {
      id: 'record-care',
      label: 'cr-8-T35, S49, DS-73, DS-74: care team notes for the assistant',
      render: (r) => r.staffPortal.record(vm('assistant', care(true))),
    },
    {
      id: 'record-care-doctor',
      label: 'cr-8-T35, R78: care team notes for Dr Ferdousi: share and take off his own note',
      render: (r) => r.staffPortal.record(vm('drFerdousi', care(false))),
    },
    {
      id: 'record-care-refused',
      label: 'cr-8-T35, BA-66: a note sent empty: the summary and the error beside the box',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', care(true, formOf({ errors: [{ field: 'text', code: 'required' }] }))),
        ),
    },
    {
      id: 'record-care-withdrawn',
      label: 'cr-8-T35, 1.13.0: a change to a withdrawn note: the problem, nothing changed',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', care(true, formOf<'withdrawn'>({ problem: 'withdrawn' }))),
        ),
    },
    {
      id: 'record-private',
      label: 'cr-8-T35, S50, R74: the assistant’s own private notes',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'private',
            form: empty,
            entries: [
              {
                id: 311,
                at: '2026-11-28T13:15:00Z',
                author: by(sec),
                heading: '',
                text: fa
                  ? 'برای هماهنگی عمل، با همسرش تماس بگیرم؛ خودش سخت جواب می‌دهد.'
                  : 'For the operation, phone the spouse; the patient rarely answers.',
                edited: false,
                withdrawn: false,
                shared: false,
                can: { edit: true, withdraw: true, share: false, versions: false },
              },
            ],
          }),
        ),
    },
    {
      id: 'record-private-empty',
      label: 'cr-8-T35, BA-67: no private note yet',
      render: (r) =>
        r.staffPortal.record(vm('assistant', { section: 'private', form: empty, entries: [] })),
    },
    {
      id: 'record-messages',
      label: 'cr-8-T35, S51, R76: messages to colleagues about this record',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'messages',
            form: empty,
            staff: [dr, opt, admin],
            messages: [
              {
                id: 321,
                threadId: 21,
                at: '2026-12-09T07:50:00Z',
                author: by(sec),
                to: dr,
                patient: null,
                text: fa
                  ? 'بیمارستان برای ۲۸ آذر جا دارد. تأیید می‌کنید؟'
                  : 'The hospital has a place on 19 December. Do you agree?',
                edited: false,
                withdrawn: false,
                unread: false,
                can: msgCan,
              },
              {
                id: 322,
                threadId: 21,
                at: '2026-12-09T16:15:00Z',
                author: by(dr),
                to: sec,
                patient: null,
                text: fa
                  ? 'بله. به بیمار بگویید آزمایش‌ها را تا ۲۵ آذر بیاورد.'
                  : 'Yes. Ask the patient to bring the tests by 16 December.',
                edited: false,
                withdrawn: false,
                unread: true,
                can: msgNone,
              },
              {
                id: 323,
                threadId: 22,
                at: '2026-11-28T12:00:00Z',
                author: by(opt),
                to: null,
                patient: null,
                text: fa
                  ? 'عینک فعلی بیمار دو سال پیش نوشته شده است.'
                  : 'The patient’s glasses were prescribed two years ago.',
                edited: false,
                withdrawn: false,
                unread: false,
                can: msgNone,
              },
            ],
          }),
        ),
    },
    {
      id: 'record-messages-refused',
      label: 'cr-8-T35: a message without addressee or text',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'messages',
            form: formOf({
              errors: [
                { field: 'to', code: 'required' },
                { field: 'text', code: 'required' },
              ],
            }),
            staff: [dr, opt, admin],
            messages: [],
          }),
        ),
    },
    {
      id: 'record-messages-refused-typed',
      label:
        'bugs cr-8-sit9-accessibility-1, -mobile-1 (1.17.0): a message from the record with no addressee: the record section again, the text kept',
      render: (r) =>
        r.staffPortal.record(
          vm('drFerdousi', {
            section: 'messages',
            form: formOf({
              values: {
                to: '',
                text: fa ? 'لطفاً با بیمار تماس بگیرید.' : 'Please phone the patient.',
              },
              errors: [{ field: 'to', code: 'required' }],
            }),
            staff: [dr, opt, admin],
            messages: [],
          }),
        ),
    },
    {
      id: 'record-care-edit-refused',
      label:
        'bug cr-8-sit9-accessibility-2 (1.17.0): an edit of note 302 sent blank: its edit form open with the error, the new-note box clean',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            care(
              true,
              formOf<'withdrawn'>({
                values: { edit: '302', text: '   ' },
                errors: [{ field: 'text', code: 'required' }],
              }),
            ),
          ),
        ),
    },
    {
      id: 'record-talk-edit-refused',
      label:
        'bug cr-8-sit9-accessibility-2 (1.17.0): an edit of the office’s own message sent blank: its edit form open with the error',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: formOf({
              values: { edit: '331', text: '' },
              errors: [{ field: 'text', code: 'required' }],
            }),
            messages: [
              {
                id: 331,
                at: '2026-12-09T16:30:00Z',
                author: by(sec),
                fromPatient: false,
                mine: true,
                isQuestion: false,
                answered: false,
                text: fa
                  ? 'آزمایش‌ها را روز ویزیت بیاورید.'
                  : 'Bring the tests on the day of the visit.',
                edited: false,
                withdrawn: false,
              },
            ],
            shared: [],
          }),
        ),
    },
    {
      id: 'record-talk',
      label: 'cr-8-T35, S52, R77, R78: the conversation, a question waiting, what the patient sees',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: empty,
            messages: [
              {
                id: 331,
                at: '2026-12-09T16:30:00Z',
                author: by(sec),
                fromPatient: false,
                mine: true,
                isQuestion: true,
                answered: true,
                text: fa
                  ? 'آزمایش‌های پیش از عمل را انجام داده‌اید؟ اگر بله، چه روزی می‌آورید؟'
                  : 'Have you had the tests before the operation? If so, which day will you bring them?',
                edited: false,
                withdrawn: false,
              },
              {
                id: 332,
                at: '2026-12-10T04:45:00Z',
                author: {
                  login: { id: 41, patient: true, name: `${patient.first} ${patient.last}` },
                  actingAdmin: null,
                },
                fromPatient: true,
                mine: false,
                isQuestion: false,
                answered: false,
                text: fa ? 'بله، دوشنبه می‌آورم.' : 'Yes, I will bring them on Monday.',
                edited: false,
                withdrawn: false,
              },
            ],
            shared: [
              {
                id: 301,
                at: '2026-11-28T13:40:00Z',
                sharedAt: '2026-11-28T14:00:00Z',
                author: dr,
                heading: config.portal.note_headings[0]?.key ?? '',
                text: fa
                  ? 'افتادگی پلک بالای راست. جراحی پیشنهاد شد؛ بیمار موافق است.'
                  : 'Drooping right upper eyelid. Surgery suggested; the patient agrees.',
              },
            ],
          }),
        ),
    },
    // (cr-9-T4, DS-92, D43; 1.20.0 body.earlier, body.older) the newest 50 lines with older
    // ones before them, and the earlier pages
    {
      id: 'record-talk-more',
      label: 'cr-9-T4, DS-92: the 50 newest lines, older ones exist: "Earlier messages"',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: empty,
            messages: talkLines(400, 50, '2026-10-01T06:00:00Z', 26),
            shared: [],
            earlier: 400,
          }),
        ),
    },
    {
      id: 'record-talk-older',
      label:
        'cr-9-T4, DS-92 state S13: an earlier page across the Persian new year (both dates with a year on the Persian page), more before it',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: empty,
            messages: talkLines(350, 50, '2026-02-01T06:00:00Z', 24),
            shared: [],
            earlier: 350,
            older: true,
          }),
        ),
    },
    {
      id: 'record-talk-oldest',
      label: 'cr-9-T4, DS-92 state S13: the earliest page, all lines of one day, nothing before it',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: empty,
            messages: talkLines(300, 3, '2026-09-25T05:00:00Z', 1),
            shared: [],
            earlier: null,
            older: true,
          }),
        ),
    },
    {
      id: 'record-talk-older-year',
      label: 'cr-9-T4, DS-92: an earlier page within one year (the year once, at the end)',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', {
            section: 'talk',
            form: empty,
            messages: talkLines(320, 4, '2026-09-25T05:00:00Z', 24 * 20),
            shared: [],
            earlier: 300,
            older: true,
          }),
        ),
    },
    {
      id: 'record-talk-empty',
      label: 'cr-8-T35: nothing said and nothing shared yet',
      render: (r) =>
        r.staffPortal.record(
          vm('assistant', { section: 'talk', form: empty, messages: [], shared: [] }),
        ),
    },
    {
      id: 'record-versions',
      label: 'cr-8-T35, R75, BA-68: the earlier versions of a note',
      render: (r) =>
        r.staffPortal.versions({
          chrome: chromeOf('assistant'),
          kind: 'note',
          back: portalPaths.staff.section(lang, patient.id, 'care'),
          versions: [
            {
              version: 2,
              at: '2026-11-28T13:20:00Z',
              editor: by(sec),
              text: fa
                ? 'بیمار گفت صبح‌ها تا ساعت ۱۱ تلفن جواب می‌دهد.'
                : 'The patient said they answer the phone until 11 in the morning.',
            },
            {
              version: 1,
              at: '2026-11-28T13:10:00Z',
              editor: by(sec),
              text: fa
                ? 'بیمار صبح‌ها تلفن جواب می‌دهد.'
                : 'The patient answers the phone in the morning.',
            },
          ],
        }),
    },
    // (cr-8-T35, S55, DS-76, change request record-section-counts) the counts on the
    // record's section names, the Messages section and one thread
    {
      id: 'record-messages-counts',
      label: 'cr-8-T35, DS-76 (1.16.0): counts on the section names',
      render: (r) =>
        r.staffPortal.record({
          ...vm('assistant', {
            section: 'messages',
            form: empty,
            staff: [dr, opt, admin],
            messages: [thread[1]],
          }),
          counts: { messages: 1, talk: 2, care: 0 },
        }),
    },
    // (cr-11-T47) the messages pages
    ...messageStates({
      lang,
      chromeOf: (who) => portalStaffChromeOf(lang, who)(),
      patient,
      dr,
      opt,
      admin,
      sec,
      thread,
      formOf,
    }),
    // (cr-8-T36, S53, S54, S58; DS-77, DS-85) the visits with their money, the pathway, and the
    // check-ups due
    ...moneyStates(config, lang, vm, by, dr, sec, admin, patient, formOf),
  ]
}

/** (cr-8-T36) The record's visits section for the assistant and the doctor, refused and with
 *  the 409; the pathway for the doctor and the assistant, refused; the check-ups due. */
function moneyStates(
  config: SiteConfig,
  lang: CoreLang,
  vm: (who: 'assistant' | 'drFerdousi', body: StaffRecordVM['body']) => StaffRecordVM,
  by: (login: StaffRef, actingAdmin?: StaffRef | null) => AuthorVM,
  dr: StaffRef,
  sec: StaffRef,
  admin: StaffRef,
  patient: StaffRecordVM['patient'],
  formOf: <P extends string = never>(extra?: Partial<FormState<P>>) => FormState<P>,
): PortalStaffState[] {
  const fa = lang === 'fa'
  const visit = (
    date: string,
    hhmm: string,
    status: VisitStatus,
    extra: Partial<VisitWithMoneyVM> = {},
    can: VisitWithMoneyVM['can'] = { payment: false, fee: false, state: false },
  ): VisitWithMoneyVM => ({
    booking: {
      ...booking(config, at(date, hhmm), {
        id: Number(date.replace(/-/g, '').slice(4)) * 100 + Number(hhmm.slice(0, 2)),
        status: status === 'cancelled' ? 'cancelled' : 'booked',
      }),
      doctor: dr,
      patient,
      visitStatus: status,
      arrivedAt: status === 'arrived' || status === 'in_exam' ? at(date, '16:05') : null,
      patientNumberHint: null,
      surgeryHint: null,
      referralName: '',
      payment: null,
      fee: null,
      bookedBy: 'staff',
    },
    payment: null,
    fee: null,
    can,
    ...extra,
  })
  const visits = (who: 'assistant' | 'drFerdousi'): VisitWithMoneyVM[] => {
    const assistant = who === 'assistant'
    return [
      visit('2026-12-26', '16:30', 'booked', {}, { payment: false, fee: !assistant, state: true }),
      visit(
        '2026-12-12',
        '16:15',
        'arrived',
        {
          fee: {
            kind: 'adjust',
            amount: null,
            percent: 50,
            why: fa ? 'بیمار بازنشسته' : 'retired patient',
            by: by(dr),
          },
        },
        { payment: assistant, fee: false, state: false },
      ),
      visit(
        '2026-11-28',
        '17:00',
        'seen',
        {
          payment: {
            state: 'paid',
            amount: 450_000,
            method: 'card_machine',
            receipt: '881204',
            note: '',
            at: at('2026-11-28', '17:40'),
            by: by(sec),
            corrected: true,
          },
        },
        { payment: assistant, fee: false, state: false },
      ),
      visit('2026-10-04', '16:00', 'seen', {
        fee: {
          kind: 'free',
          amount: null,
          percent: null,
          why: fa ? 'همکار' : 'colleague',
          by: by(dr),
        },
      }),
    ]
  }
  const visitsBody = (
    who: 'assistant' | 'drFerdousi',
    form: FormState<'not_checked_in'> = formOf<'not_checked_in'>(),
  ): StaffRecordVM['body'] => ({ section: 'visits', visits: visits(who), form })
  const events: PathwayEventVM[] = [
    {
      stage: 'surgery_booked',
      at: at('2026-12-09', '16:40'),
      by: by(dr),
      surgeryDate: '2026-12-19',
      place: config.portal.hospitals[0]?.key ?? null,
      procedure: fa ? 'جراحی افتادگی پلک راست' : 'Right eyelid drooping surgery',
    },
    {
      stage: 'recommended',
      at: at('2026-11-28', '17:20'),
      by: by(dr),
      surgeryDate: null,
      place: null,
      procedure: '',
    },
  ]
  const followUps: [FollowUpVM, FollowUpVM, FollowUpVM] = [
    // (cr-9-T4, DS-90; 1.20.0) which check-up, counted from the operation of 19 December 2026
    {
      id: 71,
      kind: 'post_op',
      dueOn: '2026-12-20',
      note: '',
      booking: { id: 990, startsAt: at('2026-12-20', '16:00') },
      interval: 'day_1',
      operatedOn: '2026-12-19',
    },
    {
      id: 72,
      kind: 'post_op',
      dueOn: '2026-12-26',
      note: '',
      booking: null,
      interval: 'week_1',
      operatedOn: '2026-12-19',
    },
    {
      id: 73,
      kind: 'requested',
      dueOn: '2027-01-09',
      note: fa ? 'قطره را تا آن روز ادامه دهید.' : 'Keep using the drops until then.',
      booking: null,
      interval: null,
      operatedOn: null,
    },
  ]
  const pathBody = (
    canSet: boolean,
    form: FormState<never> = formOf(),
    evs: PathwayEventVM[] = events,
  ): StaffRecordVM['body'] => ({
    section: 'path',
    events: evs,
    followUps,
    hospitals: config.portal.hospitals.map((h) => h.key),
    canSet,
    form,
  })
  const [mother, loose] = PATIENT_ROWS
  const chrome = portalStaffChromeOf(lang, 'assistant')()
  return [
    {
      id: 'record-visits',
      label: 'cr-8-T36, S53, DS-77: visits with payment for the assistant',
      render: (r) => r.staffPortal.record(vm('assistant', visitsBody('assistant'))),
    },
    {
      id: 'record-visits-doctor',
      label: 'cr-8-T36, DS-77: the doctor sees no payment form and sets the fee',
      render: (r) => r.staffPortal.record(vm('drFerdousi', visitsBody('drFerdousi'))),
    },
    {
      id: 'record-visits-refused',
      label: 'cr-8-T36: a payment without amount or method',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            visitsBody(
              'assistant',
              formOf<'not_checked_in'>({
                values: { paid: 'paid', amount: '', pay_method: '', receipt: '', note: '' },
                errors: [
                  { field: 'amount', code: 'required' },
                  { field: 'pay_method', code: 'required' },
                ],
              }),
            ),
          ),
        ),
    },
    {
      id: 'record-visits-refused-booking',
      label:
        'change request visits-form-booking (1.17.0): a refused payment opens the form of the visit the server names (28 November), not the first',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            visitsBody(
              'assistant',
              formOf<'not_checked_in'>({
                values: {
                  booking: '112817',
                  paid: 'paid',
                  amount: '',
                  pay_method: '',
                  receipt: '',
                  note: '',
                },
                errors: [{ field: 'amount', code: 'required' }],
              }),
            ),
          ),
        ),
    },
    {
      id: 'record-visits-not-checked-in',
      label: 'cr-8-T36 (1.13.0): a payment for a visit not checked in (409)',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            visitsBody('assistant', formOf<'not_checked_in'>({ problem: 'not_checked_in' })),
          ),
        ),
    },
    {
      id: 'record-path',
      label: 'cr-8-T36, S54, DS-85: the pathway, check-ups and next step for the doctor',
      render: (r) => r.staffPortal.record(vm('drFerdousi', pathBody(true))),
    },
    {
      id: 'record-path-assistant',
      label: 'cr-8-T36, DS-85: the assistant reads the pathway',
      render: (r) => r.staffPortal.record(vm('assistant', pathBody(false))),
    },
    {
      id: 'record-path-operated',
      label: 'bug cr-8-sit10-mobile-1 (1.18.0): "Operated" with its date, place and operation',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'drFerdousi',
            pathBody(true, formOf(), [
              {
                stage: 'operated',
                at: at('2026-12-19', '18:10'),
                by: by(dr),
                surgeryDate: '2026-12-19',
                place: config.portal.hospitals[1]?.key ?? config.portal.hospitals[0]?.key ?? null,
                procedure: fa ? 'جراحی افتادگی پلک راست' : 'Right eyelid drooping surgery',
              },
              ...events,
            ]),
          ),
        ),
    },
    {
      id: 'record-path-refused',
      label: 'cr-8-T36, BA-84: "operation date set" without date or place',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'drFerdousi',
            pathBody(
              true,
              formOf({
                values: {
                  stage: 'surgery_booked',
                  year: '',
                  month: '',
                  day: '',
                  place: '',
                  procedure: '',
                },
                errors: [
                  { field: 'day', code: 'required' },
                  { field: 'place', code: 'required' },
                ],
              }),
            ),
          ),
        ),
    },
    {
      id: 'staff-follow-ups',
      label: 'cr-8-T36, S58, R94: check-ups due, booked or not',
      render: (r) =>
        r.staffPortal.followUps({
          chrome,
          items: [
            { ...followUps[1], patient, doctor: dr },
            {
              id: 74,
              kind: 'post_op',
              dueOn: '2026-12-28',
              note: '',
              booking: { id: 991, startsAt: at('2026-12-28', '16:15') },
              patient: { ...(loose ?? mother ?? patient), tel: null },
              doctor: dr,
            },
          ],
        }),
    },
    {
      id: 'staff-follow-ups-names',
      label:
        'cr-9-T4, DS-90 (MK-50 row 3a): each check-up named, with the operation’s date and its year only in another year of the page’s calendar',
      render: (r) => {
        const row = (
          id: number,
          dueOn: string,
          interval: NonNullable<FollowUpVM['interval']> | null,
          operatedOn: string | null,
          kind: FollowUpVM['kind'] = 'post_op',
        ) => ({
          id,
          kind,
          dueOn,
          note: '',
          booking: null,
          interval,
          operatedOn,
          patient,
          doctor: dr,
        })
        return r.staffPortal.followUps({
          chrome,
          items: [
            // the same year in both calendars: no year
            row(81, '2026-12-26', 'week_1', '2026-12-19'),
            // another Gregorian year, the same Jalali year (1404): the year on the English page only
            row(82, '2026-01-04', 'week_1', '2025-12-28'),
            // another Jalali year (1404, 1405), the same Gregorian year: the year on the Persian page only
            row(83, '2026-04-14', 'month_1', '2026-03-15'),
            // no interval: the plain label, never a date
            row(84, '2026-12-27', null, '2026-12-01'),
            // the operation's date unknown: the interval name alone
            row(85, '2026-12-27', 'month_3', null),
            // asked for by the doctor: never a date
            row(86, '2026-12-29', null, null, 'requested'),
          ],
        })
      },
    },
    {
      id: 'staff-follow-ups-today',
      label:
        'cr-9-T8, bug cr-9-functional-1 (MK-50, DS-90): the operation’s year compared with today (25 December 2026, 4 Dey 1405)',
      render: (r) => {
        const row = (
          id: number,
          dueOn: string,
          interval: 'day_1' | 'week_1' | 'month_1',
          operatedOn: string,
        ) => ({
          id,
          kind: 'post_op' as const,
          dueOn,
          note: '',
          booking: null,
          interval,
          operatedOn,
          patient,
          doctor: dr,
        })
        return r.staffPortal.followUps({
          chrome,
          today: '2026-12-25',
          items: [
            // operated today, the check-up next year: this year's operation, no year
            row(91, '2027-01-01', 'week_1', '2026-12-25'),
            // last year's operation, overdue: the year on both pages (2025, 1403)
            row(92, '2025-03-11', 'day_1', '2025-03-10'),
            // 15 March 2026 is 24 Esfand 1404: this year in English, last year in Persian
            row(93, '2026-04-14', 'month_1', '2026-03-15'),
          ],
        })
      },
    },
    {
      id: 'staff-follow-ups-empty',
      label: 'cr-8-T36: no check-up due',
      render: (r) => r.staffPortal.followUps({ chrome, items: [] }),
    },
    {
      id: 'staff-follow-up-book',
      label:
        'cr-8-T45 (bug cr-8-sit11-mobile-3, DS-84): "Book" on a check-up, the check-up reason chosen',
      // As GET /staff/follow-ups/{fid}/book/ sends it (staff-bookings.ts): the time, the
      // doctor, the record and `reason` = `post-op`.
      render: (r) =>
        r.staff.bookingForm({
          chrome,
          fixedSlot: {
            value: '2026-12-28T16:30',
            startsAt: at('2026-12-28', '16:30'),
            state: 'free',
          },
          choices: [],
          requestId: null,
          doctor: dr,
          patient,
          pick: { q: '', chosen: suggestionOf(patient), results: null, more: false },
          form: formOf({
            values: {
              slot: '2026-12-28T16:30',
              doctor: String(dr.id),
              follow_up: '73',
              patient: String(patient.id),
              first: patient.first,
              last: patient.last,
              tel: patient.tel ?? '',
              reason: 'post-op',
            },
          }),
        }),
    },
  ]
}

/** (cr-8-T19) The day list with the six statuses (DS-67), a booking not linked to a record, a
 *  refused state change (1.9.0 problem), one doctor's day, a refused "go to date"; the check-in
 *  link page (DS-68) with likely records, with none, after a search and refused; the doctors'
 *  hours, and refused. `who` is the assistant or Dr Ferdousi (DS-60: no check-in, cancel,
 *  booking, closing or payment control for a doctor). */
function visitStates(
  config: SiteConfig,
  lang: CoreLang,
  who: 'assistant' | 'drFerdousi',
): PortalStaffState[] {
  const chrome = portalStaffChromeOf(lang, who)()
  const dr1: StaffRef = { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' }
  const opt: StaffRef = {
    id: 3,
    name: lang === 'fa' ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
    role: 'doctor',
    title: 'optometrist',
  }
  const [mother, loose, adult] = PATIENT_ROWS
  const row = (
    hhmm: string,
    status: VisitStatus,
    extra: Partial<BookingRowVM & BookingRowPortalFields> = {},
  ): DayRowVM => ({
    kind: 'booking',
    booking: {
      ...booking(config, at(DAY, hhmm), {
        status: status === 'cancelled' ? 'cancelled' : 'booked',
      }),
      doctor: dr1,
      patient: mother ?? null,
      visitStatus: status,
      canMove: status === 'booked' && who === 'assistant',
      arrivedAt:
        status === 'booked' || status === 'no_show' || status === 'cancelled'
          ? null
          : at(DAY, '16:08'),
      patientNumberHint: null,
      surgeryHint: null,
      referralName: '',
      payment:
        status === 'seen'
          ? { state: 'paid', amount: 450_000 }
          : status === 'arrived'
            ? { state: 'unpaid', amount: null }
            : null,
      fee: null,
      bookedBy: 'guest',
      ...extra,
    },
  })
  // (cr-11-T129, Q23) The records an unlinked visit may belong to; the server sends a doctor null.
  const found = (
    p: PatientRowVM | undefined,
    same: MatchRowVM['same'],
    extra: Partial<MatchRowVM> = {},
  ): MatchRowVM => {
    if (p === undefined) throw new Error('fixture: a patient row')
    return {
      id: p.id,
      number: p.number,
      first: p.first,
      last: p.last,
      birth: p.birth ?? null,
      birthYear: p.birthYear,
      same,
      conflict: false,
      mark: null,
      ...extra,
    }
  }
  const matched = (m: MatchVM) => ({ match: who === 'assistant' ? m : null })
  const likely = matched({
    kind: 'likely',
    count: 1,
    rows: [found(adult, ['number', 'phone', 'name'])],
  })
  const rows: DayRowVM[] = [
    // (bugs cr-8-sit6-functional-1, -2) the doctor's "no charge" and "fee adjusted" on the row;
    // "not paid" as recorded; a checked-in row with no payment says so.
    row('16:00', 'seen', { fee: { kind: 'adjust', amount: null, percent: 30 } }),
    row('16:15', 'in_exam', {
      patient: loose ?? null,
      // (change request row-fee-reason, 1.15.0) the doctor's reason, and who set it.
      fee: {
        kind: 'free',
        amount: null,
        percent: null,
        why: lang === 'fa' ? 'معاینهٔ پس از عمل' : 'check-up after an operation',
        by: { login: dr1, actingAdmin: null },
      },
    }),
    row('16:30', 'arrived', { patient: adult ?? null }),
    row('16:45', 'booked', {
      patient: null,
      name: 'سارا نادری',
      confirmed: false,
      surgeryHint: 'unsure',
      referralName: lang === 'fa' ? 'دکتر نمونه' : 'Dr Sample',
      patientNumberHint: PATIENT_NUMBERS.adult,
      note: SCRIPT_NOTE,
      ...likely,
    }),
    { kind: 'free', slot: `${DAY}T17:00`, startsAt: at(DAY, '17:00'), bookable: true },
    // Confirmed, made at the desk, in Arabic: the row says all three (R31, R34 criterion 6, R35).
    row('17:15', 'booked', { doctor: opt, confirmed: true, source: 'staff', lang: 'ar' }),
    // (bugs cr-8-sit5-regression-1, -functional-2) a person with no phone: no phone link, no
    // "From outside Iran"
    row('17:30', 'no_show', { phone: '', abroad: true }),
    row('17:45', 'cancelled', { patient: null, name: 'علی موسوی', cancelledBy: 'staff' }),
  ]
  const day: StaffDayVM = {
    chrome,
    doctor: null,
    doctors: [dr1, opt],
    date: DAY,
    today: DAY,
    previous: '2026-12-09',
    next: '2026-12-14',
    officeDay: true,
    rows,
    counts: { booked: 6, free: 1, unconfirmed: 1 },
    problem: null,
    form: { token: '', values: {}, errors: [], problem: null },
  }
  // (cr-11-T72) The longest day the 28 kB of a portal page is measured with: 60 bookings of two
  // doctors, with every status and the marks that need action.
  const past = ['seen', 'seen', 'no_show', 'cancelled'] as const
  const busy: DayRowVM[] = Array.from({ length: 60 }, (_, i) => {
    const status =
      i < 12 ? (past[i % 4] ?? 'seen') : i < 14 ? 'in_exam' : i < 18 ? 'arrived' : 'booked'
    const minutes = 16 * 60 + Math.floor(i / 4) * 15
    return row(
      `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`,
      status,
      {
        phone: `+9891200${String(10_000 + i * 137)}`,
        doctor: i % 3 === 0 ? opt : dr1,
        confirmed: i % 4 !== 0,
        ...(i % 5 === 0 ? { patient: null, name: 'سارا نادری', note: SCRIPT_NOTE, ...likely } : {}),
      },
    )
  })
  const unlinked =
    rows[3]?.kind === 'booking' ? (rows[3].booking as BookingRowVM & BookingRowPortalFields) : null
  if (unlinked === null || adult === undefined || loose === undefined)
    throw new Error('fixture: the unlinked row and two patient rows')
  const link = (extra: Partial<StaffLinkVM> = {}): StaffLinkVM => ({
    chrome,
    booking: unlinked,
    likely: [
      {
        ...adult,
        matched: ['name', 'tel', 'number_hint'],
        email: 'maryam.record@example.com',
        kind: 'likely',
        same: ['number', 'phone', 'name'],
      },
      { ...loose, matched: ['name'], email: '', kind: 'possible', same: ['name'] },
    ],
    results: null,
    form: { token: '', values: {}, errors: [], problem: null },
    ...extra,
  })
  const arrived = rows[2]?.kind === 'booking' ? (rows[2].booking as typeof unlinked) : unlinked
  const wrong: Partial<StaffLinkVM> = {
    booking: arrived,
    current: {
      ...adult,
      tel: '+989120000015',
      matched: [],
      email: 'maryam.record@example.com',
      // (1.27.10) as the likely rows have it
      same: ['phone', 'name'],
    },
    likely: [
      { ...loose, matched: ['tel'], email: 'loose@example.com', kind: 'possible', same: ['phone'] },
    ],
    arrives: false,
  }
  const moveFirsts = Array.from({ length: 13 }, (_, i) => monthFirst(lang, i))
  const moveDays: DayVM[] = fixtureWeeks(config, { days: 120, full: [86], closed: [91] })
    .flatMap((w) => w.days)
    .filter((d) => d.date >= (moveFirsts[3] ?? '') && d.date < (moveFirsts[4] ?? ''))
  const moveFree = moveDays[1]?.slots.find((s) => s.state === 'free')?.value ?? ''
  const ref = (x: PatientRowVM) => ({ id: x.id, number: x.number, first: x.first, last: x.last })
  const p = who === 'assistant' ? 'portal-staff' : 'portal-doctor'
  const states: PortalStaffState[] = [
    {
      id: `${p}-visits`,
      label: 'cr-8-T19, DS-67: the day with the six statuses',
      render: (r) => r.staff.day(day),
    },
    {
      // (bugs cr-8-sit5-accessibility-3, -mobile-3) the day list after a row action (P12)
      id: `${p}-visits-saved`,
      label: 'cr-8-T19: the day after a state change, with its one-shot notice',
      render: (r) => r.staff.day({ ...day, chrome: { ...chrome, notice: 'state_set' } }),
    },
    {
      id: `${p}-visits-problem`,
      label: 'cr-8-T19 (1.9.0): "seen" refused, the booking not linked',
      render: (r) => r.staff.day({ ...day, problem: 'not_linked' }),
    },
    {
      id: `${p}-visits-doctor`,
      label: 'cr-8-T19, DS-69: one doctor’s day',
      render: (r) =>
        r.staff.day({
          ...day,
          doctor: dr1,
          rows: rows.filter(
            (x) =>
              x.kind !== 'booking' ||
              x.booking.id !== (rows[5]?.kind === 'booking' ? rows[5].booking.id : 0),
          ),
        }),
    },
    {
      // (bugs cr-8-T29-regression-2 and -3) The optometrist's own list: a routine eye check, a
      // check-up after an operation, and a free time whose actions are the optometrist's.
      id: `${p}-visits-optometrist`,
      label: 'BA-60, BA-61: the optometrist’s day, the routine and post-operation reasons',
      render: (r) =>
        r.staff.day({
          ...day,
          doctor: opt,
          rows: [
            row('16:00', 'booked', { doctor: opt, reason: 'routine' }),
            row('16:20', 'arrived', { doctor: opt, reason: 'post-op', patient: adult }),
            { kind: 'free', slot: `${DAY}T16:40`, startsAt: at(DAY, '16:40'), bookable: true },
          ],
          counts: { booked: 2, free: 1, unconfirmed: 0 },
        }),
    },
    {
      id: `${p}-visits-must-change`,
      label: 'cr-11-T131, BA-146: a linked and an unlinked visit on a day closed over them',
      render: (r) =>
        r.staff.day({
          ...day,
          rows: [
            row('16:00', 'booked', { patient: adult, mustChange: true }),
            row('16:15', 'booked', { patient: null, name: 'سارا نادری', mustChange: true }),
            row('16:30', 'cancelled', { patient: null, name: 'علی موسوی', mustChange: true }),
          ],
        }),
    },
    {
      id: `${p}-visits-match`,
      label: 'cr-11-T129, BA-143, DS-161: possible records, a conflict, an archived one, none',
      render: (r) =>
        r.staff.day({
          ...day,
          rows: [
            row('16:00', 'booked', {
              patient: null,
              name: 'سارا نادری',
              // (BA-93) a name the migration split
              nameCheck: true,
              ...matched({ kind: 'possible', count: 1, rows: [found(mother, ['phone'])] }),
            }),
            row('16:15', 'booked', {
              patient: null,
              name: 'رضا نمونه',
              patientNumberHint: PATIENT_NUMBERS.adult,
              ...matched({
                kind: 'possible',
                count: 4,
                rows: [
                  found(adult, ['number'], { conflict: true }),
                  found(loose, ['name'], { mark: 'duplicate' }),
                  found(mother, ['name'], { mark: 'archived' }),
                ],
              }),
            }),
            row('16:30', 'booked', {
              patient: null,
              name: 'علی موسوی',
              ...matched({ kind: 'none', count: 0, rows: [] }),
            }),
            row('16:45', 'booked', {
              patient: null,
              name: 'مریم نمونه',
              ...matched({
                kind: 'likely',
                count: 1,
                rows: [found(loose, ['phone', 'name'], { mark: 'unverified' })],
              }),
            }),
          ],
        }),
    },
    {
      id: `${p}-visits-closed`,
      label: 'openapi 1.27.11, Q11 c: visits of deleted records among the others',
      render: (r) => {
        const closed = (
          hhmm: string,
          status: VisitStatus,
          extra: Partial<BookingRowVM & BookingRowPortalFields> = {},
        ) =>
          row(hhmm, status, {
            patient: null,
            name: '',
            phone: '',
            note: '',
            email: '',
            canMove: false,
            match: null,
            ...extra,
          })
        return r.staff.day({
          ...day,
          rows: [
            row('16:00', 'seen', { patient: adult }),
            closed('16:15', 'seen', {
              fee: { kind: 'adjust', amount: null, percent: 30, why: '' },
            }),
            closed('16:30', 'arrived', { doctor: opt }),
            closed('16:45', 'cancelled', { cancelledBy: 'staff' }),
            closed('17:00', 'no_show'),
            // What a server might still send with it is not drawn either.
            closed('17:15', 'booked', {
              confirmed: false,
              mustChange: true,
              nameCheck: true,
              surgeryHint: 'yes',
            }),
            row('17:30', 'booked', { patient: loose }),
          ],
        })
      },
    },
  ]
  if (who === 'drFerdousi') return states
  return [
    ...states,
    {
      id: `${p}-visits-busy`,
      label: 'cr-11-T72: a day of 60 bookings and three free times',
      render: (r) =>
        r.staff.day({
          ...day,
          rows: [
            ...busy,
            ...['20:00', '20:15', '20:30'].map((h): DayRowVM => ({
              kind: 'free',
              slot: `${DAY}T${h}`,
              startsAt: at(DAY, h),
              bookable: true,
            })),
          ],
          counts: { booked: 42, free: 3, unconfirmed: 11 },
        }),
    },
    {
      id: `${p}-visits-go-invalid`,
      label: 'cr-8-T19 (1.9.0): "go to date" refused',
      render: (r) =>
        r.staff.day({
          ...day,
          form: {
            token: '',
            values: { year: '1405', month: '13', day: '40' },
            errors: [{ field: 'month', code: 'invalid' }],
            problem: null,
          },
        }),
    },
    {
      id: 'link',
      label: 'cr-8-T19, DS-68: which record is this booking?',
      render: (r) => r.staffPortal.link(link()),
    },
    {
      id: 'link-conflict',
      label:
        'cr-11-T129, R70a, Q23: an archived record without a button; one that has only the typed number',
      render: (r) =>
        r.staffPortal.link(
          link({
            likely: [
              {
                ...loose,
                matched: ['tel'],
                email: '',
                kind: 'possible',
                same: ['phone'],
                archived: true,
              },
              {
                ...adult,
                matched: ['number_hint'],
                email: 'maryam.record@example.com',
                kind: 'possible',
                same: ['number'],
              },
            ],
          }),
        ),
    },
    {
      id: 'link-none',
      label: 'cr-8-T19, DS-68: no likely record, nothing found by the search',
      render: (r) =>
        r.staffPortal.link(
          link({
            likely: [],
            results: [],
            form: { token: '', values: { q: 'ناشناس' }, errors: [], problem: null },
          }),
        ),
    },
    {
      id: 'link-results',
      label: 'cr-11-T89, BA-130: the plain search of the look-up, with the records it found',
      render: (r) =>
        r.staffPortal.link(
          link({
            results: PATIENT_ROWS.slice(0, 3).map((x) => ({ ...x, matched: [], email: '' })),
            form: { token: '', values: { q: 'نمونه' }, errors: [], problem: null },
          }),
        ),
    },
    {
      id: 'link-limited',
      label: 'cr-11-T89, Q17: too many searches (429): the words, no rows, what was typed kept',
      render: (r) =>
        r.staffPortal.link(
          link({
            form: {
              token: '',
              values: { q: 'نمونه' },
              errors: [],
              problem: 'search_limited',
            },
          }),
        ),
    },
    {
      // (bug cr-8-sit5-functional-1, 1.14.0) before the booking's day the button only links
      id: 'link-before-day',
      label: 'R70: link a booking before its day (not checked in)',
      render: (r) => r.staffPortal.link(link({ arrives: false })),
    },
    {
      // (bug cr-8-sit5-regression-4, DS-52) a name with one long word, and no phone
      id: 'link-long-name',
      label: 'DS-52: a long one-word name on the link page',
      render: (r) =>
        r.staffPortal.link(
          link({
            booking: {
              ...unlinked,
              name:
                lang === 'fa'
                  ? 'سارا محمدحسینی‌نژادعبدالرحمانی'
                  : 'Sample Mohammadzadehabdurakhmanov',
              phone: '',
            },
          }),
        ),
    },
    {
      id: 'link-problem',
      label: 'cr-8-T19: the booking is already linked (409)',
      render: (r) =>
        r.staffPortal.link(
          link({ form: { token: '', values: {}, errors: [], problem: 'already_linked' } }),
        ),
    },
    // (cr-11-T146) a visit linked to the wrong record
    {
      id: 'link-again',
      label: 'cr-11-T146, BA-143: link to another record; the record linked now has no button',
      render: (r) => r.staffPortal.link(link(wrong)),
    },
    {
      id: 'link-again-results',
      label: 'cr-11-T146, BA-143: link to another record, after a plain search',
      render: (r) =>
        r.staffPortal.link(
          link({
            ...wrong,
            likely: [],
            results: [{ ...loose, matched: [], email: '' }],
            form: { token: '', values: { q: 'نمونه' }, errors: [], problem: null },
          }),
        ),
    },
    {
      id: 'link-again-seen',
      label: 'cr-11-T146 (409): the visit was seen meanwhile, its link stays',
      render: (r) =>
        r.staffPortal.link(
          link({ ...wrong, form: { token: '', values: {}, errors: [], problem: 'seen' } }),
        ),
    },
    {
      id: 'unlink',
      label: 'cr-11-T146, DS-161: the question before a link is removed, the patient here',
      render: (r) => r.staff.unlink({ chrome, booking: arrived, patient: ref(adult) }),
    },
    {
      id: 'unlink-booked',
      label: 'cr-11-T146: the same question for a visit that is only booked',
      render: (r) =>
        r.staff.unlink({
          chrome,
          booking: { ...arrived, visitStatus: 'booked', arrivedAt: null },
          patient: ref(adult),
        }),
    },
    {
      id: `${p}-visits-relinked`,
      label: 'cr-11-T146, BA-143: the link changed, and the earlier record has the same email',
      render: (r) =>
        r.staff.day({
          ...day,
          chrome: { ...chrome, notice: 'visit_relinked' },
          about: arrived.id,
          checkEmail: ref(loose),
        }),
    },
    {
      id: `${p}-visits-unlinked`,
      label: 'cr-11-T146, BA-143: the link removed, and that record has the same email',
      render: (r) =>
        r.staff.day({
          ...day,
          chrome: { ...chrome, notice: 'visit_unlinked' },
          checkEmail: ref(adult),
        }),
    },
    // (cr-11-T133) a visit to another day, time or doctor
    ...(
      [
        ['move', 'BA-158, DS-185: another time for a visit whose time must change', {}],
        [
          'move-doctor',
          'BA-158: the other calendar, after "show"',
          { doctor: opt.id, form: { values: { doctor: String(opt.id) } } },
        ],
        [
          'move-none',
          'BA-158, DS-185: sent with no time chosen',
          { form: { errors: [{ field: 'slot', code: 'required' }] } },
        ],
        [
          'move-taken',
          'BA-158, DS-185: the time taken meanwhile (409)',
          { form: { problem: 'taken' } },
        ],
        [
          'move-moved',
          'contract 1.27.12: somebody else moved it meanwhile (409), the choice kept',
          { form: { problem: 'moved', values: { slot: moveFree } } },
        ],
        [
          'move-arrived',
          'BA-158: the patient came meanwhile (409): no time to choose',
          { form: { problem: 'already' } },
        ],
      ] as const
    ).map(([id, label, x]): PortalStaffState => ({
      id,
      label: `cr-11-T133, ${label}`,
      render: (r) =>
        r.staff.move({
          chrome,
          booking: { ...unlinked, mustChange: true },
          doctors: [dr1, opt],
          doctor: 'doctor' in x ? x.doctor : dr1.id,
          months: moveFirsts.map((first, i) => ({ first, current: i === 3 })),
          choices: moveDays,
          form: {
            token: '',
            values: {},
            errors: [],
            problem: null,
            ...('form' in x ? (x.form as object) : {}),
          },
        }),
    })),
    {
      id: `${p}-visits-no-show`,
      label:
        'cr-11-sit5-functional-02, R70a: "did not attend" without a record: a likely one, two, none',
      render: (r) =>
        r.staff.day({
          ...day,
          rows: [
            row('16:00', 'no_show', { patient: null, name: 'سارا نادری', ...likely }),
            row('16:15', 'no_show', {
              patient: null,
              name: 'سارا نادری',
              match: {
                kind: 'possible',
                count: 2,
                rows: [found(adult, ['name']), found(loose, ['phone'])],
              },
            }),
            row('16:30', 'no_show', {
              patient: null,
              name: 'علی موسوی',
              match: { kind: 'none', count: 0, rows: [] },
            }),
          ],
        }),
    },
    {
      id: `${p}-visits-cancelled`,
      label: 'cr-11-sit5-accessibility-1: the day list after a visit is cancelled',
      render: (r) => r.staff.day({ ...day, chrome: { ...chrome, notice: 'cancelled' } }),
    },
    {
      id: `${p}-visits-moved`,
      label: 'cr-11-T133, BA-158: the visit moved: whose, to when, with whom, and to phone',
      render: (r) =>
        r.staff.day({
          ...day,
          chrome: { ...chrome, notice: 'visit_moved' },
          about: unlinked.id,
        }),
    },
    {
      id: 'booking-calendars',
      label: 'cr-11-T133, DS-163: the phone booking with the select of calendars and "show"',
      render: (r) =>
        r.staff.bookingForm({
          chrome,
          fixedSlot: null,
          doctor: opt,
          doctors: [dr1, opt],
          choices: moveDays,
          months: moveFirsts.map((first, i) => ({ first, current: i === 3 })),
          requestId: null,
          pick: { q: '', chosen: null, results: null, more: false },
          form: { token: '', values: {}, errors: [], problem: null },
        }),
    },
    // (cr-11-T145) the doctors' table and a doctor's weekly hours
    ...hoursStates(lang, dr1, opt),
    ...historyStates(lang),
  ]
}

/** The ids a doctor's chrome is shown with: the pages a doctor may open (calendar.view and
 *  patients.search), plus closures to show it holds no control. */
const DOCTOR_PAGES = ['day', 'day-empty', 'requests', 'find', 'patients-none', 'week', 'closures']

/** (cr-8-T14a) Every staff state in the portal chrome in `lang`: an assistant's (each state as
 *  `portal-staff-<id>`), a doctor's (`portal-doctor-<id>`, criterion 2) and the admin's requests
 *  page (`portal-admin-requests`, the admin's third requests tab). */
export function portalStaffStates(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const pick = (states: StaffState[], prefix: string, ids: string[]) =>
    states.filter((x) => ids.some((id) => x.id === `${prefix}-${id}`))
  return [
    ...staffStates(config, portalStaffChrome(lang, 'assistant'), 'portal-staff'),
    ...pick(
      staffStates(config, portalStaffChrome(lang, 'drFerdousi'), 'portal-doctor'),
      'portal-doctor',
      DOCTOR_PAGES,
    ),
    ...pick(staffStates(config, portalStaffChrome(lang, 'admin'), 'portal-admin'), 'portal-admin', [
      'requests',
    ]),
    ...recordStates(config, lang),
    ...recordPageStates(config, lang),
    ...visitStates(config, lang, 'assistant'),
    ...visitStates(config, lang, 'drFerdousi'),
    ...adminStates(config, lang),
    ...adminStates2(config, lang),
  ]
}

/** (cr-8-T40 part 1) The admin's home, users (filtered, refused filter, empty), new staff
 *  account (and refused, and 409), and acting (and refused). */
function adminStates(config: SiteConfig, lang: CoreLang): PortalStaffState[] {
  const chrome = portalStaffChromeOf(lang, 'admin')()
  const fa = lang === 'fa'
  const dr: StaffRef = { id: 1, name: config.doctor.name[lang], role: 'doctor', title: 'doctor' }
  const sec: StaffRef = {
    id: 5,
    name: fa ? 'منشی نمونه' : 'Sample Assistant',
    role: 'assistant',
    title: null,
  }
  const empty = { token: 'fixture-token-admin', values: {}, errors: [], problem: null }
  const users: UserRowVM[] = [
    {
      // (1.18.0) the admin's own row: no close button, no "Work as them"
      id: 1,
      name: chrome.me.name,
      role: 'admin',
      title: null,
      signIn: '90001',
      email: chrome.me.signIn,
      status: 'active',
      linked: [],
      createdAt: '2026-09-23T08:00:00Z',
      lastSignInAt: '2026-12-12T08:00:00Z',
    },
    {
      id: 3,
      name: fa ? 'بینایی‌سنج نمونه' : 'Sample Optometrist',
      role: 'doctor',
      title: 'optometrist',
      // (bug cr-8-sit10-functional-4) a staff login signs in with its email, digits and all
      signIn: 'optometrist2@example.com',
      email: 'optometrist2@example.com',
      status: 'must_change',
      linked: [],
      createdAt: '2026-12-05T08:00:00Z',
      lastSignInAt: null,
    },
    {
      id: 5,
      name: sec.name,
      role: 'assistant',
      title: null,
      signIn: '90005',
      email: 'assistant@example.com',
      status: 'active',
      linked: [],
      createdAt: '2026-09-23T08:00:00Z',
      lastSignInAt: '2026-12-12T12:00:00Z',
    },
    {
      id: 41,
      name: fa ? 'مریم نمونه' : 'Maryam Sample',
      role: 'patient',
      title: null,
      signIn: PATIENT_NUMBERS.adult,
      email: 'patient@example.com',
      status: 'locked',
      linked: [PATIENT_NUMBERS.adult, PATIENT_NUMBERS.son],
      // (1.27.9) the same records by name
      linkedRecords: [
        {
          id: 42,
          number: PATIENT_NUMBERS.adult,
          first: fa ? 'مریم' : 'Maryam',
          last: fa ? 'نمونه' : 'Sample',
          relationship: 'self',
        },
        { id: 12, number: PATIENT_NUMBERS.son, ...PORTAL_NAMES.son, relationship: 'child' },
      ],
      createdAt: '2026-10-04T08:00:00Z',
      lastSignInAt: '2026-11-21T08:00:00Z',
    },
    {
      id: 6,
      name: fa ? 'منشی پیشین' : 'Former Assistant',
      role: 'assistant',
      title: null,
      signIn: '90006',
      email: '',
      status: 'disabled',
      linked: [],
      createdAt: '2026-09-23T08:00:00Z',
      lastSignInAt: '2026-11-21T08:00:00Z',
    },
  ]
  const nextVisits: NextVisitVM[] = [
    ['2026-12-12T13:15:00Z', 'سارا', 'نمونه', 'Sara', 'Sample'],
    ['2026-12-12T13:30:00Z', 'رضا', 'آزمون', 'Reza', 'Azmoun'],
    ['2026-12-12T13:45:00Z', 'مینا', 'نمونه', '', ''],
  ].map(([startsAt = '', first = '', last = '', firstEn = '', lastEn = ''], i) => ({
    bookingId: 301 + i,
    startsAt,
    name: { first, last, firstEn, lastEn },
    doctor: dr,
  }))
  const profile: ProfileFactsVM = {
    id: 41,
    nameFa: { first: 'مریم', last: 'نمونه' },
    nameEn: { first: 'Maryam', last: 'Sample' },
    role: 'patient',
    title: null,
    signIn: PATIENT_NUMBERS.adult,
    email: 'patient@example.com',
    phone: { e164: PHONES.mobile, cc: '98' },
    status: 'active',
    createdAt: '2026-10-04T08:00:00Z',
    lastSignInAt: '2026-12-11T16:20:00Z',
    linked: [
      {
        id: 42,
        number: PATIENT_NUMBERS.adult,
        first: fa ? 'مریم' : 'Maryam',
        last: fa ? 'نمونه' : 'Sample',
      },
    ],
  }
  const usersVM = (extra: Partial<AdminUsersVM> = {}): AdminUsersVM => ({
    chrome,
    rows: users,
    page: 1,
    pages: 3,
    total: 124,
    filter: {},
    ...extra,
  })
  return [
    // (cr-11-T38, R98, DS-113) the homes of cards: the admin's with work waiting and with none
    {
      id: 'admin-home',
      label: 'cr-11-T38: the admin home of cards, what waits first',
      render: (r) =>
        r.admin.home({
          chrome,
          openRequests: [],
          counts: { admin: 1, doctor: 3, assistant: 2, patient: 214 },
          cards: homeCards(ADMIN_CARDS, { visits: 8, messages: 3, requests: 4 }),
        }),
    },
    {
      id: 'admin-home-must-change',
      label: 'cr-11-T131, DS-113: visits that must change are the first card',
      render: (r) =>
        r.admin.home({
          chrome,
          openRequests: [],
          counts: { admin: 1, doctor: 3, assistant: 2, patient: 214 },
          cards: homeCards(ADMIN_CARDS, { visits: 8, messages: 3, requests: 4 }),
          mustChange: { count: 2, first: '2026-12-16' },
        }),
    },
    {
      id: 'admin-home-empty',
      label: 'cr-11-T38: the admin home with nothing waiting',
      render: (r) =>
        r.admin.home({
          chrome,
          openRequests: [],
          counts: { admin: 1, doctor: 1, assistant: 1, patient: 0 },
          cards: homeCards(ADMIN_CARDS),
        }),
    },
    {
      id: 'assistant-home',
      label: 'cr-11-T38: the assistant home, the next visit on its card',
      render: (r) =>
        r.staffPortal.home({
          chrome: portalStaffChromeOf(lang, 'assistant')(),
          cards: homeCards(['visits', 'patients', 'messages', 'requests', 'follow_ups', 'hours'], {
            visits: 8,
            messages: 2,
            requests: 3,
          }),
          nextVisits: nextVisits.slice(0, 1),
          services: { off: [], allOff: false },
          mustChange: null,
        }),
    },
    {
      id: 'doctor-home',
      label: 'cr-11-T38: the doctor home, three next visits; two keys whose pages are not built',
      render: (r) =>
        r.staffPortal.home({
          chrome: portalStaffChromeOf(lang, 'drFerdousi')(),
          cards: homeCards(
            ['visits', 'patients', 'messages', 'follow_ups', 'my_requests', 'services', 'my_days'],
            { visits: 8, messages: 1, my_requests: 1 },
          ),
          nextVisits,
          services: { off: [], allOff: false },
          mustChange: null,
        }),
    },
    {
      id: 'admin-users',
      label: 'cr-8-T40, S60, DS-80: the users table, page 2 of 3',
      render: (r) => r.admin.users(usersVM({ page: 2, filter: { role: 'assistant', q: '900' } })),
    },
    {
      id: 'admin-users-numbers',
      label: '1.27.9: a server that does not name the linked records yet: their numbers',
      render: (r) =>
        r.admin.users(
          usersVM({
            rows: [
              {
                id: 43,
                name: fa ? 'علی نمونه' : 'Ali Sample',
                role: 'patient',
                title: null,
                signIn: PATIENT_NUMBERS.son,
                email: '',
                status: 'active',
                linked: [PATIENT_NUMBERS.son],
                createdAt: '2026-10-04T08:00:00Z',
                lastSignInAt: '2026-11-21T08:00:00Z',
              },
            ],
          }),
        ),
    },
    {
      id: 'admin-users-refused',
      label: 'cr-8-T40 (1.13.0): a created-from date that is not a date',
      render: (r) =>
        r.admin.users(
          usersVM({
            rows: [],
            pages: 1,
            total: 0,
            filter: { from_year: '1405', from_month: '13', from_day: '40' },
            errors: [{ field: 'from', code: 'invalid' }],
          }),
        ),
    },
    {
      id: 'admin-users-password-refused',
      label:
        'bug cr-8-sit10-mobile-3 (1.18.0): "New password" from the users table without the tick (422)',
      render: (r) =>
        r.admin.users(
          usersVM({
            form: {
              token: '',
              values: { login: '5' },
              errors: [{ field: 'checked', code: 'required' }],
              problem: null,
            },
          }),
        ),
    },
    {
      id: 'admin-users-self',
      label:
        'bug cr-8-sit10-accessibility-1 (1.18.0): closing your own account is refused (409 self)',
      render: (r) =>
        r.admin.users(usersVM({ form: { token: '', values: {}, errors: [], problem: 'self' } })),
    },
    {
      id: 'admin-users-last-admin',
      label: 'bug cr-8-sit10-mobile-4 (1.18.0): the last active administrator (409 last_admin)',
      render: (r) =>
        r.admin.users(
          usersVM({ form: { token: '', values: {}, errors: [], problem: 'last_admin' } }),
        ),
    },
    {
      id: 'admin-users-saved',
      label:
        'bug cr-8-sit10-regression-1 (1.18.0): back on the users page after closing an account',
      render: (r) =>
        r.admin.users(
          usersVM({
            chrome: { ...chrome, notice: 'saved' },
            rows: users.map((u) => (u.id === 5 ? { ...u, status: 'disabled' } : u)),
          }),
        ),
    },
    {
      id: 'admin-new-user',
      label: 'cr-8-T40, S61, R56: a new staff account',
      render: (r) => r.admin.newUser({ chrome, calendarsWithoutLogin: [dr], form: empty }),
    },
    {
      id: 'admin-new-user-refused',
      label: 'cr-8-T40: a new account without names, role or email',
      render: (r) =>
        r.admin.newUser({
          chrome,
          calendarsWithoutLogin: [],
          form: {
            ...empty,
            errors: [
              { field: 'first_fa', code: 'required' },
              { field: 'last_fa', code: 'required' },
              { field: 'first_en', code: 'required' },
              { field: 'last_en', code: 'required' },
              { field: 'role', code: 'required' },
              { field: 'email', code: 'required' },
            ],
          },
        }),
    },
    {
      id: 'admin-new-user-taken',
      label: 'cr-8-T40 (409): the email belongs to another account',
      render: (r) =>
        r.admin.newUser({
          chrome,
          calendarsWithoutLogin: [],
          form: {
            ...empty,
            values: {
              first_fa: 'منشی',
              last_fa: 'نمونه',
              first_en: 'Assistant',
              last_en: 'Sample',
              role: 'assistant',
              email: 'assistant@example.com',
            },
            problem: 'email_taken',
          },
        }),
    },
    // (cr-11-T38, BA-111, DS-121) find, look, reason, start
    {
      id: 'admin-act',
      label: 'cr-11-T38: acting as a user, before a search',
      render: (r) => r.admin.act({ chrome, users: [], searched: false, form: empty }),
    },
    {
      id: 'admin-act-found',
      label: 'cr-11-T38: the users found, one closed and one an admin',
      render: (r) =>
        r.admin.act({
          chrome,
          users,
          searched: true,
          form: { ...empty, values: { q: fa ? 'نمونه' : 'sample', role: '' } },
        }),
    },
    {
      id: 'admin-act-none',
      label: 'cr-11-T38: no user found',
      render: (r) =>
        r.admin.act({
          chrome,
          users: [],
          searched: true,
          form: { ...empty, values: { q: fa ? 'رضایی' : 'rezaei', role: 'patient' } },
        }),
    },
    {
      id: 'admin-act-refused',
      label: 'cr-11-T38 (422): neither a name nor a role',
      render: (r) =>
        r.admin.act({
          chrome,
          users: [],
          searched: false,
          form: { ...empty, values: { q: '' }, errors: [{ field: 'q', code: 'required' }] },
        }),
    },
    {
      id: 'admin-act-limited',
      label: 'cr-11-T38 (429): too many searches in a short time',
      render: (r) =>
        r.admin.act({
          chrome,
          users: [],
          searched: false,
          form: { ...empty, values: { q: fa ? 'نمونه' : 'sample' }, problem: 'search_limited' },
        }),
    },
    {
      id: 'admin-profile',
      label: 'cr-11-T38: a patient login’s profile, with the reason and the start button',
      render: (r) => r.admin.profile({ chrome, profile, canAct: true, form: empty }),
    },
    {
      id: 'admin-profile-refused',
      label: 'cr-11-T38 (422): a short reason',
      render: (r) =>
        r.admin.profile({
          chrome,
          profile,
          canAct: true,
          form: {
            ...empty,
            values: { reason: 'abc' },
            errors: [{ field: 'reason', code: 'too_short' }],
          },
        }),
    },
    {
      id: 'admin-profile-admin',
      label: 'cr-11-T38: the profile of an admin, no form',
      render: (r) =>
        r.admin.profile({
          chrome,
          profile: {
            ...profile,
            id: 9,
            nameFa: { first: 'مدیر', last: 'دوم' },
            nameEn: { first: 'Second', last: 'Admin' },
            role: 'admin',
            signIn: 'admin2@example.com',
            email: 'admin2@example.com',
            phone: null,
            linked: [],
          },
          canAct: false,
          form: empty,
        }),
    },
    {
      id: 'admin-profile-closed',
      label: 'cr-11-T38: the profile of a closed account with no names, no form',
      render: (r) =>
        r.admin.profile({
          chrome,
          profile: {
            ...profile,
            id: 6,
            nameFa: { first: '', last: '' },
            nameEn: { first: '', last: '' },
            role: 'assistant',
            signIn: '90006',
            email: '',
            phone: null,
            status: 'disabled',
            lastSignInAt: null,
            linked: [],
          },
          canAct: false,
          form: empty,
        }),
    },
  ]
}
