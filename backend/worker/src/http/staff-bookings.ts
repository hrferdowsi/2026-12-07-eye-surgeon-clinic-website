// A booking's actions and the booking taken by phone (openapi.yaml /staff/bookings/... and
// /staff/requests/{id}/book/; R32, R34; criterion 7; ported from backend/src/http/staff-bookings.ts).
// Rule 16 staff order: session, Origin, content type and size (app.ts), csrf (staffPost), the
// record (404), fields (422), 409. (cr-8-T17; R68, R91, R92; openapi "(cr-8) Changes to paths
// that already exist") The form books one doctor's calendar: the third form of the new-booking
// path names the doctor (the old one is doctor 1), the POST carries `doctor`; `patient` books for
// a record, whose name and phone fill the form; `op`, `source` and `ref_name` as on the public
// page; `routine` is refused on doctor 1 (422, problem `routine`, openapi 1.9.0). (cr-8-T18, P1)
// Every path also under /en/.
import { bookingRowVM, instantAt, windowAt } from '@clinic/backend/pure'
import {
  bookingCr8Fields,
  fromSlotValue,
  one,
  parseId,
  paths,
  portalPaths,
  staffBookingForm,
  tehranDate,
  type CoreLang,
  type FieldError,
  type FormBody,
  type FormValues,
  type HeardFrom,
  type PatientRowVM,
  type StaffBookingFormVM,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import { bookFollowUpStatement, openFollowUp, unbookedFollowUp } from '../diary/pathway.js'
import {
  bookingById,
  confirmBooking,
  patientById,
  requestById,
  type PatientRow,
} from '../db/index.js'
import {
  calendarOf,
  cancelByStaff,
  doctorRef,
  firstFreeFrom,
  fixedSlot,
  routineCalendar,
  staffBook,
  staffChoices,
  type DoctorCal,
} from '../diary/index.js'
import { rowVM } from '../records/index.js'
import { tell } from './notify.js'
import { nameValues } from './person-values.js'
import { noticeFor } from './portal-staff.js'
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

type FormInput = Omit<StaffBookingFormVM, 'chrome' | 'form' | 'doctor' | 'patient'> & {
  cal: DoctorCal
  patient?: PatientRowVM | null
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

/** A record fills the name and the phone the office left empty: the pair when the body has the
 *  cr-11 fields, the one name otherwise. */
function withRecord(body: FormBody, record: PatientRow): FormBody {
  const values = recordValues(record)
  const paired = body.first !== undefined || body.last !== undefined
  const filled: Record<string, string | readonly string[] | undefined> = { ...body }
  for (const key of paired
    ? (['first', 'last', 'first_en', 'last_en'] as const)
    : (['name'] as const)) {
    filled[key] = one(body, key) || values[key]
  }
  if (one(body, 'tel') === '') {
    // The stored number carries its own code: the three-part fields are not read with it.
    delete filled.tel_country
    delete filled.tel_cc
    delete filled.tel_was
    filled.tel = record.mobile ?? record.landline ?? ''
  }
  return filled
}

function register(routes: RouteTable, lang: CoreLang): void {
  const L = (path: string) => inLang(lang, path)
  const dayOf = (startsAt: number) => L(paths.staff.day(tehranDate(instantAt(startsAt))))

  async function form(ctx: Ctx, status: number, vm: FormInput): Promise<Response> {
    return page(
      status,
      ctx.renderer.staff.bookingForm({
        chrome: await chrome(ctx, lang),
        fixedSlot: vm.fixedSlot,
        choices: vm.choices,
        requestId: vm.requestId,
        doctor: doctorRef(ctx.config, vm.cal.doctor, lang),
        patient: vm.patient ?? null,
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
    await confirmBooking(ctx.db, id, ctx.now, [
      audit(ctx, 'booking_confirm', {
        patient: booking.patient_id,
        fields: ['confirmed_at'],
        afterChange: true,
      }),
    ])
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
          patient: found.patient_id,
          fields: ['status'],
          afterChange: true,
        }),
        ...(free === 'closed' ? [audit(ctx, 'closure_create', { afterChange: true })] : []),
      ],
    )
    if (result.kind === 'none') return notFound(ctx, lang)
    const b = result.booking
    if (result.kind === 'cancelled') {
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
        choices: await staffChoices(ctx.db, ctx.config, ctx.now, date, cal),
        requestId: null,
        values: { doctor },
        problem: 'taken',
      })
    }
    return form(ctx, 200, {
      cal,
      fixedSlot: slot.slot,
      choices: [],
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
      choices: [],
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
    const chosen = r.whom === 'optometrist' ? await routineCalendar(ctx.db, ctx.config) : null
    const cal = chosen ?? (await calendarOf(ctx.db, ctx.config, 1))
    if (cal === null) return notFound(ctx, lang)
    return form(ctx, 200, {
      cal,
      fixedSlot: null,
      choices: await staffChoices(ctx.db, ctx.config, ctx.now, null, cal),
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
      // (cr-8) The record booked for (P9: unknown, archived or merged is 404); its name and phone
      // fill the form where the office left them empty.
      const patientId = parseId(one(body, 'patient'))
      const record = patientId === null ? null : await patientById(ctx.db, patientId)
      if (patientId !== null && !(record?.archived_at === null && record.merged_into === null)) {
        return notFound(ctx, lang)
      }
      // (cr-8-T32, R94) Booking a follow-up from the list: an open one of this record, else 404.
      const followUpText = one(body, 'follow_up')
      const followUp = followUpText === '' ? null : parseId(followUpText)
      if (
        followUpText !== '' &&
        (followUp === null ||
          patientId === null ||
          !(await openFollowUp(ctx.db, followUp, patientId)))
      ) {
        return notFound(ctx, lang)
      }
      const sent: FormBody = record === null ? body : withRecord(body, record)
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
      const errors: FieldError[] = [
        ...(parsed.ok ? [] : parsed.errors),
        ...(cr8.ok ? [] : cr8.errors),
        ...(cal === null ? [{ field: 'doctor' as const, code: 'invalid' as const }] : []),
      ]
      // openapi 1.9.0: `routine` is refused on doctor 1 as on the public page, 422 problem `routine`.
      const routine = parsed.ok && parsed.data.reason === 'routine' && main.doctorId === 1
      const patient = record === null ? null : rowVM(record)
      if (!parsed.ok || !cr8.ok || errors.length > 0 || routine) {
        // The time stays set while it is still free; otherwise every free time is offered.
        const value = typeof parsed.values.slot === 'string' ? parsed.values.slot : ''
        const asked = fromSlotValue(value)
        const slot =
          asked === null
            ? null
            : await fixedSlot(ctx.db, ctx.config, ctx.now, tehranDate(asked), value.slice(11), main)
        return form(ctx, 422, {
          cal: main,
          patient,
          fixedSlot: slot?.kind === 'free' ? slot.slot : null,
          choices:
            slot?.kind === 'free'
              ? []
              : await staffChoices(ctx.db, ctx.config, ctx.now, null, main),
          requestId,
          values,
          errors,
          problem: routine ? 'routine' : null,
        })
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
          return form(ctx, 409, {
            cal: main,
            patient,
            fixedSlot: null,
            choices: await staffChoices(
              ctx.db,
              ctx.config,
              ctx.now,
              asked === null ? null : tehranDate(asked),
              main,
            ),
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

export function registerStaffBookings(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
