// Check or cancel by the patient (R27): the pair, the ticket it shows and the 2-hour rule (ported
// from backend/src/diary/check.ts). The cancel holds the 2-hour rule inside its update.
import { instantAt, isAbroad } from '@clinic/backend/pure'
import type { Reference, SiteConfig, TicketVM } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { bookingByReference, cancelBookingFrom, type BookingRecord } from '../db/index.js'
import { codeOf } from '../db/phone.js'

/** `m•••@example.com` (R27, BA-101): the first letter, three dots and the domain. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  return at < 1 ? '' : `${Array.from(email)[0] ?? ''}•••${email.slice(at)}`
}

/** What the patient typed, for the two places that may show it (Q6, R27). Never the reason or
 *  the note. A row written before the split name shows its one name. */
export function detailsOf(b: BookingRecord, masked: boolean): NonNullable<TicketVM['details']> {
  const email = b.email ?? ''
  return {
    name: {
      first: b.first_name || b.name,
      last: b.last_name,
      firstEn: b.first_name_en,
      lastEn: b.last_name_en,
    },
    phone: { e164: b.phone, cc: b.phone_cc ?? codeOf(b.phone) ?? '' },
    email: masked ? maskEmail(email) : email,
    emailMasked: masked,
  }
}

/** The ticket (R22): reference, time, status and whom the visit is with. `details` is null
 *  unless the caller sets it. */
export function ticketOf(config: SiteConfig, b: BookingRecord): TicketVM {
  const optometrist = b.doctor_id !== 1 && b.doctor_title === config.portal.routing.routine
  return {
    viewKey: b.view_key,
    reference: b.reference,
    startsAt: instantAt(b.starts_at),
    endsAt: instantAt(b.ends_at),
    status: b.status,
    createdAt: instantAt(b.created_at),
    abroad: isAbroad(b.phone),
    whom: optometrist ? 'optometrist' : 'doctor',
    whomName: '',
    details: null,
  }
}

/** The booking holding this reference and phone number together, or null for any wrong pair. */
export async function bookingOfPair(
  db: D1Database,
  ref: Reference,
  e164: string,
): Promise<BookingRecord | null> {
  const b = await bookingByReference(db, ref)
  return b?.phone === e164 ? b : null
}

/** The earliest start a patient may still cancel at `now`. */
const latestStart = (config: SiteConfig, now: number) => now + config.booking.hours_before * 3600

/** False inside the hours-before limit, in the past, or when cancelled. */
export function canCancel(config: SiteConfig, now: number, b: BookingRecord): boolean {
  return b.status === 'booked' && b.starts_at >= latestStart(config, now)
}

export type CancelResult = 'cancelled' | 'already' | 'too_late'

/** Cancels the booking for the patient: one update guarded by its status and the 2-hour rule. */
export async function cancelByPatient(
  db: D1Database,
  config: SiteConfig,
  now: number,
  b: BookingRecord,
): Promise<CancelResult> {
  if (await cancelBookingFrom(db, b.id, now, latestStart(config, now))) return 'cancelled'
  const current = await bookingByReference(db, b.reference)
  return current === null || current.status === 'cancelled' ? 'already' : 'too_late'
}
