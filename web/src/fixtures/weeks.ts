// Typed fixture weeks for the gallery and the tests (standards section 8, S4): every bookable time
// of the sample configuration's grid for 45 days from FIXED_NOW, some taken, one day closed and
// one with no free time left. Fixture data only: the renderer never computes a date.
import {
  fromSlotValue,
  type DayVM,
  type SiteConfig,
  type SlotVM,
  type WeekVM,
  type Weekday,
} from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'

const WEEKDAYS: readonly Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const DAY_MS = 86_400_000

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function slot(date: string, m: number, taken: boolean): SlotVM {
  const value = `${date}T${hhmm(m)}`
  const startsAt = fromSlotValue(value)
  if (startsAt === null) throw new Error(`fixture: bad slot ${value}`)
  return { value, startsAt, state: taken ? 'taken' : 'free' }
}

/** Weeks for `days` days from FIXED_NOW's Tehran day. `closed` and `full` name day numbers
 *  (0 = the first day) that are closed by the office or have every time taken. */
export function fixtureWeeks(
  config: SiteConfig,
  opts: { days?: number; closed?: readonly number[]; full?: readonly number[] } = {},
): WeekVM[] {
  const start = Date.parse(`${FIXED_NOW.slice(0, 10)}T00:00:00Z`)
  const open = minutes(config.hours.opens)
  const close = minutes(config.hours.closes)
  const step = config.booking.slot_minutes
  const weeks: WeekVM[] = []
  let week: DayVM[] = []
  for (let n = 0; n < (opts.days ?? config.booking.days_ahead); n++) {
    const ms = start + n * DAY_MS
    const date = iso(ms)
    const weekday = WEEKDAYS[new Date(ms).getUTCDay()] ?? 'sun'
    if (weekday === 'sat' && week.length > 0) {
      weeks.push({ days: week })
      week = []
    }
    if (!config.hours.days.includes(weekday)) continue
    if (opts.closed?.includes(n) === true) {
      week.push({ date, state: 'closed', slots: [] })
      continue
    }
    const full = opts.full?.includes(n) === true
    const slots: SlotVM[] = []
    for (let m = open; m < close; m += step)
      slots.push(slot(date, m, full || ((m - open) / step + n) % 4 === 1))
    week.push({ date, state: full ? 'none_free' : 'open', slots })
  }
  if (week.length > 0) weeks.push({ days: week })
  return weeks
}

export function freeSlots(weeks: readonly WeekVM[]): SlotVM[] {
  return weeks.flatMap((w) => w.days.flatMap((d) => d.slots.filter((s) => s.state === 'free')))
}
