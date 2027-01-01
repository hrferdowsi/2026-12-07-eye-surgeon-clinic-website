// The gallery's states (standards section 8; design-spec "Booking states"): one typed view model
// per state the design draws that can occur. States 01, 02 and 09 are not built (D4); 05 and 08
// are shown by forms.js from the page's templates and are tested with the script (W6).
import type {
  BookingPageVM,
  CheckVM,
  ErrorVM,
  FieldError,
  FieldName,
  FormValues,
  FormState,
  Lang,
  Renderer,
  RequestDoneVM,
  RequestFormVM,
  SiteConfig,
  SwitchesVM,
  TicketVM,
} from '@clinic/shared/core'
import { fromSlotValue, toInstant } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, PHONES, TOKEN, TOKEN_2 } from '@clinic/shared/fixtures'
import { fixtureWeeks, freeSlots } from './weeks.js'

export const VIEW_KEY = 'AAAAAAAAAAAAAAAAAAAAAA'
export const REFERENCE = '48291735'

/** (cr-11-T16) The people of the fixtures as the forms send them now: a first and a last name. */
export const PERSON = {
  fa: { first: 'مریم', last: 'نمونه' },
  en: { first: 'Sample', last: 'Parent' },
} as const

/** Whose details a ticket shows, by its page's language. */
const PATIENT: Record<Lang, { first: string; last: string }> = {
  ...PERSON,
  ar: { first: 'أمينة', last: 'الطائي' },
  tg: PERSON.en,
}

const OMAN = { tel_was: 'IR', tel_country: 'OM', tel_cc: '968', tel: '9000 0011' } as const

/** What was sent, as a refused form gets it back: never the token or the trap (shared-types.ts). */
function sent(body: Readonly<Record<string, string | readonly string[]>>): FormValues {
  const out: FormValues = {}
  for (const [k, v] of Object.entries(body))
    if (k !== 'form_token' && k !== 'company_site' && k !== 'name')
      out[k as FieldName] = typeof v === 'string' ? v : [...v]
  return out
}

function form<P extends string>(token: string, extra: Partial<FormState<P>> = {}): FormState<P> {
  return { token, values: {}, errors: [], problem: null, ...extra }
}

export interface GalleryState {
  /** The gallery address segment, also the test's name for the state. */
  id: string
  /** The design's state number or screen, for the reader of the gallery. */
  label: string
  render: (r: Renderer, lang: Lang) => string
  /** (cr-2) A state of the call request, which only Persian and English pages offer (R43). */
  coreOnly?: true
}

/** (cr-11-T123, Q20) What is on in `lang`: everything but the services whose letters `off` names, `b`
 *  booking, `c` call requests, `a` the abroad form; `?` when the list cannot be read. Arabic and
 *  Tajik pages have no call requests. */
export function switches(lang: Lang, off: string): SwitchesVM {
  const is = (letter: string) => (off === '?' ? 'unknown' : off.includes(letter) ? 'off' : 'on')
  return {
    booking: is('b'),
    call: lang === 'fa' || lang === 'en' ? is('c') : null,
    abroad: is('a'),
  }
}
/** The letter of the second way of a language (R43). */
export const secondWay = (lang: Lang): string => (lang === 'fa' || lang === 'en' ? 'c' : 'a')

/** The ticket of the fixture booking: the fourth free time of the fixture weeks. */
export function fixtureTicket(config: SiteConfig): TicketVM {
  const chosen = freeSlots(fixtureWeeks(config, { closed: [16], full: [9] }))[3]
  const startsAt = chosen?.startsAt ?? FIXED_NOW
  return {
    viewKey: VIEW_KEY,
    reference: REFERENCE,
    startsAt,
    endsAt: toInstant(new Date(Date.parse(startsAt) + config.booking.slot_minutes * 60_000)),
    status: 'booked',
    createdAt: FIXED_NOW,
    abroad: false,
    whom: 'doctor',
    whomName: '',
    details: null,
  }
}

export function galleryStates(config: SiteConfig): GalleryState[] {
  const weeks = fixtureWeeks(config, { closed: [16], full: [9] })
  const free = freeSlots(weeks)
  const first = free[0] ?? null
  const chosen = free[3]
  const filled = { ...sent(BODIES.booking), slot: chosen?.value ?? '', ...PERSON.fa }
  const booking = (
    extra: Partial<BookingPageVM['booking']> = {},
    top: Partial<BookingPageVM> = {},
  ): BookingPageVM => {
    // (cr-11-T18) `request` as the contract still types it: the page must not need it, so the
    // fixture leaves it out, as the server does from cr-11-T13 on.
    const vm: Omit<BookingPageVM, 'request'> = {
      mode: 'times',
      requestFirstCause: null,
      nextFree: first,
      weeks,
      booking: { ...form(TOKEN), nearest: [], earlierViewKey: null, ...extra },
      ...top,
    }
    return vm as BookingPageVM
  }
  const ticket = fixtureTicket(config)
  /** (cr-11-T25, Q6) The browser that booked, within the hour: the patient's details, with an email
   *  of 36 characters. */
  const mine = (lang: Lang, masked = false): TicketVM => {
    const { first, last } = PATIENT[lang]
    return {
      ...ticket,
      details: {
        name: { first, last, firstEn: '', lastEn: '' },
        phone:
          lang === 'en' ? { e164: PHONES.foreign, cc: '968' } : { e164: PHONES.mobile, cc: '98' },
        email: masked ? 'm•••@example.com' : 'test.patient.eye.office1@example.com',
        emailMasked: masked,
      },
    }
  }
  const pair = { ref: REFERENCE, tel: PHONES.mobile }
  const check = (vm: CheckVM) => (r: Renderer, lang: Lang) => r.check(vm, lang)
  /** (cr-11-T26, R27) The matched pair shows the details, the email masked. */
  const matched =
    (step: 'result' | 'confirm' | 'cancelled', canCancel: boolean, extra: Partial<TicketVM> = {}) =>
    (r: Renderer, lang: Lang) =>
      r.check(
        {
          step,
          ticket: { ...mine(lang, true), ...extra },
          canCancel,
          form: form('', { values: pair }),
        },
        lang,
      )
  /** (cr-11-T17) A phone as the three-part field sends it, with a refusal beside one part. */
  const phone = (country: string, cc: string, tel: string, error?: FieldError) =>
    book(
      booking({
        values: { ...filled, tel_was: 'IR', tel_country: country, tel_cc: cc, tel },
        errors: error === undefined ? [] : [error],
      }),
    )
  const req = (vm: RequestFormVM) => (r: Renderer, lang: Lang) => r.requestForm(vm, lang)
  const done = (vm: RequestDoneVM) => (r: Renderer, lang: Lang) => r.requestDone(vm, lang)
  /** (cr-11-T123) The booking page of a language with some of its services off: no times while booking
   *  is one of them or the list cannot be read (Q20). */
  const bookOff =
    (
      off: (lang: Lang) => string,
      extra: Partial<BookingPageVM['booking']> = {},
      top: Partial<BookingPageVM> = {},
    ) =>
    (r: Renderer, lang: Lang) => {
      const code = off(lang)
      const closed: Partial<BookingPageVM> = /[b?]/.test(code)
        ? { mode: 'request_first', requestFirstCause: 'none_free', nextFree: null, weeks: [] }
        : {}
      return r.booking(booking(extra, { ...closed, switches: switches(lang, code), ...top }), lang)
    }
  const reqOff =
    (off: string, extra: Partial<RequestFormVM['form']> = {}) =>
    (r: Renderer, lang: Lang) =>
      r.requestForm(
        { kind: 'call', form: form(TOKEN, extra), whom: 'doctor', switches: switches(lang, off) },
        lang,
      )
  const err = (vm: ErrorVM) => (r: Renderer, lang: Lang) => r.error(vm, lang)
  const book = (vm: BookingPageVM) => (r: Renderer, lang: Lang) => r.booking(vm, lang)

  return [
    { id: 'booking', label: 'S8, S9: whom to see, times, details', render: book(booking()) },
    {
      // (bug cr-8-sit10-regression-2, DS-70) the longest English next free time: a Wednesday
      id: 'booking-next-wednesday',
      label: 'DS-70: the next free time on a Wednesday',
      render: book(
        booking(
          {},
          { nextFree: free.find((x) => new Date(x.startsAt).getUTCDay() === 3) ?? first },
        ),
      ),
    },
    {
      // (cr-9-T4, bug cr-8-regression-p2-8; DS-70, MK-41) the longest English date the clock of
      // the bug gives: Wednesday 29 September, at the latest time of the day
      id: 'booking-next-long',
      label: 'DS-70: the next free time on Wednesday 29 September (the longest English date)',
      render: book(
        booking(
          {},
          {
            nextFree: {
              value: '2027-09-29T17:45',
              startsAt: fromSlotValue('2027-09-29T17:45') ?? '2027-09-29T14:15:00Z',
              state: 'free',
            },
          },
        ),
      ),
    },
    {
      id: 'booking-chosen',
      label: 'S9: a time chosen, sent back with entries kept',
      render: book(booking({ values: filled })),
    },
    {
      id: 'no-free-time',
      label: '03 (R25d): nothing free in 45 days',
      render: book(
        booking(
          {},
          { mode: 'request_first', requestFirstCause: 'none_free', nextFree: null, weeks: [] },
        ),
      ),
    },
    {
      id: 'paused',
      label: '03 (R26a): booking paused for today',
      render: book(booking({}, { mode: 'request_first', requestFirstCause: 'paused' })),
    },
    {
      id: 'taken',
      label: '04 (R25c): the time was taken; the three nearest free times',
      render: book(
        booking({ values: filled, problem: 'taken', nearest: free.slice(4, 7), token: TOKEN_2 }),
      ),
    },
    {
      id: 'invalid',
      label: '06 (R24): summary first, a message beside each field',
      render: book(
        booking({
          values: { ...filled, tel: '0912 000', age: '', consent: '' },
          errors: [
            { field: 'tel', code: 'invalid' },
            { field: 'age', code: 'required' },
            { field: 'consent', code: 'required' },
          ],
        }),
      ),
    },
    {
      id: 'booking-optional-error',
      label: 'BA-138: a wrong email, inside the group of optional fields',
      render: book(
        booking({
          values: { ...filled, email: 'patient@' },
          errors: [{ field: 'email', code: 'invalid' }],
        }),
      ),
    },
    {
      id: 'booking-remembered',
      label: 'BA-138: the patient number this device remembered',
      coreOnly: true,
      render: book(booking({}, { rememberedNumber: '1000014' })),
    },
    {
      id: 'phone-remembered',
      label: 'BA-137: the country this device remembers, with its tick on',
      render: book(booking({}, { phoneCountry: { country: 'IQ', remembered: true } })),
    },
    {
      id: 'phone-unknown',
      label: 'BA-140: a code that belongs to no country, beside the code',
      render: phone('other', '999', '770 123 4567', { field: 'tel_cc', code: 'invalid' }),
    },
    {
      id: 'phone-mismatch',
      label: 'BA-140: without script, a country and the code of another',
      render: phone('IQ', '992', '770 123 4567', { field: 'tel_cc', code: 'mismatch' }),
    },
    {
      id: 'phone-digits',
      label: 'BA-96: letters in the number, sent without script',
      render: phone('IR', '98', '0912 abc', { field: 'tel', code: 'digits' }),
    },
    {
      id: 'phone-limit',
      label: '07 (R26): a third upcoming booking for one number',
      render: book(booking({ values: filled, problem: 'phone_limit' })),
    },
    {
      id: 'under-age',
      label: '10 (R13): under the minimum age, beside the age field',
      render: book(booking({ values: { ...filled, age: '4' }, problem: 'under_age' })),
    },
    {
      id: 'token-reused',
      label: 'D5: the form already booked another time',
      render: book(booking({ values: filled, problem: 'token_reused', earlierViewKey: VIEW_KEY })),
    },
    // (cr-8-T20, cr-11-T18) /booking/routine/, the optometrist's page: Persian and English only
    {
      id: 'booking-routine-refused',
      label: 'R91: the routine reason, sent to /booking/ by a page from before cr-11',
      coreOnly: true,
      render: book(
        booking({ values: { ...filled, reason: 'routine', op: 'unsure' }, problem: 'routine' }),
      ),
    },
    {
      id: 'booking-routine',
      label: '/booking/routine/ (R91): the optometrist’s times',
      coreOnly: true,
      render: book(
        booking({ values: { reason: 'routine' } }, { calendar: 'routine', routineBookable: true }),
      ),
    },
    {
      id: 'booking-routine-phone',
      label: '/booking/routine/ (DS-71): no routine hours, the office number',
      coreOnly: true,
      render: book(
        booking(
          { values: { reason: 'routine' } },
          { calendar: 'routine', routineBookable: false, nextFree: null, weeks: [] },
        ),
      ),
    },
    {
      id: 'booking-routine-none',
      label: '/booking/routine/ (S8b, DS-106): the optometrist has hours and no free time',
      coreOnly: true,
      render: book(
        booking(
          {},
          {
            calendar: 'routine',
            routineBookable: true,
            mode: 'request_first',
            requestFirstCause: 'none_free',
            nextFree: null,
            weeks: [],
          },
        ),
      ),
    },
    {
      id: 'booking-routine-chosen',
      label: '/booking/routine/ (DS-107): a time with the optometrist chosen, entries kept',
      coreOnly: true,
      render: book(booking({ values: filled }, { calendar: 'routine', routineBookable: true })),
    },
    {
      id: 'ticket',
      label: 'S10, 15 (R22): the ticket',
      render: (r, lang) => r.ticket(ticket, lang),
    },
    {
      id: 'ticket-details',
      label: 'S10, 15 (R22, DS-107): the ticket in the browser that booked',
      render: (r, lang) => r.ticket(mine(lang), lang),
    },
    {
      id: 'ticket-must-change',
      label: 'cr-11-T131, R33b, MK-93: the confirmation opened again, its time must change',
      render: (r, lang) => r.ticket({ ...mine(lang), mustChange: true }, lang),
    },
    {
      id: 'ticket-optometrist',
      label: 'S10 (DS-107): the ticket of a visit with the optometrist',
      render: (r, lang) => r.ticket({ ...mine(lang), whom: 'optometrist' }, lang),
      coreOnly: true,
    },
    {
      id: 'ticket-abroad',
      label: 'R22: a booking with a number that is not Iranian',
      render: (r, lang) => r.ticket({ ...ticket, abroad: true }, lang),
    },
    {
      id: 'ticket-cancelled',
      label: 'R27: the ticket of a cancelled booking',
      render: (r, lang) => r.ticket({ ...ticket, status: 'cancelled' }, lang),
    },
    {
      id: 'request',
      coreOnly: true,
      label: 'S11a (R23): "Request a call"',
      render: req({ kind: 'call', form: form(TOKEN), whom: 'doctor' }),
    },
    {
      id: 'request-optometrist',
      coreOnly: true,
      label: 'S11a (R20d): "Request a call" with the optometrist chosen',
      render: req({ kind: 'call', form: form(TOKEN), whom: 'optometrist' }),
    },
    {
      id: 'request-invalid',
      coreOnly: true,
      label: '06 on "Request a call"',
      render: req({
        kind: 'call',
        form: form(TOKEN_2, {
          values: { ...sent(BODIES.request), ...PERSON.fa, tel: '021' },
          errors: [{ field: 'tel', code: 'invalid' }],
        }),
      }),
    },
    {
      id: 'request-optional-error',
      coreOnly: true,
      label: 'BA-138: a wrong email on "Request a call", inside the group of optional fields',
      render: req({
        kind: 'call',
        form: form(TOKEN_2, {
          values: { ...sent(BODIES.request), ...PERSON.fa, email: 'patient@' },
          errors: [{ field: 'email', code: 'invalid' }],
        }),
      }),
    },
    {
      id: 'request-failed',
      coreOnly: true,
      label: 'Request refused by a limit: could not send, phone the office',
      render: req({
        kind: 'call',
        form: form(TOKEN_2, {
          values: { ...sent(BODIES.request), ...PERSON.fa },
          problem: 'failed',
        }),
      }),
    },
    {
      id: 'request-done',
      coreOnly: true,
      label: 'S12: request received',
      render: done({ reference: '30654127', kind: 'call', promise: 'two_working_days' }),
    },
    {
      id: 'request-done-abroad',
      coreOnly: true,
      label: '14 (R23, R15): a number that is not Iranian',
      render: done({ reference: '71523846', kind: 'call', promise: 'abroad_answer' }),
    },
    {
      id: 'abroad-invalid',
      label: '06 on the abroad form',
      render: req({
        kind: 'abroad',
        form: form(TOKEN, {
          values: {
            ...sent(BODIES.abroad),
            ...PERSON.en,
            ...OMAN,
            country: 'other',
            country_other: '',
          },
          errors: [{ field: 'country_other', code: 'required' }],
        }),
      }),
    },
    {
      id: 'abroad-done',
      label: 'S23: abroad request received',
      render: done({ reference: '71523846', kind: 'abroad', promise: 'abroad_answer' }),
    },
    { id: 'check', label: '11 (R27): the form', render: check({ step: 'form', form: form('') }) },
    {
      id: 'check-invalid',
      label: '11: a field missing',
      render: check({
        step: 'form',
        form: form('', {
          values: { ref: '123' },
          errors: [
            { field: 'ref', code: 'invalid' },
            { field: 'tel', code: 'required' },
          ],
        }),
      }),
    },
    {
      id: 'check-not-found',
      label: '11: a wrong pair, one neutral message',
      render: check({ step: 'form', form: form('', { values: pair, problem: 'not_found' }) }),
    },
    {
      id: 'check-limited',
      label: '11: too many wrong tries',
      render: check({ step: 'form', form: form('', { values: pair, problem: 'limited' }) }),
    },
    {
      id: 'check-result',
      label: '11: the booking, with cancel',
      render: matched('result', true),
    },
    {
      id: 'check-must-change',
      label: 'cr-11-T131, R33b, MK-93: the booking, its time must change',
      render: matched('result', true, { mustChange: true }),
    },
    {
      id: 'check-too-late',
      label: '11: inside two hours, phone the office',
      render: matched('result', false),
    },
    {
      id: 'check-confirm',
      label: '11: asked once more',
      render: matched('confirm', true),
    },
    {
      id: 'check-confirm-optometrist',
      label: '11: asked once more, a visit with the optometrist',
      render: matched('confirm', true, { whom: 'optometrist' }),
      coreOnly: true,
    },
    {
      id: 'check-found-cancelled',
      label: '18: a booking that was cancelled before',
      render: matched('result', false, { status: 'cancelled' }),
    },
    {
      id: 'check-cancelled',
      label: '18: after cancelling',
      render: matched('cancelled', false, { status: 'cancelled' }),
    },
    { id: 'not-found', label: '13 (R19): not found', render: err({ status: 404 }) },
    { id: 'fault', label: '13: a fault', render: err({ status: 500 }) },
    // (cr-11-T123; BA-148, BA-159, DS-190, DS-192) Services off, and services nobody can read
    {
      id: 'booking-off',
      label: 'MK-86: online booking off; the second action is on',
      render: bookOff(() => 'b'),
    },
    {
      id: 'booking-off-second',
      label: 'MK-86: online booking off and the second action too',
      render: bookOff((lang) => `b${secondWay(lang)}`),
    },
    {
      id: 'booking-unreadable',
      label: '503: nobody can say whether booking is on',
      render: bookOff(() => '?'),
    },
    {
      id: 'booking-refused',
      label: '409: a booking sent after online booking went off; the entries stay',
      render: bookOff(() => 'b', { values: filled, problem: 'switched_off' }),
    },
    {
      id: 'booking-second-off',
      label: 'MK-87, MK-101: booking on, the second action off: only the call under the times',
      render: bookOff(secondWay),
    },
    {
      id: 'no-free-time-second-off',
      label: '03 with the second action off: only the call',
      render: bookOff(
        secondWay,
        {},
        { mode: 'request_first', requestFirstCause: 'none_free', nextFree: null, weeks: [] },
      ),
    },
    {
      id: 'paused-second-off',
      label: '03 (R26a) with the second action off',
      render: bookOff(secondWay, {}, { mode: 'request_first', requestFirstCause: 'paused' }),
    },
    {
      id: 'booking-routine-off',
      label: '/booking/routine/ with online booking off',
      coreOnly: true,
      render: bookOff(() => 'b', {}, { calendar: 'routine', routineBookable: false }),
    },
    {
      id: 'booking-routine-none-second-off',
      label: '/booking/routine/ (S8b): no free time and no call requests',
      coreOnly: true,
      render: bookOff(
        () => 'c',
        {},
        {
          calendar: 'routine',
          routineBookable: true,
          mode: 'request_first',
          requestFirstCause: 'none_free',
          nextFree: null,
          weeks: [],
        },
      ),
    },
    {
      id: 'request-off',
      label: 'MK-87: call requests off; booking is on',
      coreOnly: true,
      render: reqOff('c'),
    },
    {
      id: 'request-off-booking',
      label: 'MK-87: call requests and booking off',
      coreOnly: true,
      render: reqOff('bc'),
    },
    {
      id: 'request-unreadable',
      label: '503: nobody can say whether call requests are on',
      coreOnly: true,
      render: reqOff('?'),
    },
    {
      id: 'request-refused',
      label: '409: a call request sent after they went off; the entries stay',
      coreOnly: true,
      render: reqOff('c', {
        values: { ...sent(BODIES.request), ...PERSON.fa },
        problem: 'switched_off',
      }),
    },
    {
      id: 'request-others-off',
      label: 'MK-101: "Request a call" while booking and the abroad form are off',
      coreOnly: true,
      render: reqOff('ba'),
    },
    {
      id: 'abroad-refused',
      label: '409: a question sent after the abroad form went off; the entries stay',
      render: (r, lang) =>
        r.requestForm(
          {
            kind: 'abroad',
            form: form(TOKEN, {
              values: { ...sent(BODIES.abroad), ...PERSON.en, ...OMAN },
              problem: 'switched_off',
            }),
            switches: switches(lang, 'a'),
          },
          lang,
        ),
    },
    {
      id: 'request-done-booking-off',
      label: 'S12 while online booking is off: no time to choose',
      coreOnly: true,
      render: (r, lang) =>
        r.requestDone(
          {
            reference: '30654127',
            kind: 'call',
            promise: 'two_working_days',
            switches: switches(lang, 'b'),
          },
          lang,
        ),
    },
    {
      id: 'check-cancelled-booking-off',
      label: '18 while online booking is off: the plain "Book a visit"',
      render: (r, lang) =>
        r.check(
          {
            step: 'cancelled',
            ticket: { ...mine(lang, true), status: 'cancelled' },
            canCancel: false,
            form: form('', { values: pair }),
            switches: switches(lang, 'b'),
          },
          lang,
        ),
    },
  ]
}
