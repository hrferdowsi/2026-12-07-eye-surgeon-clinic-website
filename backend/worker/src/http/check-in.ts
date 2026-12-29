// Check-in and visit states (cr-8-T18; openapi.yaml /{plang}/staff/bookings/{id}/check-in/,
// .../link/, .../new-patient/, .../state/; R69, R70; BA-62, BA-63; architecture 3.9 "Calendars and
// visits", D36). The guard has checked the session, Origin, CSRF and the action (P11 steps 1 to
// 6): check-in, link and no-show are admin and assistant (`visits.check_in`); in examination and
// seen are every staff role (`visits.state`), and a doctor's `no_show` or `booked` is refused here
// with 403. (cr-8-T17b) A booking moves to another doctor (`visits.check_in`), and each 409 names
// its problem on the day page (openapi 1.9.0). Every change is one guarded UPDATE with its audit
// line in the same batch, written only when the update changed the row.
import { nameValues } from './person-values.js'
import { instantAt } from '@clinic/backend/pure'
import {
  cleanText,
  lengthOf,
  LIMITS,
  nameKey,
  normaliseEmail,
  one,
  parseId,
  patientSearchForm,
  portalPaths,
  tehranDate,
  type CoreLang,
  type FormBody,
  type FormValues,
  type PatientRowVM,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import {
  bookingById,
  checkInStatement,
  likelyPatients,
  linkAndArriveStatement,
  linkOnlyStatement,
  moveStatement,
  referralFromBookingStatement,
  consentFromBookingStatement,
  patientById,
  searchPatients,
  visitStateStatement,
  uniqueColumn,
  type BookingRow,
  type VisitStateValue,
} from '../db/index.js'
import {
  calendarOf,
  checkInProblem,
  gridOn,
  moveProblem,
  portalRows,
  stateProblem,
  type PortalBookingRow,
} from '../diary/index.js'
import { addEmailStatements, ownLoginIds } from '../records/email.js'
import { rowVM, searchRowVM, withEmail } from '../records/index.js'
import { selfLinkEmailStatements } from '../records/links.js'
import { newRecord, newRecordPage } from './patients.js'
import {
  forbiddenIn,
  LANGS,
  noticeFor,
  notFoundIn,
  searchAllowed,
  sessionOf,
} from './portal-staff.js'
import { portalChrome, portalPage, portalRenderer } from './portal-kit.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { dayPage, lookupOf } from './staff-day.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const STATES: readonly VisitStateValue[] = ['in_exam', 'seen', 'no_show', 'booked']

/** The booking a path names, or null (404, P9). */
async function bookingOf(ctx: Ctx, id: string | undefined): Promise<BookingRow | null> {
  const n = idOf(id)
  return n === null ? null : bookingById(ctx.db, n)
}

const dayOfBooking = (b: BookingRow): string => tehranDate(instantAt(b.starts_at))

/** (1.14.0, R70) Linking checks in only on the booking's own Tehran date. */
const arrivesOnLink = (ctx: Ctx, b: BookingRow): boolean =>
  dayOfBooking(b) === tehranDate(instantAt(ctx.now))

/** `back`: a day path of this language the 303 may return to; anything else is ignored (no open
 *  redirect). */
function backOf(lang: CoreLang, body: Readonly<Record<string, unknown>>, b: BookingRow): string {
  const back = typeof body.back === 'string' ? body.back : ''
  const prefix = portalPaths.staff.today(lang)
  const ok = new RegExp(`^${prefix.replaceAll('/', '\\/')}\\d{4}-\\d{2}-\\d{2}\\/(\\d{1,15}\\/)?$`)
  return ok.test(back) ? back : portalPaths.staff.day(lang, dayOfBooking(b))
}

async function rowOf(ctx: Ctx, lang: CoreLang, b: BookingRow): Promise<PortalBookingRow> {
  const [row] = await portalRows(ctx.db, ctx.config, lang, [b], sessionOf(ctx).role)
  if (row === undefined) throw new Error('portalRows: no row')
  return row
}

/** R70: the same phone first, then the loose name, then the typed number hint. */
async function likelyFor(ctx: Ctx, b: BookingRow): Promise<PatientRowVM[]> {
  const rows = await likelyPatients(ctx.db, {
    phone: b.phone,
    nameKey: nameKey(b.name),
    hint: b.patient_number_hint,
  })
  return rows.map((p) => {
    const matched: PatientRowVM['matched'] = []
    if (p.m_tel === 1) matched.push('tel')
    if (p.m_name === 1) matched.push('name')
    if (p.m_hint === 1) matched.push('number_hint')
    return withEmail(rowVM(p, matched), p)
  })
}

/** (cr-11-T69, R105, Q13) The address a link gives a record that has none: the one typed on the
 *  desk's new-record form, sent by its similar-patient page, else the booking's. */
function linkEmail(body: FormBody, b: BookingRow): string | null {
  const typed = cleanText(one(body, 'email'))
  const valid = lengthOf(typed) > LIMITS.emailMax ? null : normaliseEmail(typed)
  return valid ?? normaliseEmail(b.email ?? '')
}

async function linkPage(
  ctx: Ctx,
  lang: CoreLang,
  b: BookingRow,
  status: number,
  extra: {
    results?: PatientRowVM[] | null
    values?: FormValues
    problem?: 'already_linked' | 'not_booked' | 'search_limited' | null
  } = {},
): Promise<Response> {
  const [chrome, booking, likely] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    rowOf(ctx, lang, b),
    likelyFor(ctx, b),
  ])
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.link({
      chrome,
      booking,
      likely,
      results: extra.results ?? null,
      arrives: arrivesOnLink(ctx, b),
      form: { token: '', values: extra.values ?? {}, errors: [], problem: extra.problem ?? null },
    }),
  )
}

/** The new-record form at the desk: the booking's split name (else split at the last space), the booking's phone (R70),
 *  the new-account choice, and its referral (cr-8-T29-regression-4, R92). */
function prefill(b: BookingRow): FormValues {
  const person = nameValues(b)
  const values: FormValues = {
    first: person.first,
    last: person.last,
    first_en: person.first_en,
    last_en: person.last_en,
    tel: b.phone,
    // (cr-11-T69, R105) The booking's email, when it has one.
    ...(b.email === null || b.email === '' ? {} : { email: b.email }),
    // (1.19.0, bug cr-8-audience-1-p1-1, design F14) "make a new account" is chosen.
    login: 'new',
  }
  if (b.heard_from !== null) {
    values.source = b.heard_from
    values.ref_name = b.referral_name ?? ''
  }
  return values
}

function register(routes: RouteTable, lang: CoreLang): void {
  const today = portalPaths.staff.today(lang)
  const pattern = (build: (lang: CoreLang, id: number) => string) =>
    build(lang, 1).replace('/1/', '/:id/')

  // R70: check-in of a linked booking; an unlinked one goes to the link page.
  const checkIn = pattern(portalPaths.staff.checkIn)
  getRedirect(routes, checkIn, today)
  routes.post(
    checkIn,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      if (b.status === 'booked' && b.patient_id === null && b.visit_state === null) {
        return seeOther(portalPaths.staff.link(lang, b.id))
      }
      const [changed] = await ctx.db.batch([
        checkInStatement(ctx.db, b.id, ctx.now),
        audit(ctx, 'visit_check_in', { patient: b.patient_id, afterChange: true }),
      ])
      if (changed?.meta.changes !== 1) {
        const now = (await bookingById(ctx.db, b.id)) ?? b
        const problem = checkInProblem(now)
        if (problem === 'not_linked') return seeOther(portalPaths.staff.link(lang, b.id))
        // 409 `not_booked` or `already`: the day again with its problem (openapi 1.9.0).
        return dayPage(ctx, lang, dayOfBooking(b), null, 409, { problem })
      }
      await noticeFor(ctx, 'checked_in').run()
      return seeOther(backOf(lang, body, b))
    },
    'visits.check_in',
  )
  onlyMethods(routes, checkIn, true)

  // R70, DS-68: "Which patient's record does this booking belong to?"
  const link = pattern(portalPaths.staff.link)
  routes.get(
    link,
    async ({ ctx, params }) => {
      const b = await bookingOf(ctx, params.id)
      return b === null ? notFoundIn(ctx, lang) : linkPage(ctx, lang, b, 200)
    },
    'visits.check_in',
  )
  routes.post(
    link,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      const patientText = one(body, 'patient')
      if (patientText === '') {
        // Without `patient`: search again, `q` read as /staff/find/ reads it (cr-11-T78); at
        // most 50 (P15). A search of fewer than two characters finds nothing and is not counted.
        const values = { q: one(body, 'q').trim().slice(0, 80) }
        const form = patientSearchForm(body)
        if (!form.ok) return linkPage(ctx, lang, b, 200, { results: [], values })
        if (!(await searchAllowed(ctx))) {
          return linkPage(ctx, lang, b, 429, { values, problem: 'search_limited' })
        }
        const lookup = lookupOf(form.data.query)
        const results =
          lookup === null
            ? []
            : (await searchPatients(ctx.db, lookup, false, 50)).map((row) =>
                withEmail(searchRowVM(row), row),
              )
        return linkPage(ctx, lang, b, 200, { results, values })
      }
      const patientId = parseId(patientText)
      const p = patientId === null ? null : await patientById(ctx.db, patientId)
      // P9: unknown, archived or merged is 404.
      if (!(p?.archived_at === null && p.merged_into === null)) {
        return notFoundIn(ctx, lang)
      }
      const arrives = arrivesOnLink(ctx, b)
      const email = linkEmail(body, b)
      const own = await ownLoginIds(ctx.db, [p.id])
      // (cr-11-T69, R105) Before the link, each under the link's own condition: an empty record
      // takes the email, then the record and its own login meet (Q13 a).
      const emails = [
        ...(email === null ? [] : addEmailStatements(ctx, p.id, email, b.id)),
        ...own.flatMap((login) => selfLinkEmailStatements(ctx, login, p.id, b.id)),
      ]
      const results = await ctx.db.batch([
        ...emails,
        arrives
          ? linkAndArriveStatement(ctx.db, b.id, p.id, ctx.now)
          : linkOnlyStatement(ctx.db, b.id, p.id),
        audit(ctx, 'visit_link', { patient: p.id, afterChange: true }),
        // (cr-8-T29-regression-4, R92) The record keeps the booking's referral when it has none.
        referralFromBookingStatement(ctx.db, b.id, p.id),
        consentFromBookingStatement(ctx.db, b.id, p.id),
      ])
      if (results[emails.length]?.meta.changes !== 1) {
        const now = (await bookingById(ctx.db, b.id)) ?? b
        const problem = now.status !== 'booked' ? 'not_booked' : 'already_linked'
        return linkPage(ctx, lang, now, 409, { problem })
      }
      await noticeFor(ctx, arrives ? 'checked_in' : 'linked').run()
      return seeOther(portalPaths.staff.day(lang, dayOfBooking(b)))
    },
    'visits.check_in',
  )
  onlyMethods(routes, link, true)

  // R70, BA-63: a new record from the booking, with the similar step and the login choice.
  const desk = pattern(portalPaths.staff.newPatientAtDesk)
  const deskBooking = async (ctx: Ctx, b: BookingRow) => ({
    booking: await rowOf(ctx, lang, b),
    arrives: arrivesOnLink(ctx, b),
  })
  routes.get(
    desk,
    async ({ ctx, params }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      return newRecordPage(
        ctx,
        lang,
        200,
        { values: prefill(b), errors: [], problem: null },
        await deskBooking(ctx, b),
      )
    },
    'patients.create',
  )
  routes.post(
    desk,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      // Only a booked, unlinked booking that has not arrived is linked to a new record.
      if (b.status !== 'booked' || b.patient_id !== null || b.visit_state !== null) {
        const problem = b.status !== 'booked' ? 'not_booked' : 'already_linked'
        return linkPage(ctx, lang, b, 409, { problem })
      }
      return newRecord(ctx, lang, body, await deskBooking(ctx, b), prefill(b))
    },
    'patients.create',
  )
  onlyMethods(routes, desk, true)

  // R69: in examination and seen (every staff role); no-show and its undoing (admin, assistant).
  const state = pattern(portalPaths.staff.visitState)
  getRedirect(routes, state, today)
  routes.post(
    state,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      const value = STATES.find((s) => s === one(body, 'state'))
      if (value === undefined) return dayPage(ctx, lang, dayOfBooking(b), null, 422)
      // The permission table: check-in and no-show are admin and assistant (403 for a doctor).
      const role = sessionOf(ctx).role
      if ((value === 'no_show' || value === 'booked') && role === 'doctor') {
        return forbiddenIn(ctx, lang)
      }
      const [changed] = await ctx.db.batch([
        visitStateStatement(ctx.db, b.id, value, ctx.now),
        audit(ctx, 'visit_state', { patient: b.patient_id, afterChange: true }),
      ])
      if (changed?.meta.changes !== 1) {
        const now = (await bookingById(ctx.db, b.id)) ?? b
        // 409 `not_linked`, `not_booked` or `order`: the day again with its problem (openapi
        // 1.9.0); the state it already has is no change and no error.
        const problem = stateProblem(now, value)
        if (problem !== null) return dayPage(ctx, lang, dayOfBooking(b), null, 409, { problem })
      }
      await noticeFor(ctx, 'state_set').run()
      return seeOther(backOf(lang, body, b))
    },
    'visits.state',
  )
  onlyMethods(routes, state, true)

  // R68, BA-60 (openapi 1.9.0, change request booking-move-path): a booked booking that has not
  // arrived moves to another doctor at the same time when that doctor is free then.
  const move = pattern(portalPaths.staff.checkIn).replace('/check-in/', '/move/')
  getRedirect(routes, move, today)
  routes.post(
    move,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      const day = dayOfBooking(b)
      const doctorId = parseId(one(body, 'doctor'))
      if (doctorId === null) return dayPage(ctx, lang, day, null, 422)
      const cal = await calendarOf(ctx.db, ctx.config, doctorId)
      if (cal?.doctor.active !== 1) return notFoundIn(ctx, lang)
      const refused = moveProblem(b)
      if (refused !== null) return dayPage(ctx, lang, day, null, 409, { problem: refused })
      // The same doctor as now: nothing changes, the same answer.
      if (b.doctor_id === cal.doctorId) {
        await noticeFor(ctx, 'saved').run()
        return seeOther(backOf(lang, body, b))
      }
      const onGrid = (await gridOn(ctx.db, cal, day)).includes(b.starts_at)
      let changed: number
      try {
        const [result] = await ctx.db.batch([
          moveStatement(ctx.db, b.id, cal.doctorId, onGrid),
          audit(ctx, 'booking_move', {
            patient: b.patient_id,
            fields: ['doctor'],
            afterChange: true,
          }),
        ])
        changed = result?.meta.changes ?? 0
      } catch (err) {
        // The unique index (doctor_id, starts_at) is the last guard: another booking took the
        // time between the statement's check and its write.
        if (uniqueColumn(err, 'booking') === null) throw err
        changed = 0
      }
      if (changed !== 1) {
        const now = (await bookingById(ctx.db, b.id)) ?? b
        const problem = moveProblem(now) ?? 'taken'
        return dayPage(ctx, lang, day, null, 409, { problem })
      }
      await noticeFor(ctx, 'saved').run()
      return seeOther(backOf(lang, body, b))
    },
    'visits.check_in',
  )
  onlyMethods(routes, move, true)
}

export function registerCheckIn(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
