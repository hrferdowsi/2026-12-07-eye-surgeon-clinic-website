// The clean-up (R37; architecture sections 4 and 7): bookings `retention_months` after their end,
// requests that long after closing (or after arrival when never closed), attempts older than a day
// and sessions idle past their limit. Run daily by the server and by `npm run cleanup -w backend`.
import type { SiteConfig } from '@clinic/shared'
import { IDLE_SECONDS } from '../auth/index.js'
import { nowSeconds, type Clock } from '../clock.js'
import {
  deleteBookingsEndedBefore,
  deleteIdleSessions,
  deleteRequestsBefore,
  immediate,
  type Db,
} from '../db/index.js'
import { pruneAttempts } from '../limits/index.js'

export interface CleanupCounts {
  bookings: number
  requests: number
  attempts: number
  sessions: number
}

/** The instant `months` calendar months before `at` (UTC seconds); the day is kept, or the last
 *  day of a shorter month. */
export function monthsBefore(at: number, months: number): number {
  const d = new Date(at * 1000)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return Math.floor(d.getTime() / 1000)
}

export function cleanup(db: Db, config: SiteConfig, clock: Clock): CleanupCounts {
  const now = nowSeconds(clock)
  const cutoff = monthsBefore(now, config.booking.retention_months)
  return immediate(db, () => ({
    // Requests first: one made into a booking loses only its link when the booking goes.
    requests: deleteRequestsBefore(db, cutoff),
    bookings: deleteBookingsEndedBefore(db, cutoff),
    attempts: pruneAttempts(db, clock),
    sessions: deleteIdleSessions(db, now - IDLE_SECONDS),
  }))
}

export const DAY_MS = 86_400_000

export interface Daily {
  stop(): void
}

/** Runs `job` soon after start and then once a day. Both timers are unreferenced, so they never
 *  keep the process alive (standards section 11 item 3); a failing run is reported, not thrown. */
export function everyDay(job: () => void, onError: (err: unknown) => void): Daily {
  const run = () => {
    try {
      job()
    } catch (err) {
      onError(err)
    }
  }
  const first = setTimeout(run, 0)
  const timer = setInterval(run, DAY_MS)
  first.unref()
  timer.unref()
  return {
    stop: () => {
      clearTimeout(first)
      clearInterval(timer)
    },
  }
}
