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
  type StaffLinkVM,
} from '@clinic/shared/core'
import { audit } from '../audit.js'
import {
  bookingById,
  checkInStatement,
  likelyPatients,
  linkAndArriveStatement,
  linkOnlyStatement,
  moveStatement,
  relinkStatement,
  reopenFollowUpStatement,
  unlinkVisitStatement,
  referralFromBookingStatement,
  consentFromBookingStatement,
  patientById,
  searchPatients,
  visitStateStatement,
  noticeStatement,
  uniqueColumn,
  withdrawCopiedConsentStatement,
  type BookingRow,
  type VisitStateValue,
  mustHold,
  wasNotHeld,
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
import { rowVM, withEmail } from '../records/index.js'
import { selfLinkEmailStatements } from '../records/links.js'
import { sameOfRecord } from '../records/match.js'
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
  // (Q23) A missed visit is linked and stays missed: a link never checks it in.
  b.visit_state !== 'no_show' && dayOfBooking(b) === tehranDate(instantAt(ctx.now))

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
async function likelyFor(ctx: Ctx, b: BookingRow): Promise<StaffLinkVM['likely']> {
  const { first, last } = nameValues(b)
  const rows = await likelyPatients(ctx.db, {
    phone: b.phone,
    nameKey: nameKey(`${first}${last}`),
    hint: b.patient_number_hint,
  })
  const found = rows.map((p) => {
    const matched: PatientRowVM['matched'] = []
    if (p.m_tel === 1) matched.push('tel')
    if (p.m_name === 1) matched.push('name')
    if (p.m_hint === 1) matched.push('number_hint')
    return { ...withEmail(rowVM(p, matched), p), same: sameOf(matched) }
  })
  // Q23: `likely` when exactly one record agrees on two of the three.
  const strong = found.filter((r) => r.same.length >= 2)
  return found.map((r) => ({
    ...r,
    kind: strong.length === 1 && r === strong[0] ? 'likely' : 'possible',
  }))
}

const SAME = { number_hint: 'number', tel: 'phone', name: 'name' } as const

/** What of the booking's number, phone and name the record agrees with, in that order. */
const sameOf = (matched: PatientRowVM['matched']): ('number' | 'phone' | 'name')[] =>
  (['number_hint', 'tel', 'name'] as const).filter((m) => matched.includes(m)).map((m) => SAME[m])

/** (cr-11-T69, R105, Q13) The address a link gives a record that has none: the one typed on the
 *  desk's new-record form, sent by its similar-patient page, else the booking's. */
function linkEmail(body: FormBody, b: BookingRow): string | null {
  const typed = cleanText(one(body, 'email'))
  const valid = lengthOf(typed) > LIMITS.emailMax ? null : normaliseEmail(typed)
  return valid ?? normaliseEmail(b.email ?? '')
}

/** (cr-11-T152, Q23) The earlier record of a changed or removed link when its email equals the
 *  booking's, for staff to check; its email is never changed. Null otherwise. */
async function sameEmailRecord(ctx: Ctx, b: BookingRow, from: number): Promise<number | null> {
  const email = normaliseEmail(b.email ?? '')
  if (email === null) return null
  const earlier = await patientById(ctx.db, from)
  return earlier !== null && normaliseEmail(earlier.email ?? '') === email ? earlier.id : null
}

type LinkProblem = NonNullable<StaffLinkVM['form']['problem']> | 'seen'

async function linkPage(
  ctx: Ctx,
  lang: CoreLang,
  b: BookingRow,
  status: number,
  extra: {
    results?: PatientRowVM[] | null
    values?: FormValues
    problem?: LinkProblem | null
  } = {},
): Promise<Response> {
  const [chrome, booking, likely, current] = await Promise.all([
    portalChrome(ctx, sessionOf(ctx), lang),
    rowOf(ctx, lang, b),
    likelyFor(ctx, b),
    b.patient_id === null ? Promise.resolve(null) : patientById(ctx.db, b.patient_id),
  ])
  // (cr-11-T113, Q23) The record linked now is shown first and is in neither list.
  const other = (r: PatientRowVM) => r.id !== current?.id
  return portalPage(
    status,
    portalRenderer(ctx).staffPortal.link({
      chrome,
      booking,
      likely: likely.filter(other),
      results: extra.results?.filter(other) ?? null,
      // (1.27.10, Q23) `same`: what the record linked now agrees with the visit on.
      current:
        current === null
          ? null
          : {
              ...withEmail(rowVM(current), current),
              same: await sameOfRecord(ctx.db, b, current.id),
            },
      arrives: current === null && arrivesOnLink(ctx, b),
      form: {
        token: '',
        values: extra.values ?? {},
        errors: [],
        // The contract's 409 problem `seen` is not in StaffLinkVM's type yet (change request).
        problem: extra.problem ?? null,
      },
    }),
  )
}

/** Why a link, a change or a removal was refused, from the booking as it is now. */
function refusal(now: BookingRow): 'not_booked' | 'seen' | null {
  if (now.status !== 'booked') return 'not_booked'
  return now.visit_state === 'seen' ? 'seen' : null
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
    // (cr-11-T114, BA-144) The language the patient booked in.
    lang: b.lang,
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
        audit(ctx, 'visit_check_in', { patient: { booking: b.id }, afterChange: true }),
      ])
      if (changed?.meta.changes !== 1) {
        const now = await bookingById(ctx.db, b.id)
        if (now === null) return notFoundIn(ctx, lang)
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
      if (b === null) return notFoundIn(ctx, lang)
      // (cr-11-T113, Q23) A visit that is seen or cancelled: to its day.
      if (refusal(b) !== null) return seeOther(portalPaths.staff.day(lang, dayOfBooking(b)))
      return linkPage(ctx, lang, b, 200)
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
                // (cr-11-T113, Q23) Whole phone and email: staff decide whose file it is.
                withEmail(rowVM(row), row),
              )
        return linkPage(ctx, lang, b, 200, { results, values })
      }
      const patientId = parseId(patientText)
      const p = patientId === null ? null : await patientById(ctx.db, patientId)
      // P9: unknown, archived or merged is 404.
      if (!(p?.archived_at === null && p.merged_into === null)) {
        return notFoundIn(ctx, lang)
      }
      // (cr-11-T113, Q23) `replace`: the record linked now; `only=link`: never check in.
      const replaceText = one(body, 'replace')
      const from = replaceText === '' ? null : (parseId(replaceText) ?? 0)
      const refused = async () => {
        // (Q11 d; bug cr-11-sit10-pen-01) The record was deleted, merged away or archived, or the
        // visit removed, since they were read: 404, not "already linked".
        const [record, now] = await Promise.all([
          patientById(ctx.db, p.id),
          bookingById(ctx.db, b.id),
        ])
        if (now === null || !(record?.archived_at === null && record.merged_into === null)) {
          return notFoundIn(ctx, lang)
        }
        return linkPage(ctx, lang, now, 409, { problem: refusal(now) ?? 'already_linked' })
      }
      if (from !== null && from !== b.patient_id) return refused()
      // The record already linked: nothing changes.
      if (from !== null && from === p.id && refusal(b) === null) {
        return seeOther(backOf(lang, body, b))
      }
      const email = linkEmail(body, b)
      const own = await ownLoginIds(ctx.db, [p.id])
      // (cr-11-T69, R105) Before the link, each under the link's own condition: an empty record
      // takes the email, then the record and its own login meet (Q13 a).
      const emails = [
        ...(email === null ? [] : addEmailStatements(ctx, p.id, email, b.id, from)),
        ...own.flatMap((login) => selfLinkEmailStatements(ctx, login, p.id, b.id, from)),
      ]
      const link = (arrives: boolean) =>
        from !== null
          ? [
              relinkStatement(ctx.db, b.id, from, p.id),
              // One line on each record, the second written only if the first was.
              audit(ctx, 'booking_relink', { patient: p.id, afterChange: true }),
              audit(ctx, 'booking_relink', { patient: from, afterChange: true }),
              reopenFollowUpStatement(ctx.db, b.id, from),
              // (cr-11-T152) What the wrong link had copied is undone.
              withdrawCopiedConsentStatement(ctx.db, b.id, from),
            ]
          : [
              arrives
                ? linkAndArriveStatement(ctx.db, b.id, p.id, ctx.now)
                : linkOnlyStatement(ctx.db, b.id, p.id),
              audit(ctx, 'visit_link', { patient: p.id, afterChange: true }),
            ]
      /** True when the booking was linked. */
      const write = async (arrives: boolean): Promise<boolean> => {
        // (bug cr-11-sit8-pen-02) A check-in stands or falls whole with the visit not marked
        // "did not attend", the email written before the link included.
        const unmarked = `NOT EXISTS (SELECT 1 FROM booking WHERE id = ?1 AND visit_state = 'no_show')`
        const guard = arrives ? [mustHold(ctx.db, unmarked, b.id)] : []
        const results = await ctx.db.batch([
          ...guard,
          ...emails,
          ...link(arrives),
          // (cr-8-T29-regression-4, R92) The record keeps the booking's referral when it has none.
          referralFromBookingStatement(ctx.db, b.id, p.id),
          consentFromBookingStatement(ctx.db, b.id, p.id),
        ])
        return results[guard.length + emails.length]?.meta.changes === 1
      }
      let arrives = from === null && one(body, 'only') !== 'link' && arrivesOnLink(ctx, b)
      const linked = await write(arrives).catch(async (err: unknown) => {
        if (!wasNotHeld(err)) throw err
        // (Q23) Marked a moment before: the visit is linked and stays missed.
        arrives = false
        return write(false)
      })
      if (!linked) return refused()
      let check: number | null = null
      if (from === null) {
        await noticeFor(ctx, arrives ? 'checked_in' : 'linked').run()
      } else {
        check = await sameEmailRecord(ctx, b, from)
        await noticeStatement(ctx.db, sessionOf(ctx).id, 'visit_relinked', b.id, check).run()
      }
      // (1.27.17, bug cr-11-sit10-functional-2) To the list the link was sent from; as with a
      // removed link, to the booking's day when there is a record to check.
      return seeOther(
        check === null ? backOf(lang, body, b) : portalPaths.staff.day(lang, dayOfBooking(b)),
      )
    },
    'visits.check_in',
  )
  onlyMethods(routes, link, true)

  // (cr-11-T113, Q23, BA-143) The question before removing a link, and the removal.
  const unlink = pattern(portalPaths.staff.unlink)
  routes.get(
    unlink,
    async ({ ctx, params }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      const p =
        b.patient_id === null || refusal(b) !== null
          ? null
          : await patientById(ctx.db, b.patient_id)
      if (p === null) return seeOther(portalPaths.staff.day(lang, dayOfBooking(b)))
      const [chrome, booking] = await Promise.all([
        portalChrome(ctx, sessionOf(ctx), lang),
        rowOf(ctx, lang, b),
      ])
      const patient = {
        id: p.id,
        number: p.number,
        first: p.first_name,
        last: p.last_name,
        firstEn: p.first_name_en,
        lastEn: p.last_name_en,
      }
      return portalPage(200, ctx.renderer.staff.unlink({ chrome, booking, patient }))
    },
    'visits.check_in',
  )
  routes.post(
    unlink,
    async ({ ctx, params, body }) => {
      const b = await bookingOf(ctx, params.id)
      if (b === null) return notFoundIn(ctx, lang)
      const from = parseId(one(body, 'patient'))
      if (from === null) return dayPage(ctx, lang, dayOfBooking(b), null, 422)
      const [changed] = await ctx.db.batch([
        unlinkVisitStatement(ctx.db, b.id, from),
        audit(ctx, 'booking_unlink', { patient: from, afterChange: true }),
        reopenFollowUpStatement(ctx.db, b.id, from),
        withdrawCopiedConsentStatement(ctx.db, b.id, from),
      ])
      if (changed?.meta.changes !== 1) {
        const now = await bookingById(ctx.db, b.id)
        if (now === null) return notFoundIn(ctx, lang)
        // The contract's 409 problem `seen` is not in StaffDayVM's type yet (change request).
        const problem = (refusal(now) ?? 'not_linked') as 'not_linked'
        return dayPage(ctx, lang, dayOfBooking(b), null, 409, { problem })
      }
      const check = await sameEmailRecord(ctx, b, from)
      await noticeStatement(ctx.db, sessionOf(ctx).id, 'visit_unlinked', b.id, check).run()
      // (1.27.0) With a record to check, the booking's day, also when `back` names another page.
      return seeOther(
        check === null ? backOf(lang, body, b) : portalPaths.staff.day(lang, dayOfBooking(b)),
      )
    },
    'visits.check_in',
  )
  onlyMethods(routes, unlink, true)

  // R70, BA-63: a new record from the booking, with the similar step and the login choice.
  const desk = pattern(portalPaths.staff.newPatientAtDesk)
  /** Only a booked, unlinked booking that has not arrived (a missed one too, Q23) is linked to a new record; else the
   *  409 with the link page, from the booking as it is now. */
  const unlinkable = (ctx: Ctx, b: BookingRow): Promise<Response> | null => {
    if (
      b.status === 'booked' &&
      b.patient_id === null &&
      (b.visit_state ?? 'no_show') === 'no_show'
    )
      return null
    const problem = b.status !== 'booked' ? 'not_booked' : 'already_linked'
    return linkPage(ctx, lang, b, 409, { problem })
  }
  const deskBooking = async (ctx: Ctx, b: BookingRow) => ({
    // (bug cr-11-sit8-pen-02) Read after a check-in that was not written.
    missed: async () => (await bookingById(ctx.db, b.id))?.visit_state === 'no_show',
    refused: async () => unlinkable(ctx, (await bookingById(ctx.db, b.id)) ?? b),
    booking: await rowOf(ctx, lang, b),
    arrives: arrivesOnLink(ctx, b),
    // (cr-11-T114, BA-144) Shown on the form and never saved: the child's age beside the empty
    // birth date, and the patient number that was typed.
    fromBooking: {
      age: b.age,
      numberHint: b.patient_number_hint ?? null,
    },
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
      const refused = unlinkable(ctx, b)
      if (refused !== null) return refused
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
        audit(ctx, 'visit_state', { patient: { booking: b.id }, afterChange: true }),
      ])
      if (changed?.meta.changes !== 1) {
        const now = await bookingById(ctx.db, b.id)
        if (now === null) return notFoundIn(ctx, lang)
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
            patient: { booking: b.id },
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
        const now = await bookingById(ctx.db, b.id)
        if (now === null) return notFoundIn(ctx, lang)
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
