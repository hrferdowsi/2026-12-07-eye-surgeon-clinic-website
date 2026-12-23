// The staff gallery (W9; standards section 8, S4): one typed view model per staff view and state
// the design draws (mockups/staff.fa.html, design-spec F8 "States"). With the cr-7 chrome each is
// Persian, under /_gallery/ alone. (cr-8-T14a) portalStaffStates gives every state again in the
// portal chrome, in Persian and English, for an assistant, a doctor and the admin. Fixture data:
// names and numbers from the shared fixtures; a note holding markup proves it renders as text.
import {
  fromSlotValue,
  portalPaths,
  toInstant,
  type BookingRowPortalFields,
  type BookingRowVM,
  type CoreLang,
  type DayRowVM,
  type FormState,
  type PatientRowVM,
  type PortalChromeVM,
  type RequestRowVM,
  type SiteConfig,
  type StaffChromeVM,
  type StaffDayVM,
  type StaffNewPatientVM,
  type StaffRecordVM,
} from '@clinic/shared/core'
import { FIXED_NOW, NAMES, PATIENT_NUMBERS, PHONES, PORTAL_NAMES } from '@clinic/shared/fixtures'
import type { WebRenderer } from '../renderer-core.js'
import type { AnyStaffChrome, WithChrome } from '../pages/staff/view.js'
import { portalChrome } from './portal.js'
import { fixtureWeeks } from './weeks.js'

export interface StaffState {
  id: string
  label: string
  render: (r: Pick<WebRenderer, 'staff'>) => string
}
/** (cr-8-T15a) A portal staff state may use the cr-8 staff renderers too. */
export interface PortalStaffState {
  id: string
  label: string
  render: (r: Pick<WebRenderer, 'staff' | 'staffPortal'>) => string
}

/** What a state changes in the chrome (cr-7 names; the portal chrome maps them). */
export interface ChromeExtra {
  newRequests?: number
  bookingsPaused?: boolean
  requestsPaused?: boolean
  done?: StaffChromeVM['done']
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

const DAY = '2026-12-12'
const cr7Chrome: ChromeOf = (extra = {}): StaffChromeVM => ({
  username: 'office',
  csrf: STAFF_CSRF,
  newRequests: 2,
  bookingsPaused: false,
  requestsPaused: false,
  done: null,
  ...extra,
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
    request({ note: 'از شیراز می‌آیم؛ شنبه‌ها می‌توانم.' }),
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
          patients: PATIENT_ROWS.filter((p) => !p.archived),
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
      id: 'patients-archived',
      label: 'cr-8-T14b, S47: with the tick, archived records too, marked',
      render: (r) =>
        r.staff.find({
          chrome: chrome(),
          form: formState({ values: { q: 'نمونه' } }),
          searched: true,
          bookings: [fresh],
          requests: [],
          patients: PATIENT_ROWS,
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
          form: formState(),
        }),
    },
    {
      id: 'booking-request',
      label: 'R34: a request turned into a booking, the time chosen here',
      render: (r) =>
        r.staff.bookingForm({
          chrome: chrome(),
          fixedSlot: null,
          choices: weeks.flatMap((w) => w.days),
          requestId: 1,
          form: formState({ values: { name: NAMES.fa2, tel: '0912 000 0012', reason: 'eyelids' } }),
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
          requestId: null,
          form: formState({
            problem: 'taken' as const,
            values: { name: NAMES.fa, tel: '0912', child: 'yes', age: '', reason: 'strabismus' },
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
            values: { name: 'ح', tel: '', child: 'no', note: '' },
            errors: [
              { field: 'name', code: 'too_short' },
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
            values: { name: confirmed.name, tel: confirmed.phone, note: '' },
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
      notice: done === 'deleted' ? 'deleted' : null,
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
    login: 'new',
  }
  return [
    {
      id: 'record-new',
      label: 'cr-8-T15a, S44 (R60): create a record, empty',
      render: (r) => r.staffPortal.newPatient(empty),
    },
    {
      id: 'record-new-desk',
      label: 'cr-8-T15a, S44 (R70): create a record at check-in, from the booking',
      render: (r) => r.staffPortal.newPatient({ ...empty, booking: desk }),
    },
    {
      id: 'record-new-errors',
      label: 'cr-8-T15a, S44: sent back: name, contact, national code, date and agreement',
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
              { field: 'consent', code: 'required' },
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
          })),
          form: {
            token: 'fixture-token-new-record-4',
            values: {
              first: 'مریم',
              last: 'حسینی‌تهرانی‌نمونه‌زاده‌پوربهرامی',
              email: 'maryam.hosseini.tehrani1368.sample@example.com',
              consent: 'on',
              login: 'new',
            },
            errors: [],
            problem: null,
          },
          bookingId: null,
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
          })),
          form: {
            token: 'fixture-token-new-record-3',
            values: {
              first: PORTAL_NAMES.mother.first,
              last: PORTAL_NAMES.mother.last,
              tel: '0912 000 0011',
              consent: 'on',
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
  const vm = (who: 'assistant' | 'drFerdousi', body: StaffRecordVM['body']): StaffRecordVM => ({
    chrome: portalStaffChromeOf(lang, who)(),
    patient,
    sections: ['details', 'links'],
    body,
    admin: false,
  })
  const form = (extra: Partial<FormState<never>> = {}): FormState<never> => ({
    token: '',
    values: {},
    errors: [],
    problem: null,
    ...extra,
  })
  const detailsBody = (canEdit: boolean, f = form()): StaffRecordVM['body'] => ({
    section: 'details',
    details,
    form: f,
    canEdit,
    ...lists,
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
      id: 'record-links-problem',
      label: 'cr-8-T15b: linking an account already linked',
      render: (r) =>
        r.staffPortal.record(
          vm(
            'assistant',
            linksBody(true, { problem: 'already_linked', values: { login: parent.login.signIn } }),
          ),
        ),
    },
    {
      id: 'record-links-none',
      label: 'cr-8-T15b, R66: no account linked: the patient’s own account offered',
      render: (r) => r.staffPortal.record(vm('assistant', linksBody(true, {}, []))),
    },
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
  ]
}
