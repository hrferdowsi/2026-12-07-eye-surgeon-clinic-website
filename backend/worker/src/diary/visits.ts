// Visits on the staff pages (cr-8-T18; R69, R70; D36): a booking row with its portal fields
// (BookingRowPortalFields), and the problem a refused check-in or state change names.
import { bookingRowVM, instantAt } from '@clinic/backend/pure'
import type {
  BookingRowPortalFields,
  BookingRowVM,
  CoreLang,
  Role,
  SiteConfig,
  StaffRef,
  VisitActionsVM,
  VisitStatus,
} from '@clinic/shared/core'
import { allows } from '../access.js'
import type { D1Database } from '../bindings.js'
import { doctors, loginsByIds, patientsByIds, type BookingRow } from '../db/index.js'
import { authorOf } from '../http/admin.js'
import type { VisitStateValue } from '../db/visits.js'
import { moneyOf, type FeeRow, type PaymentRow } from '../office/payments.js'
import { rowVM } from '../records/index.js'
import { matchesOf } from '../records/match.js'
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
  /** Whose page it is: the next step offered is one this role may take. */
  role: Role,
  /** Only for a record's own visits section, which the admin reads for a sealed one too. */
  { sealed = false }: { sealed?: boolean } = {},
): Promise<PortalBookingRow[]> {
  const ids = [...new Set(bookings.flatMap((b) => (b.patient_id === null ? [] : [b.patient_id])))]
  // (cr-11-T109, Q23) A doctor is told no name or number of a possible record.
  const matched = role === 'doctor' || role === 'patient' ? [] : bookings
  const [cals, patients, money, matches] = await Promise.all([
    doctors(db),
    patientsByIds(db, ids),
    moneyOf(
      db,
      bookings.map((b) => b.id),
    ),
    matchesOf(db, matched),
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
  return bookings.map((b) => {
    // (Q11, bug cr-11-sit3-pen-03) `patientOf` holds no deleted record: such a visit is a bare
    // row (time, doctor, state, fee and payment, so the day's totals stand).
    const shut = !sealed && b.patient_id !== null && !patientOf.has(b.patient_id)
    const row: PortalBookingRow = {
      ...bookingRowVM(b),
      doctor: doctorOf.get(b.doctor_id) ?? {
        id: b.doctor_id,
        name: '',
        role: 'doctor',
        title: null,
      },
      patient: b.patient_id === null ? null : (patientOf.get(b.patient_id) ?? null),
      visitStatus: visitStatusOf(b),
      arrivedAt: b.arrived_at === null ? null : instantAt(b.arrived_at),
      patientNumberHint: b.patient_number_hint,
      surgeryHint: b.surgery_hint,
      referralName: b.referral_name ?? '',
      payment: paymentOnRow(money.payments.get(b.id)),
      fee: feeOnRow(money.fees.get(b.id)),
      bookedBy: b.source === 'staff' ? 'staff' : b.booked_by !== null ? 'portal' : 'guest',
      nextStep: nextStepOf(b, role),
      // (Q22, BA-158) Who may be moved; the page and its POST refuse any other.
      canMove: b.status === 'booked' && b.visit_state === null && allows(role, 'visits.check_in'),
      marks: marksOf(b),
      match: matches.get(b.id) ?? null,
    }
    return shut ? bare(row) : row
  })
}

/** Nothing of who it was or what they wrote, and no action. */
function bare(row: PortalBookingRow): PortalBookingRow {
  return {
    ...row,
    name: '',
    person: { first: '', last: '', firstEn: '', lastEn: '' },
    nameCheck: false,
    phone: '',
    email: '',
    phoneCc: '',
    abroad: false,
    note: '',
    age: null,
    patient: null,
    patientNumberHint: null,
    surgeryHint: null,
    referralName: '',
    fee: row.fee === null ? null : { ...row.fee, why: '' },
    nextStep: null,
    canMove: false,
    marks: [],
    match: null,
  }
}

/** (cr-11, R100, BA-108) The one main button: the next state the routes would accept from this
 *  role. A check-in of an unlinked booking is accepted too: it leads to the link page. Read from
 *  the row alone, so it adds no query. */
export function nextStepOf(
  b: Pick<BookingRow, 'status' | 'visit_state'>,
  role: Role,
): VisitActionsVM['nextStep'] {
  if (b.status !== 'booked' || role === 'patient') return null
  switch (b.visit_state) {
    case null:
      return allows(role, 'visits.check_in') ? 'check_in' : null
    case 'arrived':
      return allows(role, 'visits.state') ? 'in_exam' : null
    case 'in_exam':
      return allows(role, 'visits.state') ? 'seen' : null
    default:
      return null
  }
}

/** (cr-11, R100) Only the marks that need action; none on a cancelled visit. */
export function marksOf(b: BookingRow): VisitActionsVM['marks'] {
  if (b.status !== 'booked') return []
  const marks: VisitActionsVM['marks'] = []
  if (b.visit_state === null && b.confirmed_at === null) marks.push('not_confirmed')
  if (b.patient_id === null && b.visit_state !== 'no_show') marks.push('no_record')
  if (b.surgery_hint === 'yes') marks.push('possible_surgery')
  if (b.phone !== '' && !b.phone.startsWith('+98')) marks.push('abroad')
  return marks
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
