// Check or cancel by the patient (R27): the pair, the ticket it shows and the 2-hour rule.
import type { Reference, SiteConfig, TicketVM } from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  bookingByReference,
  cancelBooking,
  immediate,
  type BookingRecord,
  type Db,
} from '../db/index.js'
import { instantAt } from './grid.js'
import { isAbroad } from './rows.js'

/** The ticket (R22): reference, time and status, nothing the patient typed. */
export function ticketOf(b: BookingRecord): TicketVM {
  return {
    viewKey: b.view_key,
    reference: b.reference,
    startsAt: instantAt(b.starts_at),
    endsAt: instantAt(b.ends_at),
    status: b.status,
    createdAt: instantAt(b.created_at),
    abroad: isAbroad(b.phone),
  }
}

/** The booking holding this reference and phone number together, or null for any wrong pair. */
export function bookingOfPair(db: Db, ref: Reference, e164: string): BookingRecord | null {
  const b = bookingByReference(db, ref)
  return b?.phone === e164 ? b : null
}

/** False inside the hours-before limit, in the past, or when cancelled. */
export function canCancel(config: SiteConfig, now: number, b: BookingRecord): boolean {
  return b.status === 'booked' && b.starts_at >= now + config.booking.hours_before * 3600
}

export type CancelResult = 'cancelled' | 'already' | 'too_late'

/** Cancels the booking for the patient, in one immediate transaction with the 2-hour rule. */
export function cancelByPatient(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  b: BookingRecord,
): CancelResult {
  const now = nowSeconds(clock)
  return immediate(db, (): CancelResult => {
    const current = bookingByReference(db, b.reference)
    if (current === undefined || current.status === 'cancelled') return 'already'
    if (!canCancel(config, now, current)) return 'too_late'
    return cancelBooking(db, current.id, 'patient', now) ? 'cancelled' : 'already'
  })
}
