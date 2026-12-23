// The day list and find (openapi.yaml /staff/day/, /staff/day/{date}/, /staff/find/; R31, R36;
// ported from backend/src/http/staff-day.ts). The typed find value travels only in a POST body:
// never in an address, never in the log. (cr-8-T10, R62) It also finds patient records.
// (cr-8-T18; R69; openapi /{plang}/staff/day/{date}/{doctor}/, /{plang}/staff/day/go/; P1) Any
// date, for one doctor or all, in Persian and under /en/.
import { bookingRowVM, requestRowVM, windowAt } from '@clinic/backend/pure'
import {
  one,
  paths,
  patientSearchForm,
  portalPaths,
  readDate,
  type CoreLang,
  type PatientQuery,
  type PatientRowVM,
  type StaffFindVM,
  type TehranDate,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  bookingRowByReference,
  bookingsByPhone,
  doctorById,
  requestRowByReference,
  requestsByPhone,
  searchPatients,
  type BookingRow,
  type RequestRow,
} from '../db/index.js'
import { promiseDays, staffDay } from '../diary/index.js'
import { rowVM } from '../records/index.js'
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

/** The day page of `date` for one doctor or all (`null`); 404 for an unknown doctor. */
export async function dayPage(
  ctx: Ctx,
  lang: CoreLang,
  date: TehranDate,
  doctorId: number | null = null,
  status = 200,
): Promise<Response> {
  const [c, d] = await Promise.all([
    chrome(ctx, lang),
    staffDay(ctx.db, ctx.config, ctx.now, date, doctorId, lang),
  ])
  if (d === null) return notFound(ctx, lang)
  return page(status, ctx.renderer.staff.day({ chrome: c, ...d }))
}

function register(routes: RouteTable, lang: CoreLang): void {
  const L = (path: string) => inLang(lang, path)
  const today = (ctx: Ctx) => windowAt(ctx.config, ctx.now).today
  staffGet(routes, L(paths.staff.today()), 'calendar.view', ({ ctx }) =>
    dayPage(ctx, lang, today(ctx)),
  )

  // P1 and the cr-8 routes: `go` is a POST-only path, matched before `{date}`.
  const go = portalPaths.staff.dayGo(lang)
  getRedirect(routes, go, portalPaths.staff.today(lang))
  staffPost(routes, go, 'calendar.view', async ({ ctx, body }) => {
    const read = readDate(
      { year: one(body, 'year'), month: one(body, 'month'), day: one(body, 'day') },
      lang,
    )
    if (!read.ok && !read.empty) return dayPage(ctx, lang, today(ctx), null, 422)
    const date = read.ok ? read.date : today(ctx)
    const doctor = one(body, 'doctor')
    if (doctor === '' || doctor === 'all') return seeOther(portalPaths.staff.day(lang, date))
    const id = idOf(doctor)
    if (id === null || (await doctorById(ctx.db, id)) === null) {
      return dayPage(ctx, lang, today(ctx), null, 422)
    }
    return seeOther(portalPaths.staff.doctorDay(lang, date, id))
  })
  onlyMethods(routes, go, true)

  const dayPath = L(paths.staff.day(':date'))
  staffGet(routes, dayPath, 'calendar.view', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    return date === null ? notFound(ctx, lang) : dayPage(ctx, lang, date)
  })
  onlyMethods(routes, dayPath, false)

  const doctorDay = `${dayPath}:doctor/`
  staffGet(routes, doctorDay, 'calendar.view', async ({ ctx, params }) => {
    const date = dateOf(params.date)
    const doctor = idOf(params.doctor)
    return date === null || doctor === null ? notFound(ctx, lang) : dayPage(ctx, lang, date, doctor)
  })
  onlyMethods(routes, doctorDay, false)

  const find = L(paths.staff.find())
  getRedirect(routes, find, L(paths.staff.today()))
  staffPost(routes, find, 'patients.search', async ({ ctx, body }) => {
    const form = patientSearchForm(body)
    const vm: StaffFindVM = {
      chrome: await chrome(ctx, lang),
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

export function registerStaffDay(routes: RouteTable): void {
  for (const lang of STAFF_LANGS) register(routes, lang)
}
