// The Worker's clock (standards section 6: the only module that reads the time). The clock of a
// request is the system's, or FAKE_NOW outside production, through the Node server's clock module.
import { parseFakeNow, processClock, type Clock } from '@clinic/backend/pure'

export { fixedClock, nowSeconds, systemClock, type Clock } from '@clinic/backend/pure'

/** FAKE_NOW (standards section 4 and 13f): refused in production, and refused when malformed. */
export function clockFromEnv(fakeNow: string | undefined, production: boolean): Clock {
  const text = fakeNow?.trim() ?? ''
  if (text === '') return processClock(null)
  if (production) throw new Error('FAKE_NOW: refused in production')
  const ms = parseFakeNow(text)
  if (ms === null) throw new Error('FAKE_NOW: must be an ISO 8601 instant with its offset')
  return processClock(ms)
}

/** Milliseconds for the request log line (R37a). */
export const elapsedFrom = (startMs: number): number => Date.now() - startMs
export const startMs = (): number => Date.now()
