// The day list and find (openapi.yaml /staff/day/, /staff/day/{date}/, /staff/find/; R31, R36;
// ported from backend/src/http/staff-day.ts). The typed find value travels only in a POST body:
// never in an address, never in the log. (cr-8-T10, R62) It also finds patient records.
// (cr-8-T18; R69; openapi /{plang}/staff/day/{date}/{doctor}/, /{plang}/staff/day/go/; P1) Any
// date, for one doctor or all, in Persian and under /en/.
import { addDays, bookingRowVM, requestRowVM, windowAt } from '@clinic/backend/pure'
import {
  normaliseDigits,
  one,
  paths,
  patientSearchForm,
  portalPaths,
  readDate,
  readLookup,
  type CoreLang,
  type FieldError,
  type LookupQuery,
  type PatientQuery,
  type PatientRowVM,
  type PersonRef,
  type StaffDayVM,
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
  takeVisitNotice,
  patientById,
} from '../db/index.js'
import { promiseDays, staffDay } from '../diary/index.js'
import { searchRowVM } from '../records/index.js'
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
import { searchAllowed, sessionOf } from './portal-staff.js'
import type { Ctx, RouteTable } from './routes.js'

/** P15: at most this many of each kind. */
const FOUND_MAX = 50

/** A query of digits as it was typed, for the look-up's reading of it: an Iranian phone in its
 *  local form, which is also the end of the number (0912…). '' for one that is not of digits. */
function typedOf(q: PatientQuery): string {
  switch (q.kind) {
    case 'number':
      return q.number
    case 'ref':
      return q.ref
    case 'nid':
      return q.nid
    case 'phone':
      return q.phone.iranian ? `0${q.phone.e164.slice(3)}` : q.phone.e164
    case 'name':
      return q.key
    default:
      return ''
  }
}

/** The ways a query names patient records, as `waysOf` reads them. Digits are read as the
 *  look-up reads them, also where the search reads a booking reference or a phone in them
 *  (contract 1.27.12, BA-124). Null: it names no record. */
export function lookupOf(q: PatientQuery): LookupQuery | null {
  const digits = readLookup(typedOf(q))
  if (digits?.kind === 'digits') return digits
  switch (q.kind) {
    case 'email':
      return { kind: 'email', email: q.email }
    case 'passport':
      // No name holds a passport number: the second way finds the record.
      return { kind: 'name', key: q.passport.toLowerCase(), passport: q.passport }
    case 'name':
      return { kind: 'name', key: q.key, passport: null }
    default:
      return null
  }
}

/** The bookings a query names: by reference or by phone. */
async function bookingsOf(db: D1Database, q: PatientQuery): Promise<BookingRow[]> {
  if (q.kind === 'phone') return bookingsByPhone(db, q.phone.e164)
  const row = q.kind === 'ref' ? await bookingRowByReference(db, q.ref) : null
  return row ? [row] : []
}

async function requestsOf(db: D1Database, q: PatientQuery): Promise<RequestRow[]> {
  if (q.kind === 'phone') return requestsByPhone(db, q.phone.e164)
  const row = q.kind === 'ref' ? await requestRowByReference(db, q.ref) : null
  return row ? [row] : []
}

/** R36: a reference names at most one booking or request; a phone number every one that holds
 *  it. (cr-8, R62) Patients by number, national code, phone, email, passport or loose name; by
 *  digits in every way of the look-up, also for eight digits that are read as a reference. */
async function found(
  db: D1Database,
  q: PatientQuery,
  archived: boolean,
): Promise<{ bookings: BookingRow[]; requests: RequestRow[]; patients: PatientRowVM[] }> {
  const lookup = lookupOf(q)
  const [bookings, requests, patients] = await Promise.all([
    bookingsOf(db, q),
    requestsOf(db, q),
    lookup === null ? Promise.resolve([]) : searchPatients(db, lookup, archived, FOUND_MAX),
  ])
  return {
    bookings: bookings.slice(0, FOUND_MAX),
    requests: requests.slice(0, FOUND_MAX),
    patients: patients.map(searchRowVM),
  }
}

/** (openapi 1.9.0, P16) Which of the three date fields the `go` form's 422 marks `invalid`: those
 *  that are not 1 to 4 digits; else the month when it is not 1 to 12; else the day (a day the
 *  month does not have). */
function dateErrors(fields: { year: string; month: string; day: string }): FieldError[] {
  const parts = {
    year: normaliseDigits(fields.year).replace(/\s/g, ''),
    month: normaliseDigits(fields.month).replace(/\s/g, ''),
    day: normaliseDigits(fields.day).replace(/\s/g, ''),
  }
  const names = ['year', 'month', 'day'] as const
  const bad = names.filter((f) => !/^\d{1,4}$/.test(parts[f]))
  if (bad.length > 0) return bad.map((field) => ({ field, code: 'invalid' }))
  const month = Number(parts.month)
  return [{ field: month < 1 || month > 12 ? 'month' : 'day', code: 'invalid' }]
}

/** (openapi 1.9.0) What a refused change puts on the day page: the 409's problem, or the `go`
 *  form's values and field errors on its 422. */
export interface DayExtra {
  problem?: NonNullable<StaffDayVM['problem']>
  form?: StaffDayVM['form']
}

/** (cr-11-T152, Q23) The record whose email staff are asked to check, as the page names it. */
async function recordToCheck(ctx: Ctx, id: number | null): Promise<PersonRef | null> {
  const p = id === null ? null : await patientById(ctx.db, id)
  if (p === null) return null
  return {
    id: p.id,
    number: p.number,
    first: p.first_name,
    last: p.last_name,
    firstEn: p.first_name_en,
    lastEn: p.last_name_en,
  }
}

/** The day page of `date` for one doctor or all (`null`); 404 for an unknown doctor. */
export async function dayPage(
  ctx: Ctx,
  lang: CoreLang,
  date: TehranDate,
  doctorId: number | null = null,
  status = 200,
  extra: DayExtra = {},
): Promise<Response> {
  const [c, d, visit] = await Promise.all([
    chrome(ctx, lang),
    staffDay(ctx.db, ctx.config, ctx.now, date, doctorId, lang, sessionOf(ctx).role),
    // (cr-11-T116, T152) The notices that name a visit: taken here and not by the chrome.
    ctx.request.method === 'GET' ? takeVisitNotice(ctx.db, sessionOf(ctx).id) : null,
  ])
  if (d === null) return notFound(ctx, lang)
  // `visit_moved` and `visit_relinked` name the person, the time and the record from the row.
  const about = visit?.notice === 'visit_unlinked' ? null : (visit?.booking ?? null)
  return page(
    status,
    ctx.renderer.staff.day({
      chrome: visit === null ? c : { ...c, notice: visit.notice },
      ...d,
      ...(about === null ? {} : { about }),
      checkEmail: await recordToCheck(ctx, visit?.patient ?? null),
      problem: extra.problem ?? null,
      ...(extra.form === undefined ? {} : { form: extra.form }),
    }),
  )
}

/** A day page's date: a real date whose next day is one too, since the page links to it
 *  (cr-8-sit2-pen-01: 9999-12-31 is 404, as the contract's date parameter says). */
function pageDateOf(text: string | undefined): TehranDate | null {
  const date = dateOf(text)
  return date === null || dateOf(addDays(date, 1)) === null ? null : date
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
    const fields = { year: one(body, 'year'), month: one(body, 'month'), day: one(body, 'day') }
    const doctor = one(body, 'doctor')
    // (openapi 1.9.0) The 422 gives the form back with its field errors (StaffDayVM.form).
    const refused = (errors: FieldError[]) =>
      dayPage(ctx, lang, today(ctx), null, 422, {
        form: { token: '', values: { ...fields, doctor }, errors, problem: null },
      })
    const read = readDate(fields, lang)
    if (!read.ok && !read.empty) return refused(dateErrors(fields))
    const date = read.ok ? read.date : today(ctx)
    if (doctor === '' || doctor === 'all') return seeOther(portalPaths.staff.day(lang, date))
    const id = idOf(doctor)
    if (id === null || (await doctorById(ctx.db, id)) === null) {
      return refused([{ field: 'doctor', code: 'invalid' }])
    }
    return seeOther(portalPaths.staff.doctorDay(lang, date, id))
  })
  onlyMethods(routes, go, true)

  const dayPath = L(paths.staff.day(':date'))
  staffGet(routes, dayPath, 'calendar.view', async ({ ctx, params }) => {
    const date = pageDateOf(params.date)
    return date === null ? notFound(ctx, lang) : dayPage(ctx, lang, date)
  })
  onlyMethods(routes, dayPath, false)

  const doctorDay = `${dayPath}:doctor/`
  staffGet(routes, doctorDay, 'calendar.view', async ({ ctx, params }) => {
    const date = pageDateOf(params.date)
    const doctor = idOf(params.doctor)
    return date === null || doctor === null ? notFound(ctx, lang) : dayPage(ctx, lang, date, doctor)
  })
  onlyMethods(routes, doctorDay, false)

  const find = L(paths.staff.find())
  // (openapi 1.11.0, cr-8-sit3-accessibility-3) The "Patients" section: the search form with no
  // search yet, for every staff role. Worker only; the Node server keeps its 303.
  staffGet(routes, find, 'patients.search', async ({ ctx }) =>
    page(
      200,
      ctx.renderer.staff.find({
        chrome: await chrome(ctx, lang),
        form: { token: '', values: {}, errors: [], problem: null },
        searched: false,
        bookings: [],
        requests: [],
        patients: [],
      }),
    ),
  )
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
    // (cr-11-T78, Q17) Over the limit: the same page, no rows, the typed words kept.
    if (!(await searchAllowed(ctx))) {
      return page(
        429,
        ctx.renderer.staff.find({
          ...vm,
          form: { ...vm.form, problem: 'search_limited' },
          patients: [],
          archived,
        }),
      )
    }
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
