// A booking's actions and the booking taken by phone (openapi.yaml /staff/bookings/... and
// /staff/requests/{id}/book/; R32, R34; criterion 7). Rule 16 staff order: session, Origin,
// content type and size (app hooks), csrf (pre-handler), the record (404), fields (422), 409.
import {
  fromSlotValue,
  one,
  paths,
  staffBookingForm,
  tehranDate,
  type FieldError,
  type FormValues,
  type StaffBookingFormVM,
} from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { nowSeconds } from '../clock.js'
import { bookingById, confirmBooking, immediate, requestById } from '../db/index.js'
import {
  bookingRowVM,
  cancelByStaff,
  fixedSlot,
  instantAt,
  staffBook,
  staffChoices,
} from '../diary/index.js'
import { bodyOf, getRedirect, seeOther, tell, type RouteDeps } from './forms.js'
import { dateOf, idOf, withId, type StaffKit } from './staff-kit.js'

type IdRequest = FastifyRequest<{ Params: { id: string } }>
type NewRequest = FastifyRequest<{ Params: { date: string; time: string } }>

const dayOf = (startsAt: number) => paths.staff.day(tehranDate(instantAt(startsAt)))

export function registerStaffBookings(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const form = (
    request: FastifyRequest,
    reply: FastifyReply,
    status: number,
    vm: Omit<StaffBookingFormVM, 'chrome' | 'form'> & {
      values?: FormValues
      errors?: FieldError[]
      taken?: boolean
    },
  ) =>
    kit.page(
      reply,
      status,
      deps.renderer.staff.bookingForm({
        chrome: kit.chrome(request),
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

  // R32: confirmed once by any account, then for every account.
  const confirmPath = withId(paths.staff.confirmBooking)
  getRedirect(app, confirmPath, paths.staff.today())
  app.post(confirmPath, { preHandler: kit.csrf }, async (request: IdRequest, reply) => {
    const id = idOf(request.params.id)
    const booking = id === null ? undefined : bookingById(deps.db, id)
    if (id === null || booking === undefined) return kit.notFound(reply)
    immediate(deps.db, () => confirmBooking(deps.db, id, nowSeconds(deps.clock)))
    return seeOther(reply, dayOf(booking.starts_at))
  })
  kit.onlyMethods(confirmPath, true)

  // R32: the cancel question as a page (D10), then the cancel.
  const cancelPath = withId(paths.staff.cancelBooking)
  const question = (
    request: FastifyRequest,
    reply: FastifyReply,
    status: number,
    id: number,
    errors: FieldError[] = [],
  ) => {
    const booking = bookingById(deps.db, id)
    if (booking === undefined) return kit.notFound(reply)
    return kit.page(
      reply,
      status,
      deps.renderer.staff.confirm({
        chrome: kit.chrome(request),
        action: 'cancel',
        target: { kind: 'booking', booking: bookingRowVM(booking) },
        form: { token: '', values: {}, errors, problem: null },
      }),
    )
  }
  app.get(cancelPath, async (request: IdRequest, reply) => {
    const id = idOf(request.params.id)
    return id === null ? kit.notFound(reply) : question(request, reply, 200, id)
  })
  app.post(cancelPath, { preHandler: kit.csrf }, async (request: IdRequest, reply) => {
    const id = idOf(request.params.id)
    if (id === null || bookingById(deps.db, id) === undefined) return kit.notFound(reply)
    const free = one(bodyOf(request), 'free')
    if (free !== 'open' && free !== 'closed') {
      return question(request, reply, 422, id, [
        { field: 'free', code: free === '' ? 'required' : 'invalid' },
      ])
    }
    const account = kit.session(request).accountId
    const result = cancelByStaff(deps.db, deps.clock, id, free === 'closed', account)
    if (result.kind === 'none') return kit.notFound(reply)
    const b = result.booking
    if (result.kind === 'cancelled') {
      tell(request, () => {
        deps.notify.bookingCancelled({
          bookingId: b.id,
          reference: b.reference,
          startsAt: instantAt(b.starts_at),
          by: 'staff',
        })
      })
    }
    return seeOther(reply, dayOf(b.starts_at))
  })
  kit.onlyMethods(cancelPath, true)

  // R34: the form opened from a free row; a time booked or closed meanwhile shows that day's free
  // times instead.
  // The builder drops the colon of a time, so the pattern is made from a sample path.
  const newPath = paths.staff.newBooking('date', '0000').replace('/date/0000/', '/:date/:time/')
  app.get(newPath, async (request: NewRequest, reply) => {
    const date = dateOf(request.params.date)
    const time = /^[0-2]\d[0-5]\d$/.test(request.params.time)
      ? `${request.params.time.slice(0, 2)}:${request.params.time.slice(2)}`
      : null
    if (date === null || time === null) return kit.notFound(reply)
    const slot = fixedSlot(deps.db, deps.config, deps.clock, date, time)
    if (slot.kind === 'none') return kit.notFound(reply)
    if (slot.kind === 'taken') {
      return form(request, reply, 200, {
        fixedSlot: null,
        choices: staffChoices(deps.db, deps.config, deps.clock, date),
        requestId: null,
        taken: true,
      })
    }
    return form(request, reply, 200, {
      fixedSlot: slot.slot,
      choices: [],
      requestId: null,
      values: { slot: slot.slot.value },
    })
  })
  kit.onlyMethods(newPath, false)

  // R34: a request turned into a booking, its details filled in, the time chosen.
  const bookRequestPath = withId(paths.staff.bookRequest)
  app.get(bookRequestPath, async (request: IdRequest, reply) => {
    const id = idOf(request.params.id)
    const r = id === null ? undefined : requestById(deps.db, id)
    if (r === undefined) return kit.notFound(reply)
    return form(request, reply, 200, {
      fixedSlot: null,
      choices: staffChoices(deps.db, deps.config, deps.clock),
      requestId: r.id,
      values: { name: r.name, tel: r.phone ?? '', reason: r.reason, note: r.note },
    })
  })
  kit.onlyMethods(bookRequestPath, false)

  getRedirect(app, paths.staff.bookings(), paths.staff.today())
  app.post(paths.staff.bookings(), { preHandler: kit.csrf }, async (request, reply) => {
    const body = bodyOf(request)
    const parsed = staffBookingForm(deps.config, body)
    const requestId = idOf(one(body, 'request_id'))
    if (requestId !== null && requestById(deps.db, requestId) === undefined) {
      return kit.notFound(reply)
    }
    if (!parsed.ok) {
      // The time stays set while it is still free; otherwise every free time is offered.
      const value = typeof parsed.values.slot === 'string' ? parsed.values.slot : ''
      const asked = fromSlotValue(value)
      const slot =
        asked === null
          ? null
          : fixedSlot(deps.db, deps.config, deps.clock, tehranDate(asked), value.slice(11))
      return form(request, reply, 422, {
        fixedSlot: slot?.kind === 'free' ? slot.slot : null,
        choices: slot?.kind === 'free' ? [] : staffChoices(deps.db, deps.config, deps.clock),
        requestId,
        values: parsed.values,
        errors: parsed.errors,
      })
    }
    const result = staffBook(deps.db, deps.config, deps.clock, parsed.data)
    switch (result.kind) {
      case 'no_request':
        return kit.notFound(reply)
      case 'taken': {
        const asked = fromSlotValue(parsed.data.slot)
        return form(request, reply, 409, {
          fixedSlot: null,
          choices:
            asked === null
              ? staffChoices(deps.db, deps.config, deps.clock)
              : staffChoices(deps.db, deps.config, deps.clock, tehranDate(asked)),
          requestId,
          values: parsed.values,
          taken: true,
        })
      }
      case 'booked': {
        const made = bookingById(deps.db, result.id)
        if (made) {
          tell(request, () => {
            deps.notify.bookingCreated({
              bookingId: made.id,
              reference: made.reference,
              startsAt: instantAt(made.starts_at),
            })
          })
        }
        return seeOther(reply, paths.staff.day(result.date))
      }
    }
  })
}
