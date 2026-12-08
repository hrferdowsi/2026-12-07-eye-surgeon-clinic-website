// R39: the one place where a message service could later be connected. The default does nothing
// and opens no connection. It is called after the transaction that made the change has committed.
import type { Instant, Reference } from '@clinic/shared'

export interface BookingEvent {
  bookingId: number
  reference: Reference
  startsAt: Instant
}

export interface Notify {
  bookingCreated(event: BookingEvent): void
  bookingCancelled(event: BookingEvent & { by: 'patient' | 'staff' }): void
}

export const silentNotify: Notify = {
  bookingCreated: () => undefined,
  bookingCancelled: () => undefined,
}
