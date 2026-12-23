// The day list and find (openapi.yaml /staff/day/, /staff/day/{date}/, /staff/find/; R31, R36;
// ported from backend/src/http/staff-day.ts). The typed find value travels only in a POST body:
// never in an address, never in the log. (cr-8-T10, R62) It also finds patient records.
import { bookingRowVM, requestRowVM, windowAt } from '@clinic/backend/pure'
import {
  paths,
  patientSearchForm,
  type PatientQuery,
  type PatientRowVM,
  type StaffFindVM,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  bookingRowByReference,
  bookingsByPhone,
  requestRowByReference,
  requestsByPhone,
  searchPatients,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { promiseDays, staffDay } from '../diary/index.js'
import { rowVM } from '../records/index.js'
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

/** P15: at most this many of each kind. */
const FOUND_MAX = 50

/** R36: a reference names at most one booking or request; a phone number every one that holds
 *  it. (cr-8, R62) Patients by number, national code, phone, email, passport or loose name. */
async function found(
  db: D1Database,
  q: PatientQuery,
  archived: boolean,
): Promise<{ bookings: BookingRow[]; requests: RequestRow[]; patients: PatientRowVM[] }> {
  if (q.kind === 'ref') {
    const [b, r] = await Promise.all([
      bookingRowByReference(db, q.ref),
      requestRowByReference(db, q.ref),
    ])
    return { bookings: b ? [b] : [], requests: r ? [r] : [], patients: [] }
  }
  const lookup =
    q.kind === 'number'
      ? ({ by: 'number', number: q.number } as const)
      : q.kind === 'nid'
        ? ({ by: 'nid', nid: q.nid } as const)
        : q.kind === 'phone'
          ? ({ by: 'phone', e164: q.phone.e164 } as const)
          : q.kind === 'email'
            ? ({ by: 'email', email: q.email } as const)
            : q.kind === 'passport'
              ? ({ by: 'passport', passport: q.passport } as const)
              : ({ by: 'name', key: q.key } as const)
  const [bookings, requests, patients] = await Promise.all([
    q.kind === 'phone' ? bookingsByPhone(db, q.phone.e164) : Promise.resolve([]),
    q.kind === 'phone' ? requestsByPhone(db, q.phone.e164) : Promise.resolve([]),
    searchPatients(db, lookup, archived, FOUND_MAX),
  ])
  return {
    bookings: bookings.slice(0, FOUND_MAX),
    requests: requests.slice(0, FOUND_MAX),
    patients: patients.map((p) => rowVM(p)),
  }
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
    const form = patientSearchForm(body)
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
    const { query, archived } = form.data
    const { bookings, requests, patients } = await found(ctx.db, query, archived)
    const promise = await promiseDays(ctx.db, ctx.config, requests)
    return page(
      200,
      ctx.renderer.staff.find({
        ...vm,
        searched: true,
        bookings: bookings.map(bookingRowVM),
        requests: requests.map((r) => requestRowVM(r, promise.get(r.id) ?? null)),
        patients,
        archived,
      }),
    )
  })
}
