// Visits on the staff pages (cr-8-T18; R69, R70; D36): a booking row with its portal fields
// (BookingRowPortalFields), and the problem a refused check-in or state change names.
import { bookingRowVM, instantAt } from '@clinic/backend/pure'
import type {
  BookingRowPortalFields,
  BookingRowVM,
  CoreLang,
  SiteConfig,
  StaffRef,
  VisitStatus,
} from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { doctors, loginsByIds, patientsByIds, type BookingRow } from '../db/index.js'
import { authorOf } from '../http/admin.js'
import type { VisitStateValue } from '../db/visits.js'
import { moneyOf, type FeeRow, type PaymentRow } from '../office/payments.js'
import { rowVM } from '../records/index.js'
import { doctorRef } from './doctors.js'

export type PortalBookingRow = BookingRowVM & BookingRowPortalFields

/** R69's six words from `status` and `visit_state` (D36). */
export function visitStatusOf(b: BookingRow): VisitStatus {
  if (b.status === 'cancelled') return 'cancelled'
  return b.visit_state ?? 'booked'
}

/** The rows of `bookings` with their doctor, record, payment state and fee (cr-8-T25, R79, R80:
 *  every staff role sees them on the day's row): four reads, whatever the number of rows, and a
 *  fifth for the fees' authors when there is a fee (1.15.0, change request row-fee-reason). */
export async function portalRows(
  db: D1Database,
  config: SiteConfig,
  lang: CoreLang,
  bookings: readonly BookingRow[],
): Promise<PortalBookingRow[]> {
  const ids = [...new Set(bookings.flatMap((b) => (b.patient_id === null ? [] : [b.patient_id])))]
  const [cals, patients, money] = await Promise.all([
    doctors(db),
    patientsByIds(db, ids),
    moneyOf(
      db,
      bookings.map((b) => b.id),
    ),
  ])
  const authorIds = new Set<number>()
  for (const f of money.fees.values()) {
    authorIds.add(f.author)
    if (f.acting_admin !== null) authorIds.add(f.acting_admin)
  }
  const people = new Map(
    (authorIds.size === 0 ? [] : await loginsByIds(db, [...authorIds])).map((r) => [r.id, r]),
  )
  const feeOnRow = (f: FeeRow | undefined): BookingRowPortalFields['fee'] =>
    f === undefined
      ? null
      : {
          kind: f.kind,
          amount: f.amount,
          percent: f.percent,
          why: f.reason,
          by: authorOf(people, lang, f.author, f.acting_admin),
        }
  const doctorOf = new Map<number, StaffRef>(cals.map((d) => [d.id, doctorRef(config, d, lang)]))
  const patientOf = new Map(patients.map((p) => [p.id, rowVM(p)]))
  return bookings.map((b) => ({
    ...bookingRowVM(b),
    doctor: doctorOf.get(b.doctor_id) ?? { id: b.doctor_id, name: '', role: 'doctor', title: null },
    patient: b.patient_id === null ? null : (patientOf.get(b.patient_id) ?? null),
    visitStatus: visitStatusOf(b),
    arrivedAt: b.arrived_at === null ? null : instantAt(b.arrived_at),
    patientNumberHint: b.patient_number_hint,
    surgeryHint: b.surgery_hint,
    referralName: b.referral_name ?? '',
    payment: paymentOnRow(money.payments.get(b.id)),
    fee: feeOnRow(money.fees.get(b.id)),
    bookedBy: b.source === 'staff' ? 'staff' : b.booked_by !== null ? 'portal' : 'guest',
  }))
}

const paymentOnRow = (p: PaymentRow | undefined): BookingRowPortalFields['payment'] =>
  p === undefined ? null : { state: p.state, amount: p.amount }

export type CheckInProblem = 'not_booked' | 'already' | 'not_linked'

/** Why a check-in of `b` was refused (read after the guarded update changed nothing). */
export function checkInProblem(b: BookingRow): CheckInProblem {
  if (b.status !== 'booked') return 'not_booked'
  if (b.patient_id === null) return 'not_linked'
  return 'already'
}

export type MoveProblem = 'not_booked' | 'already'

/** (cr-8-T17b, openapi 1.9.0) Why `b` cannot move to any doctor, or null when it can: cancelled is
 *  `not_booked`; any visit state (arrived or later, or a no-show) is `already`. A doctor busy,
 *  closed or not working at that time is `taken`, which only the guarded update can tell. */
export function moveProblem(b: BookingRow): MoveProblem | null {
  if (b.status !== 'booked') return 'not_booked'
  return b.visit_state === null ? null : 'already'
}

export type StateProblem = 'not_linked' | 'not_booked' | 'order'

/** Why a state change was refused, or null when the visit already has that state (nothing to
 *  change, not an error). */
export function stateProblem(b: BookingRow, state: VisitStateValue): StateProblem | null {
  if (b.status !== 'booked') return 'not_booked'
  const now = b.visit_state
  if (state === 'booked') return now === null ? null : 'order'
  if (now === state) return null
  if ((state === 'in_exam' || state === 'seen') && b.patient_id === null) return 'not_linked'
  return 'order'
}
