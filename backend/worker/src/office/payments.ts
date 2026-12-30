// Payments and fee adjustments on a visit (cr-8-T25; R79, R80; BA-72, BA-73; openapi.yaml
// /{plang}/staff/bookings/{id}/payment/ and /fee/, PaymentForm, FeeForm; P13, P14, P17;
// architecture 3.9 `payment`, `fee_adjustment`, `entry_version`; standards 13g "D1 writes").
//
// A payment is recorded on a checked-in visit only (a booked booking linked to a record that has
// arrived, is in examination or was seen): the rule is inside the write. A correction copies the
// payment as it stood into `entry_version` (append-only, D37) in the same batch, then changes the
// row: the row is always the latest version, by its latest author. A fee is free or an
// adjustment (an amount or a percentage) with a reason, or cleared. Money is whole toman.
import { recordOpen } from '../db/live.js'
import {
  cleanText,
  normaliseDigits,
  one,
  type FieldError,
  type FormBody,
  type FormValues,
  type PayMethod,
  type PaymentState,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all } from '../db/index.js'

export const MAX_TOMAN = 1_000_000_000

const STATES: readonly PaymentState[] = ['paid', 'part', 'unpaid']
const METHODS: readonly PayMethod[] = ['cash', 'card_machine', 'card_to_card', 'other']
const FEES = ['normal', 'free', 'adjust'] as const
type FeeChoice = (typeof FEES)[number]

/** Toman as typed (P17): Persian or Arabic digits; the separators `,` `٬` and spaces ignored;
 *  a whole number 0 to 1 000 000 000, else null. */
export function tomanOf(text: string): number | null {
  const t = normaliseDigits(text).replace(/[,\u066C\s]/g, '')
  if (!/^\d{1,10}$/.test(t)) return null
  const n = Number(t)
  return n <= MAX_TOMAN ? n : null
}

const tooLong = (text: string, max: number) => Array.from(text).length > max

export interface PaymentData {
  state: PaymentState
  amount: number | null
  method: PayMethod | null
  receipt: string
  note: string
}

type Form<T> =
  | { ok: true; data: T; values: FormValues }
  | { ok: false; values: FormValues; errors: FieldError[] }

/** PaymentForm: `paid` from its enum; `amount` and `pay_method` required unless `unpaid` (and
 *  not kept with `unpaid`); `receipt` up to 30 and `note` up to 300 code points. */
export function paymentForm(body: FormBody): Form<PaymentData> {
  const paid = one(body, 'paid')
  const amountText = cleanText(one(body, 'amount'))
  const methodText = one(body, 'pay_method')
  const receipt = cleanText(one(body, 'receipt'))
  const note = cleanText(one(body, 'note'))
  const values: FormValues = { paid, amount: amountText, pay_method: methodText, receipt, note }
  const errors: FieldError[] = []
  const state = STATES.find((s) => s === paid)
  if (state === undefined)
    errors.push({ field: 'paid', code: paid === '' ? 'required' : 'invalid' })
  const money = state !== undefined && state !== 'unpaid'
  const amount = tomanOf(amountText)
  const method = METHODS.find((m) => m === methodText) ?? null
  if (money && amountText === '') errors.push({ field: 'amount', code: 'required' })
  else if (money && amount === null) errors.push({ field: 'amount', code: 'invalid' })
  if (money && methodText === '') errors.push({ field: 'pay_method', code: 'required' })
  else if (money && method === null) errors.push({ field: 'pay_method', code: 'invalid' })
  if (tooLong(receipt, 30)) errors.push({ field: 'receipt', code: 'too_long' })
  if (tooLong(note, 300)) errors.push({ field: 'note', code: 'too_long' })
  if (errors.length > 0 || state === undefined) return { ok: false, values, errors }
  return {
    ok: true,
    data: {
      state,
      amount: money ? amount : null,
      method: money ? method : null,
      receipt,
      note,
    },
    values,
  }
}

export type FeeData =
  | { kind: 'normal' }
  | { kind: 'free' | 'adjust'; amount: number | null; percent: number | null; why: string }

/** FeeForm: `fee` from its enum; with `adjust`, exactly one of `adj_amount` (toman, at least 1)
 *  and `adj_percent` (1 to 100); `why` required with `free` and `adjust`, up to 300. */
export function feeForm(body: FormBody): Form<FeeData> {
  const feeText = one(body, 'fee')
  const amountText = cleanText(one(body, 'adj_amount'))
  const percentText = cleanText(one(body, 'adj_percent'))
  const why = cleanText(one(body, 'why'))
  const values: FormValues = {
    fee: feeText,
    adj_amount: amountText,
    adj_percent: percentText,
    why,
  }
  const errors: FieldError[] = []
  const fee: FeeChoice | undefined = FEES.find((f) => f === feeText)
  if (fee === undefined)
    errors.push({ field: 'fee', code: feeText === '' ? 'required' : 'invalid' })
  let amount: number | null = null
  let percent: number | null = null
  if (fee === 'adjust') {
    if (amountText === '' && percentText === '') {
      errors.push({ field: 'adj_amount', code: 'required' })
    } else if (amountText !== '' && percentText !== '') {
      // One of the two, never both: which one the office meant is not ours to guess.
      errors.push({ field: 'adj_percent', code: 'invalid' })
    } else if (amountText !== '') {
      amount = tomanOf(amountText)
      if (amount === null || amount < 1) errors.push({ field: 'adj_amount', code: 'invalid' })
    } else {
      const p = normaliseDigits(percentText).replace(/[%\u066A\s]/g, '')
      percent = /^\d{1,3}$/.test(p) && Number(p) >= 1 && Number(p) <= 100 ? Number(p) : null
      if (percent === null) errors.push({ field: 'adj_percent', code: 'invalid' })
    }
  }
  if ((fee === 'free' || fee === 'adjust') && why === '') {
    errors.push({ field: 'why', code: 'required' })
  }
  if (tooLong(why, 300)) errors.push({ field: 'why', code: 'too_long' })
  if (errors.length > 0 || fee === undefined) return { ok: false, values, errors }
  if (fee === 'normal') return { ok: true, data: { kind: 'normal' }, values }
  return { ok: true, data: { kind: fee, amount, percent, why }, values }
}

/** A visit that takes a payment (R79): booked, linked to a record, arrived or later. */
const CHECKED_IN = `b.status = 'booked' AND b.patient_id IS NOT NULL
  AND b.visit_state IN ('arrived', 'in_exam', 'seen') AND ${recordOpen('b.patient_id')}`

export interface PaymentRow {
  id: number
  booking_id: number
  state: PaymentState
  amount: number | null
  method: PayMethod | null
  receipt: string
  note: string
  author: number
  acting_admin: number | null
  created_at: number
  edited_at: number | null
}

export interface FeeRow {
  booking_id: number
  kind: 'free' | 'adjust'
  amount: number | null
  percent: number | null
  reason: string
  author: number
  acting_admin: number | null
}

/** The payments and fees of `bookingIds`: two reads, whatever the number of bookings. */
export async function moneyOf(
  db: D1Database,
  bookingIds: readonly number[],
): Promise<{ payments: Map<number, PaymentRow>; fees: Map<number, FeeRow> }> {
  if (bookingIds.length === 0) return { payments: new Map(), fees: new Map() }
  const ids = JSON.stringify([...new Set(bookingIds)])
  const [payments, fees] = await Promise.all([
    all<PaymentRow>(
      db,
      `SELECT id, booking_id, state, amount, method, receipt, note, author, acting_admin,
         created_at, edited_at
       FROM payment WHERE booking_id IN (SELECT value FROM json_each(?1))`,
      ids,
    ),
    all<FeeRow>(
      db,
      `SELECT booking_id, kind, amount, percent, reason, author, acting_admin
       FROM fee_adjustment WHERE booking_id IN (SELECT value FROM json_each(?1))`,
      ids,
    ),
  ])
  return {
    payments: new Map(payments.map((p) => [p.booking_id, p])),
    fees: new Map(fees.map((f) => [f.booking_id, f])),
  }
}

export interface Writer {
  at: number
  /** The acted-as login while acting (R58). */
  author: number
  actingAdmin: number | null
}

/** (R79) The payment as it stands, kept as its next earlier version: nothing when there is none
 *  or the visit is not checked in. `edited_at`, `editor` and `acting_admin` say when and by whom
 *  it was replaced; the text holds its own fields, author and time. */
export function paymentVersionStatement(
  db: D1Database,
  bookingId: number,
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor, acting_admin)
       SELECT 'payment', p.id,
         (SELECT coalesce(max(v.version), 0) + 1 FROM entry_version v
            WHERE v.entry_type = 'payment' AND v.entry_id = p.id),
         json_object('state', p.state, 'amount', p.amount, 'method', p.method,
           'receipt', p.receipt, 'note', p.note, 'author', p.author,
           'acting_admin', p.acting_admin, 'at', coalesce(p.edited_at, p.created_at)),
         ?2, ?3, ?4
       FROM payment p JOIN booking b ON b.id = p.booking_id
       WHERE p.booking_id = ?1 AND ${CHECKED_IN}`,
    )
    .bind(bookingId, w.at, w.author, w.actingAdmin)
}

/** Records or corrects the payment of a checked-in visit: one row changed, else none. */
export function paymentWriteStatement(
  db: D1Database,
  bookingId: number,
  d: PaymentData,
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO payment (booking_id, state, amount, method, receipt, note, author, acting_admin,
         created_at)
       SELECT b.id, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM booking b WHERE b.id = ?1 AND ${CHECKED_IN}
       ON CONFLICT (booking_id) DO UPDATE SET state = excluded.state, amount = excluded.amount,
         method = excluded.method, receipt = excluded.receipt, note = excluded.note,
         author = excluded.author, acting_admin = excluded.acting_admin,
         edited_at = excluded.created_at`,
    )
    .bind(bookingId, d.state, d.amount, d.method, d.receipt, d.note, w.author, w.actingAdmin, w.at)
}

/** The audit line's field names (P14): every field on a first record, the changed ones on a
 *  correction. Never a value. */
export function paymentFields(before: PaymentRow | undefined, d: PaymentData): string[] {
  const names = ['state', 'amount', 'method', 'receipt', 'note'] as const
  if (before === undefined) return [...names]
  return names.filter((k) => before[k] !== d[k])
}

/** Free or an adjustment on a booked booking (R80); one row changed, else none. */
export function feeWriteStatement(
  db: D1Database,
  bookingId: number,
  d: Extract<FeeData, { why: string }>,
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO fee_adjustment (booking_id, kind, amount, percent, reason, author, acting_admin,
         created_at)
       SELECT b.id, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM booking b
       WHERE b.id = ?1 AND b.status = 'booked' AND ${recordOpen('b.patient_id')}
       ON CONFLICT (booking_id) DO UPDATE SET kind = excluded.kind, amount = excluded.amount,
         percent = excluded.percent, reason = excluded.reason, author = excluded.author,
         acting_admin = excluded.acting_admin, created_at = excluded.created_at`,
    )
    .bind(bookingId, d.kind, d.amount, d.percent, d.why, w.author, w.actingAdmin, w.at)
}

/** The normal fee again: the adjustment removed (one row, or none when there was none). */
export function feeClearStatement(db: D1Database, bookingId: number): D1PreparedStatement {
  return db
    .prepare(
      `DELETE FROM fee_adjustment WHERE booking_id = ?1 AND EXISTS
         (SELECT 1 FROM booking b WHERE b.id = ?1 AND ${recordOpen('b.patient_id')})`,
    )
    .bind(bookingId)
}
