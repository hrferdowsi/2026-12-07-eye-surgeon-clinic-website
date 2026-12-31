// Payments and fee adjustments (cr-8-T25; R79, R80; BA-72, BA-73; openapi.yaml
// /{plang}/staff/bookings/{id}/payment/, .../fee/, /{plang}/staff/patients/{pid}/visits/; P9, P12,
// P13, P14). The guard has checked the session, Origin, CSRF and the action: recording a payment
// is admin and assistant (`payments.record`, a doctor gets 403); a free or adjusted fee is admin
// and doctor (`payments.fee`, an assistant gets 403). Every write is one batch with its audit
// line, written only when the write changed a row; while acting the line names both logins (P13).
// The portal never reads these tables: no portal view model holds a payment (R79).
import { instantAt } from '@clinic/backend/pure'
import {
  portalPaths,
  tehranDate,
  toInstant,
  type CoreLang,
  type FieldError,
  type FormValues,
  type RecordSection,
  type VisitWithMoneyVM,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import { audit } from '../audit.js'
import {
  bookingById,
  bookingsOfPatient,
  loginsByIds,
  patientById,
  type BookingRow,
  type PatientRow,
} from '../db/index.js'
import { portalRows } from '../diary/index.js'
import {
  feeClearStatement,
  feeForm,
  feeWriteStatement,
  moneyOf,
  paymentFields,
  paymentForm,
  paymentVersionStatement,
  paymentWriteStatement,
  type Writer,
} from '../office/payments.js'
import { authorOf } from './admin.js'
import { recordOf, recordPage } from './patients.js'
import { actingAdminOf, actorOf, LANGS, noticeFor, notFoundIn, sessionOf } from './portal-staff.js'
import { seeOther } from './respond.js'
import type { Ctx, RouteTable } from './routes.js'
import { dayPage } from './staff-day.js'
import { getRedirect, idOf, onlyMethods } from './staff-kit.js'

const instant = (seconds: number) => toInstant(new Date(seconds * 1000))

const checkedIn = (b: BookingRow): boolean =>
  b.status === 'booked' &&
  b.patient_id !== null &&
  (b.visit_state === 'arrived' || b.visit_state === 'in_exam' || b.visit_state === 'seen')

/** The visits section (VisitWithMoneyVM): the record's bookings, newest first, at most 50, with
 *  payment and fee and who wrote them. Five reads, whatever the number of visits. The sealed
 *  record's page reads it too (cr-11-T45). */
export async function visitsBody(
  ctx: Ctx,
  lang: CoreLang,
  p: Pick<PatientRow, 'id'>,
  form: { values: FormValues; errors: FieldError[]; problem?: 'not_checked_in' } = {
    values: {},
    errors: [],
  },
): Promise<RecordSection> {
  const bookings = await bookingsOfPatient(ctx.db, p.id)
  const [rows, money] = await Promise.all([
    portalRows(ctx.db, ctx.config, lang, bookings, sessionOf(ctx).role, { sealed: true }),
    moneyOf(
      ctx.db,
      bookings.map((b) => b.id),
    ),
  ])
  const ids = new Set<number>()
  for (const x of [...money.payments.values(), ...money.fees.values()]) {
    ids.add(x.author)
    if (x.acting_admin !== null) ids.add(x.acting_admin)
  }
  const people = new Map(
    (ids.size === 0 ? [] : await loginsByIds(ctx.db, [...ids])).map((r) => [r.id, r]),
  )
  const role = sessionOf(ctx).role
  const visits: VisitWithMoneyVM[] = bookings.map((b, i) => {
    const pay = money.payments.get(b.id)
    const fee = money.fees.get(b.id)
    const row = rows[i]
    if (row === undefined) throw new Error('portalRows: a row is missing')
    return {
      booking: row,
      payment:
        pay === undefined
          ? null
          : {
              state: pay.state,
              amount: pay.amount,
              method: pay.method,
              receipt: pay.receipt,
              note: pay.note,
              at: instant(pay.edited_at ?? pay.created_at),
              by: authorOf(people, lang, pay.author, pay.acting_admin),
              corrected: pay.edited_at !== null,
            },
      fee:
        fee === undefined
          ? null
          : {
              kind: fee.kind,
              amount: fee.amount,
              percent: fee.percent,
              why: fee.reason,
              by: authorOf(people, lang, fee.author, fee.acting_admin),
            },
      can: {
        payment: allows(role, 'payments.record') && checkedIn(b),
        fee: allows(role, 'payments.fee') && b.status === 'booked',
        state: allows(role, 'visits.state') && b.status === 'booked',
      },
    }
  })
  return {
    section: 'visits',
    visits,
    form: { token: '', values: form.values, errors: form.errors, problem: form.problem ?? null },
  }
}

/** `values` with `booking`, the path's id (1.17.0, change request visits-form-booking). */
const withBooking = (values: FormValues, b: BookingRow): FormValues => ({
  ...values,
  booking: String(b.id),
})

/** The visits section of a 409 `not_checked_in` (1.13.0); (1.17.0, change request
 *  visits-form-booking) `values.booking` names the visit sent. */
const notCheckedIn = (ctx: Ctx, lang: CoreLang, p: PatientRow, b: BookingRow) =>
  visitsBody(ctx, lang, p, {
    values: withBooking({}, b),
    errors: [],
    problem: 'not_checked_in',
  })

/** The visits section of a refused payment or fee: the fields as sent and (1.17.0, change request
 *  visits-form-booking) `booking`, the path's id, so the page reopens that visit's form. */
const refusedForm = (
  ctx: Ctx,
  lang: CoreLang,
  p: PatientRow,
  b: BookingRow,
  form: { values: FormValues; errors: FieldError[] },
) =>
  visitsBody(ctx, lang, p, {
    values: withBooking(form.values, b),
    errors: form.errors,
  })

const writerOf = (ctx: Ctx): Writer => {
  const s = sessionOf(ctx)
  return { at: ctx.now, author: actorOf(s), actingAdmin: actingAdminOf(s) }
}

const dayOf = (b: BookingRow) => tehranDate(instantAt(b.starts_at))

/** The record a booking is linked to, live (not merged), or null. */
async function recordOfBooking(ctx: Ctx, b: BookingRow): Promise<PatientRow | null> {
  if (b.patient_id === null) return null
  const p = await patientById(ctx.db, b.patient_id)
  return p !== null && p.merged_into === null ? p : null
}

function register(routes: RouteTable, lang: CoreLang): void {
  const today = portalPaths.staff.today(lang)
  const pattern = (build: (lang: CoreLang, id: number) => string) =>
    build(lang, 1).replace('/1/', '/:id/')

  // R79, BA-72: record or correct the payment of a checked-in visit.
  const payment = pattern(portalPaths.staff.payment)
  getRedirect(routes, payment, today)
  routes.post(
    payment,
    async ({ ctx, params, body }) => {
      const id = idOf(params.id)
      const b = id === null ? null : await bookingById(ctx.db, id)
      if (b === null) return notFoundIn(ctx, lang)
      const p = await recordOfBooking(ctx, b)
      // 409 (contract 1.13.0, change request payment-not-checked-in): the record's visits section
      // with problem `not_checked_in`, or, with no record, the booking's day with `not_linked`.
      // Nothing written.
      if (p === null) return dayPage(ctx, lang, dayOf(b), null, 409, { problem: 'not_linked' })
      if (!checkedIn(b)) return recordPage(ctx, lang, p, await notCheckedIn(ctx, lang, p, b), 409)
      const form = paymentForm(body)
      if (!form.ok) {
        return recordPage(ctx, lang, p, await refusedForm(ctx, lang, p, b, form), 422)
      }
      const before = (await moneyOf(ctx.db, [b.id])).payments.get(b.id)
      const w = writerOf(ctx)
      const [, written] = await ctx.db.batch([
        paymentVersionStatement(ctx.db, b.id, w),
        paymentWriteStatement(ctx.db, b.id, form.data, w),
        audit(ctx, before === undefined ? 'payment_record' : 'payment_correct', {
          patient: { booking: b.id },
          fields: paymentFields(before, form.data),
          afterChange: true,
        }),
      ])
      if (written?.meta.changes !== 1) {
        // (Q11 d) The record was deleted meanwhile: 404.
        if ((await bookingById(ctx.db, b.id)) === null) return notFoundIn(ctx, lang)
        // The visit changed between the read and the write (cancelled or undone): nothing kept.
        return recordPage(ctx, lang, p, await notCheckedIn(ctx, lang, p, b), 409)
      }
      await noticeFor(ctx, 'payment_saved').run()
      return seeOther(portalPaths.staff.section(lang, p.id, 'visits'))
    },
    'payments.record',
  )
  onlyMethods(routes, payment, true)

  // R80, BA-73: free, an adjustment with its reason, or the normal fee again.
  const fee = pattern(portalPaths.staff.fee)
  getRedirect(routes, fee, today)
  routes.post(
    fee,
    async ({ ctx, params, body }) => {
      const id = idOf(params.id)
      const b = id === null ? null : await bookingById(ctx.db, id)
      if (b === null) return notFoundIn(ctx, lang)
      const p = await recordOfBooking(ctx, b)
      const back = p === null ? null : portalPaths.staff.section(lang, p.id, 'visits')
      const form = feeForm(body)
      if (!form.ok) {
        return p === null
          ? dayPage(ctx, lang, dayOf(b), null, 422)
          : recordPage(ctx, lang, p, await refusedForm(ctx, lang, p, b, form), 422)
      }
      if (b.status !== 'booked') {
        return dayPage(ctx, lang, dayOf(b), null, 409, { problem: 'not_booked' })
      }
      const d = form.data
      const target = { patient: { booking: b.id }, afterChange: true }
      const [written] = await ctx.db.batch(
        d.kind === 'normal'
          ? [feeClearStatement(ctx.db, b.id), audit(ctx, 'fee_clear', target)]
          : [
              feeWriteStatement(ctx.db, b.id, d, writerOf(ctx)),
              audit(ctx, 'fee_set', { ...target, fields: ['kind', 'amount', 'percent', 'why'] }),
            ],
      )
      const wrote = written?.meta.changes === 1
      if (!wrote) {
        // (Q11 d, bug cr-11-sit8-pen-01) The visit can no longer be read: 404.
        if ((await bookingById(ctx.db, b.id)) === null) return notFoundIn(ctx, lang)
        if (d.kind !== 'normal') {
          return dayPage(ctx, lang, dayOf(b), null, 409, { problem: 'not_booked' })
        }
      }
      // The normal fee on a visit that has it already: no error, and no word of saving.
      if (wrote) await noticeFor(ctx, 'fee_saved').run()
      return seeOther(back ?? portalPaths.staff.day(lang, dayOf(b)))
    },
    'payments.fee',
  )
  onlyMethods(routes, fee, true)

  // The record's visits section: every booking with its status, payment and fee; the payment
  // form for admin and assistant, the fee form for admin and doctor (`can`). Audited `open`.
  const visits = portalPaths.staff.section(lang, 0, 'visits').replace('/0/', '/:pid/')
  routes.get(
    visits,
    async ({ ctx, params }) => {
      const p = await recordOf(ctx, params.pid)
      if (p === null) return notFoundIn(ctx, lang)
      // R63: a merged record's pages are its kept record's.
      if (p.merged_into !== null) {
        return seeOther(portalPaths.staff.section(lang, p.merged_into, 'visits'))
      }
      return recordPage(ctx, lang, p, await visitsBody(ctx, lang, p))
    },
    'patients.open',
  )
  onlyMethods(routes, visits, false)
}

export function registerPayments(routes: RouteTable): void {
  for (const lang of LANGS) register(routes, lang)
}
