// The day list and find (openapi.yaml /staff/day/, /staff/day/{date}/, /staff/find/; R31, R36;
// ported from backend/src/http/staff-day.ts). The typed find value travels only in a POST body:
// never in an address, never in the log.
import { bookingRowVM, requestRowVM, windowAt } from '@clinic/backend/pure'
import { findForm, paths, type FindQuery, type StaffFindVM } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  bookingRowByReference,
  bookingsByPhone,
  requestRowByReference,
  requestsByPhone,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { promiseDays, staffDay } from '../diary/index.js'
import {
  chrome,
  dateOf,
  getRedirect,
  notFound,
  onlyMethods,
  page,
  staffGet,
  staffPost,
} from './staff-kit.js'
import type { Ctx, RouteTable } from './routes.js'

/** R36: a reference names at most one record; a phone number every record that holds it. */
async function found(
  db: D1Database,
  q: FindQuery,
): Promise<{ bookings: BookingRow[]; requests: RequestRow[] }> {
  if (q.kind === 'ref') {
    const [b, r] = await Promise.all([
      bookingRowByReference(db, q.ref),
      requestRowByReference(db, q.ref),
    ])
    return { bookings: b ? [b] : [], requests: r ? [r] : [] }
  }
  const [bookings, requests] = await Promise.all([
    bookingsByPhone(db, q.phone.e164),
    requestsByPhone(db, q.phone.e164),
  ])
  return { bookings, requests }
}

async function day(ctx: Ctx, date: string): Promise<Response> {
  const [c, d] = await Promise.all([chrome(ctx), staffDay(ctx.db, ctx.config, ctx.now, date)])
  return page(200, ctx.renderer.staff.day({ chrome: c, ...d }))
}

export function registerStaffDay(routes: RouteTable): void {
  staffGet(routes, paths.staff.today(), 'calendar.view', ({ ctx }) =>
    day(ctx, windowAt(ctx.config, ctx.now).today),
  )

  const dayPath = paths.staff.day(':date')
  staffGet(routes, dayPath, 'calendar.view', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    return date === null ? notFound(ctx) : day(ctx, date)
  })
  onlyMethods(routes, dayPath, false)

  getRedirect(routes, paths.staff.find(), paths.staff.today())
  staffPost(routes, paths.staff.find(), 'patients.search', async ({ ctx, body }) => {
    const form = findForm(body)
    const vm: StaffFindVM = {
      chrome: await chrome(ctx),
      form: { token: '', values: form.values, errors: [], problem: null },
      searched: false,
      bookings: [],
      requests: [],
    }
    if (!form.ok) {
      return page(
        422,
        ctx.renderer.staff.find({ ...vm, form: { ...vm.form, errors: form.errors } }),
      )
    }
    const { bookings, requests } = await found(ctx.db, form.data)
    const promise = await promiseDays(ctx.db, ctx.config, requests)
    return page(
      200,
      ctx.renderer.staff.find({
        ...vm,
        searched: true,
        bookings: bookings.map(bookingRowVM),
        requests: requests.map((r) => requestRowVM(r, promise.get(r.id) ?? null)),
      }),
    )
  })
}
