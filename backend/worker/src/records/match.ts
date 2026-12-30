// The likely record of each booked, unlinked booking (cr-11-T109; openapi.yaml Q23; R70a, BA-143,
// D60): worked out each time, never stored, and nothing is linked by it.
import { nameKey, type MatchRowVM, type MatchVM } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { matchHits, type BookingRow, type MatchHit } from '../db/index.js'

/** The rows shown at most; `count` says how many there are. */
const SHOWN = 3

/** A booking that may still be matched: booked, not missed, and linked to no record. */
const unlinked = (b: BookingRow): boolean =>
  b.status === 'booked' && b.visit_state !== 'no_show' && b.patient_id === null

const key = (text: string): string | null => nameKey(text) || null

/** (cr-11-T53) The two name boxes; `name` only for a row that has none. */
const typedName = (b: BookingRow): string => `${b.first_name}${b.last_name}` || b.name

const points = (h: MatchHit): number => h.m_number + h.m_tel + h.m_name

function rowOf(h: MatchHit): MatchRowVM {
  const same: MatchRowVM['same'] = []
  if (h.m_number === 1) same.push('number')
  if (h.m_tel === 1) same.push('phone')
  if (h.m_name === 1) same.push('name')
  return {
    id: h.id,
    number: h.number,
    first: h.first_name,
    last: h.last_name,
    firstEn: h.first_name_en,
    lastEn: h.last_name_en,
    birth: h.birth_date,
    birthYear: h.birth_date === null ? null : Number(h.birth_date.slice(0, 4)),
    same,
    conflict: h.m_number === 1 && h.m_tel === 0 && h.m_name === 0,
    mark:
      h.archived_at !== null
        ? 'archived'
        : h.possible_duplicate === 1
          ? 'duplicate'
          : h.verified === 1
            ? null
            : 'unverified',
  }
}

/** `likely` when exactly one record agrees on two of the three; else `possible` or `none`. */
function matchOf(hits: MatchHit[]): MatchVM {
  hits.sort(
    (a, b) => points(b) - points(a) || b.m_number - a.m_number || b.m_tel - a.m_tel || b.id - a.id,
  )
  const strong = hits.filter((h) => points(h) >= 2)
  const likely = strong.length === 1
  return {
    kind: likely ? 'likely' : hits.length > 0 ? 'possible' : 'none',
    count: hits.length,
    rows: (likely ? strong : hits.slice(0, SHOWN)).map(rowOf),
  }
}

/** The match of each unlinked booking among `bookings`, by booking id: one query for them all. */
export async function matchesOf(
  db: D1Database,
  bookings: readonly BookingRow[],
): Promise<Map<number, MatchVM>> {
  const open = bookings.filter(unlinked)
  if (open.length === 0) return new Map()
  const hits = await matchHits(
    db,
    open.map((b) => ({
      booking: b.id,
      phone: b.phone || null,
      name: key(typedName(b)),
      nameEn: key(`${b.first_name_en}${b.last_name_en}`),
      hint: b.patient_number_hint,
    })),
  )
  const byBooking = new Map<number, MatchHit[]>(open.map((b) => [b.id, []]))
  for (const h of hits) byBooking.get(h.booking)?.push(h)
  return new Map([...byBooking].map(([id, found]) => [id, matchOf(found)]))
}
