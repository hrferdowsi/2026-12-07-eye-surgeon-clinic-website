// The day list and find (openapi.yaml /staff/day/, /staff/day/{date}/, /staff/find/; R31, R36).
// The typed find value travels only in a POST body: never in an address, never in the log.
import { findForm, paths, type FindQuery, type StaffFindVM } from '@clinic/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import {
  bookingRowByReference,
  bookingsByPhone,
  requestRowByReference,
  requestsByPhone,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { bookingRowVM, promiseDays, requestRowVM, staffDay, windowAt } from '../diary/index.js'
import { nowSeconds } from '../clock.js'
import { bodyOf, getRedirect, type RouteDeps } from './forms.js'
import { dateOf, type StaffKit } from './staff-kit.js'

type DateRequest = FastifyRequest<{ Params: { date: string } }>

/** R36: a reference names at most one record; a phone number every record that holds it. */
function found(deps: RouteDeps, q: FindQuery): { bookings: BookingRow[]; requests: RequestRow[] } {
  if (q.kind === 'ref') {
    const b = bookingRowByReference(deps.db, q.ref)
    const r = requestRowByReference(deps.db, q.ref)
    return { bookings: b ? [b] : [], requests: r ? [r] : [] }
  }
  return {
    bookings: bookingsByPhone(deps.db, q.phone.e164),
    requests: requestsByPhone(deps.db, q.phone.e164),
  }
}

export function registerStaffDay(app: FastifyInstance, deps: RouteDeps, kit: StaffKit): void {
  const day = (request: FastifyRequest, reply: FastifyReply, date: string) =>
    kit.page(
      reply,
      200,
      deps.renderer.staff.day({
        chrome: kit.chrome(request),
        ...staffDay(deps.db, deps.config, deps.clock, date),
      }),
    )

  app.get(paths.staff.today(), async (request, reply) =>
    day(request, reply, windowAt(deps.config, nowSeconds(deps.clock)).today),
  )

  const dayPath = paths.staff.day(':date')
  app.get(dayPath, async (request: DateRequest, reply) => {
    const date = dateOf(request.params.date)
    return date === null ? kit.notFound(reply) : day(request, reply, date)
  })
  kit.onlyMethods(dayPath, false)

  getRedirect(app, paths.staff.find(), paths.staff.today())
  app.post(paths.staff.find(), { preHandler: kit.csrf }, async (request, reply) => {
    const form = findForm(bodyOf(request))
    const vm: StaffFindVM = {
      chrome: kit.chrome(request),
      form: { token: '', values: form.values, errors: [], problem: null },
      searched: false,
      bookings: [],
      requests: [],
    }
    if (!form.ok) {
      return kit.page(
        reply,
        422,
        deps.renderer.staff.find({ ...vm, form: { ...vm.form, errors: form.errors } }),
      )
    }
    const { bookings, requests } = found(deps, form.data)
    const promise = promiseDays(deps.db, deps.config, requests)
    return kit.page(
      reply,
      200,
      deps.renderer.staff.find({
        ...vm,
        searched: true,
        bookings: bookings.map(bookingRowVM),
        requests: requests.map((r) => requestRowVM(r, promise.get(r.id) ?? null)),
      }),
    )
  })
}
