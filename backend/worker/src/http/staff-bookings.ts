// A booking's actions and the booking taken by phone (openapi.yaml /staff/bookings/... and
// /staff/requests/{id}/book/; R32, R34; criterion 7; ported from backend/src/http/staff-bookings.ts).
// Rule 16 staff order: session, Origin, content type and size (app.ts), csrf (staffPost), the
// record (404), fields (422), 409. (cr-8-T17; R68, R91, R92; openapi "(cr-8) Changes to paths
// that already exist") The form books one doctor's calendar: the third form of the new-booking
// path names the doctor (the old one is doctor 1), the POST carries `doctor`; `patient` books for
// a record, whose name and phone fill the form; `op`, `source` and `ref_name` as on the public
// page; `routine` is refused on doctor 1 (422, problem `routine`, openapi 1.9.0). (cr-8-T18, P1)
// Every path also under /en/.
import { bookingRowVM, instantAt, seconds, windowAt } from '@clinic/backend/pure'
import {
  bookingCr8Fields,
  fromSlotValue,
  one,
  parseId,
  paths,
  pickSent,
  portalPaths,
  staffBookingForm,
  tehranDate,
  toSlotValue,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type HeardFrom,
  type PatientRowVM,
  type PatientSuggestionVM,
  type PickVM,
  type StaffBookingFormVM,
  type StaffMoveVM,
  type TehranDate,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { bookFollowUpStatement, openFollowUp, unbookedFollowUp } from '../diary/pathway.js'
import {
  bookingById,
  confirmBooking,
  moveTimeStatement,
  noticeStatement,
  patientById,
  requestById,
  uniqueColumn,
  type BookingRow,
  type PatientRow,
} from '../db/index.js'
import {
  allCalendars,
  calendarOf,
  cancelByStaff,
  doctorRef,
  firstFreeFrom,
  fixedSlot,
  routineCalendar,
  staffBook,
  staffChoices,
  staffMonth,
  staffMonthOpen,
  staffMonths,
  type DoctorCal,
} from '../diary/index.js'
import { slotSecondsOf } from '../diary/hours.js'
import { portalRows } from '../diary/visits.js'
import { rowVM } from '../records/index.js'
import { tell } from './notify.js'
import { nameValues } from './person-values.js'
import { patientPick, suggestionOfRow, typedPerson } from './pick.js'
import { noticeFor, sessionOf } from './portal-staff.js'
import { withCr8Reasons } from './reasons.js'
import { seeOther } from './respond.js'
import {
  chrome,
  dateOf,
  getRedirect,
  idOf,
  inLang,
  notFound,
  onlyMethods,
  page,
  STAFF_LANGS,
  staffGet,
  staffPost,
  withId,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

/** (1.17.0, change request follow-up-book-link) How far on the first free time is looked for. */
const FOLLOW_UP_SEARCH_DAYS = 45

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

type FormInput = Omit<
  StaffBookingFormVM,
  'chrome' | 'form' | 'doctor' | 'patient' | 'pick' | 'choices' | 'months'
> & {
  cal: DoctorCal
  /** (cr-11-T115) With no fixed time: the one day whose free times are offered (after `taken`),
   *  or a day of the month to show; with neither, this month or the next with a free time. */
  day?: TehranDate
  month?: TehranDate
  patient?: PatientRowVM | null
  /** (Q16) The look-up; without it, the record booked for is what is chosen. */
  pick?: PickVM<PatientSuggestionVM>
  values?: FormValues
  errors?: FieldError[]
  problem?: StaffBookingFormVM['form']['problem']
}

const recordValues = (p: PatientRow) => ({
  name: `${p.first_name} ${p.last_name}`.trim(),
  first: p.first_name,
  last: p.last_name,
  first_en: p.first_name_en,
  last_en: p.last_name_en,
})

/** (cr-11-T80, Q16) The visit takes the chosen record's name and phone; what was sent beside it is
 *  ignored. A record without one of them leaves what was typed. */
function withRecord(body: FormBody, record: PatientRow): FormBody {
  const values = recordValues(record)
  const filled: Record<string, string | readonly string[] | undefined> = { ...body }
  // A page from before cr-11 sends the one `name`.
  if (body.name !== undefined) filled.name = values.name
  else if (values.last !== '') {
    for (const key of ['first', 'last', 'first_en', 'last_en'] as const) filled[key] = values[key]
  }
  const tel = record.mobile ?? record.landline
  if (tel !== null) {
    // The stored number carries its own code: the three-part fields are not read with it.
    delete filled.tel_country
    delete filled.tel_cc
    delete filled.tel_was
    filled.tel = tel
  }
  return filled
}

/** (Q16 `clear`) The choice and the typed text go; a typed name is put into the two name fields
 *  when both are empty. */
function withoutChoice(body: FormBody, q: string): FormBody {
  const cleared: Record<string, string | readonly string[] | undefined> = { ...body }
  delete cleared.patient
  delete cleared.patient_q
  const person = typedPerson(q)
  if (person !== null && 'last' in person && !one(body, 'first') && !one(body, 'last')) {
    cleared.first = person.first
    cleared.last = person.last
  }
  return cleared
}

/** A record that may be booked for: live and not archived. */
async function bookable(ctx: Ctx, value: string): Promise<PatientRow | null> {
  const id = parseId(value)
  const record = id === null ? null : await patientById(ctx.db, id)
  return record?.archived_at === null && record.merged_into === null ? record : null
}

/** (Q21) The days, hours and calendar of the closure a cancel keeps: the visit's own doctor. */
const visitAbout = (startsAt: number, endsAt: number, doctorId: number): string[] => {
  // Tehran's clock.
  const [from, to] = [toSlotValue(instantAt(startsAt)), toSlotValue(instantAt(endsAt))]
  return [
    `day=${from.slice(0, 10)}`,
    `hours=${from.slice(11, 16)}-${to.slice(11, 16)}`,
    `doctor=${String(doctorId)}`,
  ]
}

function register(routes: RouteTable, lang: CoreLang): void {
  const L = (path: string) => inLang(lang, path)
  const dayOf = (startsAt: number) => L(paths.staff.day(tehranDate(instantAt(startsAt))))

  /** (Q24) The free times the form offers, and its month buttons. A fixed time offers none. */
  async function times(
    ctx: Ctx,
    vm: FormInput,
  ): Promise<Pick<StaffBookingFormVM, 'choices' | 'months'>> {
    const { db, config, now } = ctx
    const only = vm.fixedSlot === null ? vm.day : tehranDate(vm.fixedSlot.startsAt)
    if (only !== undefined) {
      const choices = vm.fixedSlot === null ? await staffChoices(db, config, now, only, vm.cal) : []
      return { choices, months: staffMonths(config, now, lang, only) }
    }
    const view = await staffMonth(db, config, now, lang, vm.month ?? null, vm.cal)
    return { choices: view.choices, months: staffMonths(config, now, lang, view.shown) }
  }

  /** (1.27.8, DS-163) The calendars beside `show`: offered only when the time is to be chosen. */
  async function calendarsOffered(ctx: Ctx, vm: FormInput) {
    if (vm.fixedSlot !== null) return {}
    const doctors = await activeDoctors(ctx, lang, vm.cal.doctorId)
    return { doctors }
  }

  async function form(ctx: Ctx, status: number, vm: FormInput): Promise<Response> {
    return page(
      status,
      ctx.renderer.staff.bookingForm({
        chrome: await chrome(ctx, lang),
        fixedSlot: vm.fixedSlot,
        ...(await times(ctx, vm)),
        ...(await calendarsOffered(ctx, vm)),
        requestId: vm.requestId,
        doctor: doctorRef(ctx.config, vm.cal.doctor, lang),
        patient: vm.patient ?? null,
        pick: vm.pick ?? {
          q: '',
          chosen: vm.patient ? suggestionOfRow(vm.patient) : null,
          results: null,
          more: false,
        },
        form: {
          token: '',
          values: vm.values ?? {},
          errors: vm.errors ?? [],
          problem: vm.problem ?? null,
        },
      }),
    )
  }

  /** R32: the cancel question as a page (D10). */
  async function question(
    ctx: Ctx,
    status: number,
    id: number,
    errors: FieldError[] = [],
  ): Promise<Response> {
    const booking = await bookingById(ctx.db, id)
    if (booking === null) return notFound(ctx, lang)
    return page(
      status,
      ctx.renderer.staff.confirm({
        chrome: await chrome(ctx, lang),
        action: 'cancel',
        target: { kind: 'booking', booking: bookingRowVM(booking) },
        form: { token: '', values: {}, errors, problem: null },
      }),
    )
  }

  // R32: confirmed once by any account, then for every account.
  const confirmPath = withId((id) => L(paths.staff.confirmBooking(id)))
  getRedirect(routes, confirmPath, L(paths.staff.today()))
  staffPost(routes, confirmPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const booking = id === null ? null : await bookingById(ctx.db, id)
    if (id === null || booking === null) return notFound(ctx, lang)
    // (cr-8-sit3-pen-01, P14) Audited only when this request confirmed it.
    const confirmed = await confirmBooking(ctx.db, id, ctx.now, [
      audit(ctx, 'booking_confirm', {
        patient: { booking: id },
        fields: ['confirmed_at'],
        afterChange: true,
      }),
    ])
    // (Q11 c, d; bug cr-11-sit7-pen-02) No row changed: confirmed already (303, the address is
    // idempotent), or the record was deleted since the visit was read (404).
    if (!confirmed && (await bookingById(ctx.db, id)) === null) return notFound(ctx, lang)
    return seeOther(dayOf(booking.starts_at))
  })
  onlyMethods(routes, confirmPath, true)

  const cancelPath = withId((id) => L(paths.staff.cancelBooking(id)))
  staffGet(routes, cancelPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    return id === null ? notFound(ctx, lang) : question(ctx, 200, id)
  })
  staffPost(routes, cancelPath, 'visits.check_in', async ({ ctx, params, body, session }) => {
    const id = idOf(params.id)
    const found = id === null ? null : await bookingById(ctx.db, id)
    if (id === null || found === null) return notFound(ctx, lang)
    const free = one(body, 'free')
    if (free !== 'open' && free !== 'closed') {
      return question(ctx, 422, id, [{ field: 'free', code: free === '' ? 'required' : 'invalid' }])
    }
    const result = await cancelByStaff(
      ctx.db,
      ctx.now,
      id,
      free === 'closed',
      session.actingAs ?? session.loginId,
      // (cr-8-sit3-pen-01, P14) After the cancel (and its closure): one line each, only when the
      // cancel changed the booking.
      [
        audit(ctx, 'booking_cancel', {
          patient: { booking: id },
          fields: ['status'],
          afterChange: true,
        }),
        // (cr-11-T158) The closure is over the visit's own time, for its own doctor only.
        ...(free === 'closed'
          ? [
              audit(ctx, 'closure_create', {
                about: visitAbout(found.starts_at, found.ends_at, found.doctor_id),
                afterChange: true,
              }),
            ]
          : []),
      ],
    )
    if (result.kind === 'none') return notFound(ctx, lang)
    const b = result.booking
    if (result.kind === 'cancelled') {
      // (bug cr-11-sit5-accessibility-1) The day list says the visit was cancelled.
      await noticeFor(ctx, 'cancelled').run()
      tell(ctx.log, () => {
        ctx.notify.bookingCancelled({
          bookingId: b.id,
          reference: b.reference,
          startsAt: instantAt(b.starts_at),
          by: 'staff',
        })
      })
    }
    return seeOther(dayOf(b.starts_at))
  })
  onlyMethods(routes, cancelPath, true)

  // R34: the form opened from a free row; a time booked or closed meanwhile shows that day's free
  // times instead. The builder drops the colon of a time, so the pattern is made from a sample.
  // (cr-8) A third segment names the doctor; without it, doctor 1.
  // (cr-11-T115, Q24) The form on the month that holds `date`, for one doctor. Registered before
  // the free-row paths below, whose pattern would take it too.
  const monthPath = portalPaths.staff
    .newBookingMonth(lang, 'date', 1)
    .replace('/date/1/', '/:date/:doctor/')
  staffGet(routes, monthPath, 'visits.check_in', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    const doctorId = idOf(params.doctor)
    if (date === null || doctorId === null || !staffMonthOpen(ctx.config, ctx.now, lang, date)) {
      return notFound(ctx, lang)
    }
    const cal = await calendarOf(ctx.db, ctx.config, doctorId)
    if (cal === null) return notFound(ctx, lang)
    return form(ctx, 200, {
      cal,
      fixedSlot: null,
      month: date,
      requestId: null,
      values: { doctor: String(cal.doctorId) },
    })
  })
  onlyMethods(routes, monthPath, false)

  const newPath = L(paths.staff.newBooking('date', '0000')).replace('/date/0000/', '/:date/:time/')
  const openForm = async (ctx: Ctx, params: Readonly<Record<string, string>>) => {
    const date = dateOf(params.date)
    const raw = params.time ?? ''
    const time = /^[0-2]\d[0-5]\d$/.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2)}` : null
    const doctorId = params.doctor === undefined ? 1 : idOf(params.doctor)
    if (date === null || time === null || doctorId === null) return notFound(ctx, lang)
    const cal = await calendarOf(ctx.db, ctx.config, doctorId)
    if (cal === null) return notFound(ctx, lang)
    const slot = await fixedSlot(ctx.db, ctx.config, ctx.now, date, time, cal)
    if (slot.kind === 'none') return notFound(ctx, lang)
    const doctor = String(cal.doctorId)
    if (slot.kind === 'taken') {
      return form(ctx, 200, {
        cal,
        fixedSlot: null,
        day: date,
        requestId: null,
        values: { doctor },
        problem: 'taken',
      })
    }
    return form(ctx, 200, {
      cal,
      fixedSlot: slot.slot,
      requestId: null,
      values: { slot: slot.slot.value, doctor },
    })
  }
  staffGet(routes, newPath, 'visits.check_in', ({ ctx, params }) => openForm(ctx, params))
  onlyMethods(routes, newPath, false)
  const newDoctorPath = `${newPath}:doctor/`
  staffGet(routes, newDoctorPath, 'visits.check_in', ({ ctx, params }) => openForm(ctx, params))
  onlyMethods(routes, newDoctorPath, false)

  // (1.17.0, change request follow-up-book-link; R94, BA-85) "Book" on the follow-ups list: the
  // booking form of the follow-up's doctor (doctor 1 before a booking, as the list shows) at the
  // first free time on or after the due date and now, within 45 days, with the follow-up and the
  // record filled in. No free time: that doctor's day at the due date (or today). An unknown,
  // cleared or booked follow-up, or a record merged, deleted or archived: 404 (P9).
  const followUpBook = `${portalPaths.staff.followUps(lang)}:fid/book/`
  staffGet(routes, followUpBook, 'visits.check_in', async ({ ctx, params }) => {
    const fid = idOf(params.fid)
    const f = fid === null ? null : await unbookedFollowUp(ctx.db, fid)
    const record = f === null ? null : await patientById(ctx.db, f.patient_id)
    // patientById reads no deleted record.
    if (f === null || record?.merged_into !== null || record.archived_at !== null) {
      return notFound(ctx, lang)
    }
    const cal = await calendarOf(ctx.db, ctx.config, 1)
    if (cal === null) return notFound(ctx, lang)
    const slot = await firstFreeFrom(
      ctx.db,
      ctx.config,
      ctx.now,
      f.due_on,
      cal,
      FOLLOW_UP_SEARCH_DAYS,
    )
    if (slot === null) {
      const today = windowAt(ctx.config, ctx.now).today
      return seeOther(L(paths.staff.day(f.due_on > today ? f.due_on : today)))
    }
    // P14: the form shows the record's name and phone.
    await audit(ctx, 'open', { patient: record.id }).run()
    return form(ctx, 200, {
      cal,
      patient: rowVM(record),
      fixedSlot: slot,
      requestId: null,
      values: {
        slot: slot.value,
        doctor: String(cal.doctorId),
        follow_up: String(f.id),
        patient: String(record.id),
        ...recordValues(record),
        tel: record.mobile ?? record.landline ?? '',
        reason: f.kind === 'post_op' ? 'post-op' : '',
      },
    })
  })
  onlyMethods(routes, followUpBook, false)

  // R34: a request turned into a booking, its details filled in, the time chosen.
  const bookRequestPath = withId((id) => L(paths.staff.bookRequest(id)))
  staffGet(routes, bookRequestPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const r = id === null ? null : await requestById(ctx.db, id)
    if (r === null) return notFound(ctx, lang)
    // (cr-11, Q5) A request for the optometrist opens on their times, when they have hours.
    const chosen =
      r.whom === 'optometrist' ? await routineCalendar(ctx.db, ctx.config, ctx.now) : null
    const cal = chosen ?? (await calendarOf(ctx.db, ctx.config, 1))
    if (cal === null) return notFound(ctx, lang)
    return form(ctx, 200, {
      cal,
      fixedSlot: null,
      requestId: r.id,
      values: {
        ...nameValues(r),
        tel: r.phone ?? '',
        reason: r.reason,
        note: r.note,
        ...(chosen === null ? {} : { doctor: String(chosen.doctorId) }),
      },
    })
  })
  onlyMethods(routes, bookRequestPath, false)

  getRedirect(routes, L(paths.staff.bookings()), L(paths.staff.today()))
  staffPost(
    routes,
    L(paths.staff.bookings()),
    'visits.check_in',
    async ({ ctx, body, session }) => {
      const requestId = idOf(one(body, 'request_id'))
      if (requestId !== null && (await requestById(ctx.db, requestId)) === null) {
        return notFound(ctx, lang)
      }
      // (1.27.8, DS-163) `show` as a submit value: the times of `doctor`, nothing saved. It wins
      // over every other field.
      const show = one(body, 'show') !== ''
      // (cr-11-T115, Q24) `month` as a submit value: that month, everything kept, nothing saved.
      const monthText = show ? '' : one(body, 'month')
      const month = dateOf(monthText)
      if (
        monthText !== '' &&
        (month === null || !staffMonthOpen(ctx.config, ctx.now, lang, month))
      ) {
        return notFound(ctx, lang)
      }
      // (cr-11-T80, Q16) The record booked for: chosen, searched for or cleared. An unknown,
      // archived, merged or sealed one is refused.
      const sentPick = pickSent(body, 'patient')
      const picked = show ? { ...sentPick, act: null, error: null } : sentPick
      const record =
        picked.act === 'find' || picked.act === 'clear' ? null : await bookable(ctx, picked.value)
      const patientId = record?.id ?? null
      // Only the form sent as usual books; `find`, `clear`, `pick`, `month` and `show` save
      // nothing.
      const saving = picked.act === null && month === null && !show
      const refused: FieldError[] = [
        ...((picked.value !== '' && saving && record === null) ||
        (picked.act === 'pick' && record === null)
          ? [{ field: 'patient' as const, code: 'invalid' as const }]
          : []),
        ...(picked.error === null ? [] : [{ field: 'patient' as const, code: picked.error }]),
      ]
      // (cr-8-T32, R94) Booking a follow-up from the list: an open one of this record, else 404.
      const followUpText = one(body, 'follow_up')
      const followUp = followUpText === '' ? null : parseId(followUpText)
      if (
        saving &&
        followUpText !== '' &&
        (followUp === null ||
          patientId === null ||
          !(await openFollowUp(ctx.db, followUp, patientId)))
      ) {
        return notFound(ctx, lang)
      }
      const sent: FormBody =
        picked.act === 'clear'
          ? withoutChoice(body, picked.q)
          : record === null
            ? body
            : withRecord(body, record)
      // (cr-8) The calendar: `doctor` names it, doctor 1 when empty; an unknown one is a field error.
      const doctorText = one(body, 'doctor')
      const doctorId = doctorText === '' ? 1 : parseId(doctorText)
      const cal = doctorId === null ? null : await calendarOf(ctx.db, ctx.config, doctorId)
      const main = cal ?? (await calendarOf(ctx.db, ctx.config, 1))
      if (main === null) throw new Error('doctor 1 is missing')
      const parsed = withCr8Reasons(sent, (b) => staffBookingForm(ctx.config, b))
      const cr8 = bookingCr8Fields(sent)
      const source = one(body, 'source')
      const heardFrom = HEARD_FROM.find((h) => h === source) ?? null
      const values: FormValues = {
        ...cr8.values,
        ...parsed.values,
        doctor: doctorText,
        ...(heardFrom === null ? {} : { source: heardFrom }),
        ...(patientId === null ? {} : { patient: String(patientId) }),
        ...(followUp === null ? {} : { follow_up: String(followUp) }),
      }
      // Another calendar has other times: the one chosen is dropped.
      if (show) delete values.slot
      const errors: FieldError[] = [
        ...(parsed.ok ? [] : parsed.errors),
        ...(cr8.ok ? [] : cr8.errors),
        ...(cal === null ? [{ field: 'doctor' as const, code: 'invalid' as const }] : []),
        ...refused,
      ]
      // openapi 1.9.0: `routine` is refused on doctor 1 as on the public page, 422 problem `routine`.
      const routine = parsed.ok && parsed.data.reason === 'routine' && main.doctorId === 1
      const patient = record === null ? null : rowVM(record)
      // The form again, everything typed kept: the time stays set while it is still free;
      // otherwise every free time is offered.
      const again = async (
        status: number,
        fieldErrors: FieldError[],
        problem: StaffBookingFormVM['form']['problem'],
        pick?: PickVM<PatientSuggestionVM>,
      ) => {
        const value = typeof parsed.values.slot === 'string' ? parsed.values.slot : ''
        const asked = fromSlotValue(value)
        // (1.27.7, Q24) The month on screen, when the form says which; a bad value is passed over.
        const held = dateOf(one(body, 'shown_month'))
        const onScreen =
          held !== null && staffMonthOpen(ctx.config, ctx.now, lang, held) ? held : null
        // Another month was asked for, or the month on screen is shown again: the time is chosen
        // from that month.
        const slot =
          show || asked === null || month !== null || onScreen !== null
            ? null
            : await fixedSlot(ctx.db, ctx.config, ctx.now, tehranDate(asked), value.slice(11), main)
        // The month shown stays that of the time chosen in it.
        const shown = month ?? onScreen ?? (asked === null ? null : tehranDate(asked))
        return form(ctx, status, {
          cal: main,
          patient,
          ...(pick === undefined ? {} : { pick }),
          fixedSlot: slot?.kind === 'free' ? slot.slot : null,
          ...(shown !== null && staffMonthOpen(ctx.config, ctx.now, lang, shown)
            ? { month: shown }
            : {}),
          requestId,
          values,
          errors: fieldErrors,
          problem,
        })
      }
      if (month !== null || show) {
        // The look-up stays as it was: the record chosen, or the text typed for one.
        const pick =
          record === null ? { q: picked.q, chosen: null, results: null, more: false } : undefined
        return show && cal === null
          ? again(422, [{ field: 'doctor', code: 'invalid' }], null, pick)
          : again(200, [], null, pick)
      }
      if (!saving) {
        const { pick, limited } = await patientPick(ctx, picked, record, picked.act === 'find')
        if (limited) return again(429, [], 'search_limited', pick)
        // P14: the form now shows the record's phone.
        if (picked.act === 'pick' && record !== null) {
          await audit(ctx, 'open', { patient: record.id }).run()
        }
        return again(refused.length > 0 ? 422 : 200, refused, null, pick)
      }
      if (!parsed.ok || !cr8.ok || errors.length > 0 || routine) {
        // Text typed and nobody chosen: the rows of that text, to choose from.
        const found = picked.error === 'choose' ? await patientPick(ctx, picked, null, true) : null
        return again(
          422,
          errors,
          found?.limited === true ? 'search_limited' : routine ? 'routine' : null,
          found?.pick ??
            (record === null
              ? { q: picked.q, chosen: null, results: null, more: false }
              : undefined),
        )
      }
      const result = await staffBook(ctx.db, ctx.config, ctx.now, parsed.data, {
        cal: main,
        patientId,
        surgeryHint: cr8.data.surgeryHint,
        heardFrom,
        referralName: cr8.data.referralName,
        bookedBy: session.actingAs ?? session.loginId,
        // (cr-8-sit3-pen-01, P14) Written with the booking, or not at all.
        after: [audit(ctx, 'booking_create', { patient: patientId, afterChange: true })],
      })
      switch (result.kind) {
        case 'no_request':
          return notFound(ctx, lang)
        case 'taken': {
          // BA-60: another booking holds this doctor's time.
          const asked = fromSlotValue(parsed.data.slot)
          const held = dateOf(one(body, 'shown_month'))
          return form(ctx, 409, {
            cal: main,
            patient,
            fixedSlot: null,
            ...(held !== null && staffMonthOpen(ctx.config, ctx.now, lang, held)
              ? { month: held }
              : asked === null
                ? {}
                : { day: tehranDate(asked) }),
            requestId,
            values,
            problem: 'taken',
          })
        }
        case 'booked': {
          // R94: the follow-up is booked ("booking one marks it booked"), still guarded.
          if (followUp !== null && patientId !== null) {
            await bookFollowUpStatement(ctx.db, followUp, patientId, result.id).run()
          }
          const made = await bookingById(ctx.db, result.id)
          if (made) {
            tell(ctx.log, () => {
              ctx.notify.bookingCreated({
                bookingId: made.id,
                reference: made.reference,
                startsAt: instantAt(made.starts_at),
              })
            })
          }
          // (1.20.0, bug cr-8-accessibility-p3-1) The day list says the booking was made.
          await noticeFor(ctx, 'booked').run()
          return seeOther(L(paths.staff.day(result.date)))
        }
      }
    },
  )
}

/** The calendars a form may change to: the active ones, and the one on screen. */
async function activeDoctors(ctx: Ctx, lang: CoreLang, shown: number | null = null) {
  const calendars = await allCalendars(ctx.db, ctx.config)
  return calendars
    .filter((c) => c.doctor.active === 1 || c.doctorId === shown)
    .map((c) => doctorRef(ctx.config, c.doctor, lang))
}

/** (cr-11-T116; openapi.yaml /staff/bookings/{id}/time/, Q22, BA-158) A visit moved to another
 *  free time, one month at a time: only one that is booked and has not arrived. */
function registerMove(routes: RouteTable, lang: CoreLang): void {
  const path = withId((id) => portalPaths.staff.time(lang, id))
  const dayOf = (startsAt: number) => inLang(lang, paths.staff.day(tehranDate(instantAt(startsAt))))

  async function movePage(
    ctx: Ctx,
    status: number,
    booking: BookingRow,
    cal: DoctorCal,
    view: {
      month: TehranDate | null
      values?: FormValues
      errors?: FieldError[]
      problem?: StaffMoveVM['form']['problem']
    },
  ): Promise<Response> {
    const { db, config, now } = ctx
    const [rows, doctors, times, head] = await Promise.all([
      portalRows(db, config, lang, [booking], sessionOf(ctx).role),
      activeDoctors(ctx, lang),
      staffMonth(db, config, now, lang, view.month, cal),
      chrome(ctx, lang),
    ])
    const [row] = rows
    if (row === undefined) return notFound(ctx, lang)
    return page(
      status,
      ctx.renderer.staff.move({
        chrome: head,
        booking: row,
        doctors,
        doctor: cal.doctorId,
        months: staffMonths(config, now, lang, times.shown),
        choices: times.choices,
        form: {
          token: '',
          values: view.values ?? { doctor: String(cal.doctorId) },
          errors: view.errors ?? [],
          problem: view.problem ?? null,
        },
      }),
    )
  }

  staffGet(routes, path, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const booking = id === null ? null : await bookingById(ctx.db, id)
    if (booking === null) return notFound(ctx, lang)
    if (moveRefusal(booking) !== null) return seeOther(dayOf(booking.starts_at))
    const cal = await calendarOf(ctx.db, ctx.config, booking.doctor_id)
    if (cal === null) return notFound(ctx, lang)
    return movePage(ctx, 200, booking, cal, { month: null })
  })

  staffPost(routes, path, 'visits.check_in', async ({ ctx, params, body }) => {
    const id = idOf(params.id)
    const booking = id === null ? null : await bookingById(ctx.db, id)
    if (booking === null) return notFound(ctx, lang)
    // (1.27.8) `show` wins over every other field, as on the booking form.
    const show = one(body, 'show') !== ''
    const monthText = show ? '' : one(body, 'month')
    const month = dateOf(monthText)
    if (monthText !== '' && (month === null || !staffMonthOpen(ctx.config, ctx.now, lang, month))) {
      return notFound(ctx, lang)
    }
    const doctorText = one(body, 'doctor')
    const doctorId = doctorText === '' ? booking.doctor_id : parseId(doctorText)
    const asked = doctorId === null ? null : await calendarOf(ctx.db, ctx.config, doctorId)
    const known = asked?.doctor.active === 1 ? asked : null
    const cal = known ?? (await calendarOf(ctx.db, ctx.config, booking.doctor_id))
    if (cal === null) return notFound(ctx, lang)
    const slot = one(body, 'slot')
    const start = fromSlotValue(slot)
    // The month stays the one on screen, else that of the time chosen.
    const held = dateOf(one(body, 'shown_month'))
    const shown =
      month ??
      (held !== null && staffMonthOpen(ctx.config, ctx.now, lang, held) ? held : null) ??
      (start === null || !staffMonthOpen(ctx.config, ctx.now, lang, tehranDate(start))
        ? null
        : tehranDate(start))
    const values: FormValues = {
      doctor: doctorText,
      ...(slot === '' || show ? {} : { slot }),
    }
    const again = (
      status: number,
      visit: BookingRow,
      more: { errors?: FieldError[]; problem?: StaffMoveVM['form']['problem'] } = {},
    ) => movePage(ctx, status, visit, cal, { month: shown, values, ...more })

    const refusal = moveRefusal(booking)
    if (refusal !== null) return again(409, booking, { problem: refusal })
    if (known === null)
      return again(422, booking, { errors: [{ field: 'doctor', code: 'invalid' }] })
    // Another month, or the doctor's "show" button: that choice, and nothing saved.
    if (month !== null || show) return again(200, booking)
    if (slot === '') return again(422, booking, { errors: [{ field: 'slot', code: 'required' }] })
    const found =
      start === null
        ? ({ kind: 'none' } as const)
        : await fixedSlot(
            ctx.db,
            ctx.config,
            ctx.now,
            tehranDate(start),
            toSlotValue(start).slice(11),
            known,
          )
    if (found.kind === 'none') {
      return again(422, booking, { errors: [{ field: 'slot', code: 'invalid' }] })
    }
    // (1.27.12, bug cr-11-sit5-functional-2-02) Moved by somebody else since the page was made:
    // nothing is written. (cr-11-T63) A form that does not say what its page showed is refused too.
    if (one(body, 'was') !== whereOf(booking)) return again(409, booking, { problem: 'moved' })
    if (found.kind === 'taken') return again(409, booking, { problem: 'taken' })

    const startsAt = seconds(found.slot.startsAt)
    const to = {
      doctorId: known.doctorId,
      startsAt,
      endsAt: startsAt + slotSecondsOf(known.hours),
    }
    let changed: number
    try {
      const [result] = await ctx.db.batch([
        moveTimeStatement(ctx.db, booking.id, to, {
          startsAt: booking.starts_at,
          doctorId: booking.doctor_id,
        }),
        // Both times, each with its day and doctor: the old one first.
        audit(ctx, 'booking_move', {
          patient: { booking: booking.id },
          fields: to.doctorId === booking.doctor_id ? ['starts_at'] : ['starts_at', 'doctor'],
          about: [
            ...visitAbout(booking.starts_at, booking.ends_at, booking.doctor_id),
            ...visitAbout(to.startsAt, to.endsAt, to.doctorId),
          ],
          afterChange: true,
        }),
      ])
      changed = result?.meta.changes ?? 0
    } catch (err) {
      if (uniqueColumn(err, 'booking') === null) throw err
      changed = 0
    }
    if (changed !== 1) {
      // (Q11 c, d; bug cr-11-sit9-pen-01) The record was deleted since the visit was read: 404.
      const now = await bookingById(ctx.db, booking.id)
      if (now === null) return notFound(ctx, lang)
      const stale = now.starts_at !== booking.starts_at || now.doctor_id !== booking.doctor_id
      return again(409, now, { problem: moveRefusal(now) ?? (stale ? 'moved' : 'taken') })
    }
    await noticeStatement(ctx.db, sessionOf(ctx).id, 'visit_moved', booking.id).run()
    const day = tehranDate(found.slot.startsAt)
    return seeOther(portalPaths.staff.doctorDay(lang, day, to.doctorId))
  })
  onlyMethods(routes, path, true)
}

export function registerStaffBookings(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) {
    register(routes, lang)
    registerMove(routes, lang)
  }
}

/** (1.27.12, Q22) The time and doctor of a visit as the hidden `was` of the move's form holds
 *  them. */
const whereOf = (b: BookingRow): string =>
  `${toSlotValue(instantAt(b.starts_at))}/${String(b.doctor_id)}`

/** Why a visit may not be moved (BA-158): only one that is booked and has not arrived. */
function moveRefusal(b: BookingRow): 'not_booked' | 'already' | null {
  if (b.status !== 'booked') return 'not_booked'
  return b.visit_state === null ? null : 'already'
}
