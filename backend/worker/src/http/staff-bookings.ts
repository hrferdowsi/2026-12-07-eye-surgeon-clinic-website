// A booking's actions and the booking taken by phone (openapi.yaml /staff/bookings/... and
// /staff/requests/{id}/book/; R32, R34; criterion 7; ported from backend/src/http/staff-bookings.ts).
// Rule 16 staff order: session, Origin, content type and size (app.ts), csrf (staffPost), the
// record (404), fields (422), 409.
import { bookingRowVM, instantAt } from '@clinic/backend/pure'
import {
  fromSlotValue,
  one,
  paths,
  staffBookingForm,
  tehranDate,
  type FieldError,
  type FormValues,
  type StaffBookingFormVM,
} from '@clinic/shared/core'
import { bookingById, confirmBooking, requestById } from '../db/index.js'
import { cancelByStaff, fixedSlot, staffBook, staffChoices } from '../diary/index.js'
import { tell } from './notify.js'
import { seeOther } from './respond.js'
import {
  chrome,
  dateOf,
  getRedirect,
  idOf,
  notFound,
  onlyMethods,
  page,
  staffGet,
  staffPost,
  withId,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

const dayOf = (startsAt: number) => paths.staff.day(tehranDate(instantAt(startsAt)))

type FormInput = Omit<StaffBookingFormVM, 'chrome' | 'form'> & {
  values?: FormValues
  errors?: FieldError[]
  taken?: boolean
}

async function form(ctx: Ctx, status: number, vm: FormInput): Promise<Response> {
  return page(
    status,
    ctx.renderer.staff.bookingForm({
      chrome: await chrome(ctx),
      fixedSlot: vm.fixedSlot,
      choices: vm.choices,
      requestId: vm.requestId,
      form: {
        token: '',
        values: vm.values ?? {},
        errors: vm.errors ?? [],
        problem: vm.taken === true ? 'taken' : null,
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
  if (booking === null) return notFound(ctx)
  return page(
    status,
    ctx.renderer.staff.confirm({
      chrome: await chrome(ctx),
      action: 'cancel',
      target: { kind: 'booking', booking: bookingRowVM(booking) },
      form: { token: '', values: {}, errors, problem: null },
    }),
  )
}

export function registerStaffBookings(routes: RouteTable): void {
  // R32: confirmed once by any account, then for every account.
  const confirmPath = withId(paths.staff.confirmBooking)
  getRedirect(routes, confirmPath, paths.staff.today())
  staffPost(routes, confirmPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const booking = id === null ? null : await bookingById(ctx.db, id)
    if (id === null || booking === null) return notFound(ctx)
    await confirmBooking(ctx.db, id, ctx.now)
    return seeOther(dayOf(booking.starts_at))
  })
  onlyMethods(routes, confirmPath, true)

  const cancelPath = withId(paths.staff.cancelBooking)
  staffGet(routes, cancelPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    return id === null ? notFound(ctx) : question(ctx, 200, id)
  })
  staffPost(routes, cancelPath, 'visits.check_in', async ({ ctx, params, body, session }) => {
    const id = idOf(params.id)
    if (id === null || (await bookingById(ctx.db, id)) === null) return notFound(ctx)
    const free = one(body, 'free')
    if (free !== 'open' && free !== 'closed') {
      return question(ctx, 422, id, [{ field: 'free', code: free === '' ? 'required' : 'invalid' }])
    }
    const result = await cancelByStaff(ctx.db, ctx.now, id, free === 'closed', session.loginId)
    if (result.kind === 'none') return notFound(ctx)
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
  const newPath = paths.staff.newBooking('date', '0000').replace('/date/0000/', '/:date/:time/')
  staffGet(routes, newPath, 'visits.check_in', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    const raw = params.time ?? ''
    const time = /^[0-2]\d[0-5]\d$/.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2)}` : null
    if (date === null || time === null) return notFound(ctx)
    const slot = await fixedSlot(ctx.db, ctx.config, ctx.now, date, time)
    if (slot.kind === 'none') return notFound(ctx)
    if (slot.kind === 'taken') {
      return form(ctx, 200, {
        fixedSlot: null,
        choices: await staffChoices(ctx.db, ctx.config, ctx.now, date),
        requestId: null,
        taken: true,
      })
    }
    return form(ctx, 200, {
      fixedSlot: slot.slot,
      choices: [],
      requestId: null,
      values: { slot: slot.slot.value },
    })
  })
  onlyMethods(routes, newPath, false)

  // R34: a request turned into a booking, its details filled in, the time chosen.
  const bookRequestPath = withId(paths.staff.bookRequest)
  staffGet(routes, bookRequestPath, 'visits.check_in', async ({ ctx, params }) => {
    const id = idOf(params.id)
    const r = id === null ? null : await requestById(ctx.db, id)
    if (r === null) return notFound(ctx)
    return form(ctx, 200, {
      fixedSlot: null,
      choices: await staffChoices(ctx.db, ctx.config, ctx.now),
      requestId: r.id,
      values: { name: r.name, tel: r.phone ?? '', reason: r.reason, note: r.note },
    })
  })
  onlyMethods(routes, bookRequestPath, false)

  getRedirect(routes, paths.staff.bookings(), paths.staff.today())
  staffPost(routes, paths.staff.bookings(), 'visits.check_in', async ({ ctx, body }) => {
    const parsed = staffBookingForm(ctx.config, body)
    const requestId = idOf(one(body, 'request_id'))
    if (requestId !== null && (await requestById(ctx.db, requestId)) === null) {
      return notFound(ctx)
    }
    if (!parsed.ok) {
      // The time stays set while it is still free; otherwise every free time is offered.
      const value = typeof parsed.values.slot === 'string' ? parsed.values.slot : ''
      const asked = fromSlotValue(value)
      const slot =
        asked === null
          ? null
          : await fixedSlot(ctx.db, ctx.config, ctx.now, tehranDate(asked), value.slice(11))
      return form(ctx, 422, {
        fixedSlot: slot?.kind === 'free' ? slot.slot : null,
        choices: slot?.kind === 'free' ? [] : await staffChoices(ctx.db, ctx.config, ctx.now),
        requestId,
        values: parsed.values,
        errors: parsed.errors,
      })
    }
    const result = await staffBook(ctx.db, ctx.config, ctx.now, parsed.data)
    switch (result.kind) {
      case 'no_request':
        return notFound(ctx)
      case 'taken': {
        const asked = fromSlotValue(parsed.data.slot)
        return form(ctx, 409, {
          fixedSlot: null,
          choices: await staffChoices(
            ctx.db,
            ctx.config,
            ctx.now,
            asked === null ? null : tehranDate(asked),
          ),
          requestId,
          values: parsed.values,
          taken: true,
        })
      }
      case 'booked': {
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
        return seeOther(paths.staff.day(result.date))
      }
    }
  })
}
