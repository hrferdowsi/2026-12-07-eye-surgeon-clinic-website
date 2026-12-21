// R39: the one place where a message service could later be connected, as on the Node server
// (backend/src/notify). The default does nothing and opens no connection. It is called after the
// write that made the change, and a failing one never undoes or hides the change.
import type { Instant, Reference } from '@clinic/shared/core'
import type { Log } from './log.js'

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

/** Runs `send`; a fault is logged, never thrown. */
export function tell(log: Log, send: () => void): void {
  try {
    send()
  } catch (err) {
    log.error({ err: err instanceof Error ? err.message : String(err) }, 'notify failed')
  }
}
