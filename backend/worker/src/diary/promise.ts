// The promise day of a request (R31; shared-types.ts RequestRowVM.promiseDay): the second office
// working day after the Tehran day of arrival, skipping days closed in full. Computed when shown,
// for a whole page with one closure query (ported from backend/src/diary/promise.ts).
import { addDays, gridOf, instantAt, overlaps, seconds, slotSeconds } from '@clinic/backend/pure'
import { instantOf, tehranDate, type SiteConfig, type TehranDate } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { closuresOverlapping, type RequestRow, type Span } from '../db/index.js'

/** Office days searched after the arrival day; past this the request shows no promise day. */
const SEARCH_DAYS = 60

/** True when `date` has grid times and every one of them is inside a closure. */
function closedInFull(config: SiteConfig, date: TehranDate, closed: readonly Span[]): boolean {
  const grid = gridOf(config, date)
  const length = slotSeconds(config)
  return grid.length > 0 && grid.every((t) => overlaps(t, t + length, closed))
}

function promiseOf(
  config: SiteConfig,
  arrival: TehranDate,
  closed: readonly Span[],
): TehranDate | null {
  let found = 0
  for (let i = 1; i <= SEARCH_DAYS; i++) {
    const day = addDays(arrival, i)
    if (gridOf(config, day).length > 0 && !closedInFull(config, day, closed)) found += 1
    if (found === 2) return day
  }
  return null
}

/** The promise day of each request, by id: null for a request from abroad or not `new`. */
export async function promiseDays(
  db: D1Database,
  config: SiteConfig,
  rows: readonly RequestRow[],
): Promise<Map<number, TehranDate | null>> {
  const days = new Map<number, TehranDate | null>()
  const waiting = rows.filter((r) => r.kind === 'call' && r.status === 'new')
  for (const r of rows) days.set(r.id, null)
  if (waiting.length === 0) return days
  const arrivals = waiting.map((r) => tehranDate(instantAt(r.created_at)))
  const first = arrivals.reduce((a, b) => (a < b ? a : b))
  const last = arrivals.reduce((a, b) => (a > b ? a : b))
  const closed = await closuresOverlapping(
    db,
    seconds(instantOf(first)),
    seconds(instantOf(addDays(last, SEARCH_DAYS + 1))),
  )
  waiting.forEach((r, i) => {
    days.set(r.id, promiseOf(config, arrivals[i] ?? first, closed))
  })
  return days
}
