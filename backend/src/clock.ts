// The only module that reads the time (standards section 6). Everything else takes a Clock.
import { isTehranDate } from '@clinic/shared/core'

export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

/** FAKE_NOW (standards section 4): an ISO instant with its offset; null when malformed. */
export function parseFakeNow(value: string): number | null {
  // isTehranDate checks only that the written day exists; Date.parse would roll 30 Feb over.
  if (!ISO_INSTANT.test(value) || !isTehranDate(value.slice(0, 10))) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

export const systemClock: Clock = { now: () => Date.now() }

export function fixedClock(ms: number): Clock {
  return { now: () => ms }
}

/** The clock of the process: fixed at FAKE_NOW when it is given, else the system's. */
export function processClock(fakeNowMs: number | null): Clock {
  return fakeNowMs === null ? systemClock : fixedClock(fakeNowMs)
}

/** Whole seconds, as the database stores times. */
export function nowSeconds(clock: Clock): number {
  return Math.floor(clock.now() / 1000)
}
