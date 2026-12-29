// A request to be called (R23, R25b, R28) or from abroad (R15), and the daily request ceiling (D12;
// architecture section 7): openapi.yaml rule 16 steps 5 and 6 and the insert (ported from
// backend/src/diary/requests.ts). The ceiling is checked again inside the insert.
import type { AbroadData, Lang, RequestData, SiteConfig } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import {
  insertRequestGuarded,
  referenceUsed,
  requestByToken,
  requestsCreated,
  switchesOff,
  type NewRequest,
} from '../db/index.js'
import { calendar, dayOf } from './calendar.js'
import { routineCalendar } from './doctors.js'
import { mainCal } from './hours.js'
import { KEY_TRIES, newReference, newViewKey } from './keys.js'

export type RequestInput =
  { kind: 'call'; data: RequestData } | { kind: 'abroad'; data: AbroadData }

export type RequestResult =
  /** `repeat`: an earlier request answers this one and nothing was stored (R25b). */
  | { kind: 'stored'; viewKey: string; repeat: boolean }
  | { kind: 'ceiling' }
  /** (cr-11, Q20) The form was turned off before the insert. */
  | { kind: 'switched_off' }

/** D12: requests that arrived today (Tehran) have reached the configured ceiling. */
export async function requestCeilingReached(
  db: D1Database,
  config: SiteConfig,
  now: number,
): Promise<boolean> {
  const { from, to } = dayOf(config, now)
  return (await requestsCreated(db, from, to)) >= config.booking.daily_request_ceiling
}

function rowOf(
  input: RequestInput,
): Omit<NewRequest, 'reference' | 'view_key' | 'cause' | 'lang' | 'created_at'> {
  if (input.kind === 'call') {
    const d = input.data
    return {
      form_token: d.token,
      kind: 'call',
      name: d.name,
      person: d.person,
      phone: d.phone.e164,
      email: d.email,
      whom: d.whom,
      country: null,
      country_other: null,
      reach_by: 'call',
      reason: d.reason,
      preferred_days: d.days.join(','),
      note: d.note,
    }
  }
  const a = input.data
  return {
    form_token: a.token,
    kind: 'abroad',
    name: a.name,
    person: a.person,
    phone: a.phone?.e164 ?? null,
    email: a.email,
    country: 'code' in a.country ? a.country.code : 'other',
    country_other: 'other' in a.country ? a.country.other : null,
    reach_by: a.via,
    reason: a.reason,
    preferred_days: '',
    note: a.note,
  }
}

export async function submitRequest(
  db: D1Database,
  config: SiteConfig,
  now: number,
  input: RequestInput,
  lang: Lang,
): Promise<RequestResult> {
  const token = input.data.token
  const repeat = async (): Promise<RequestResult | null> => {
    const earlier = token === null ? null : await requestByToken(db, token)
    return earlier ? { kind: 'stored', viewKey: earlier.view_key, repeat: true } : null
  }
  // (5) Repeat by token, never by phone or email (security-1).
  const earlier = await repeat()
  if (earlier) return earlier
  // (6) D12.
  if (await requestCeilingReached(db, config, now)) return { kind: 'ceiling' }

  // The diary at this moment (openapi.yaml /request/ 303), of the one asked for (cr-11, Q5).
  const optometrist = input.kind === 'call' && input.data.whom === 'optometrist'
  const cal = optometrist ? await routineCalendar(db, config, now) : mainCal(config)
  const cause =
    cal === null
      ? 'none_free'
      : ((await calendar(db, config, now, cal)).requestFirstCause ?? 'chosen')
  const ceiling = { ...dayOf(config, now), max: config.booking.daily_request_ceiling }
  for (let i = 0; i < KEY_TRIES; i++) {
    const row: NewRequest = {
      ...rowOf(input),
      reference: newReference(),
      view_key: newViewKey(),
      cause,
      lang,
      created_at: now,
    }
    const result = await insertRequestGuarded(db, row, ceiling)
    if (result.kind === 'inserted') return { kind: 'stored', viewKey: row.view_key, repeat: false }
    if (result.kind === 'unique') {
      if (result.column === 'form_token') {
        const again = await repeat()
        if (again) return again
      }
      if (result.column === 'reference' || result.column === 'view_key') continue
      throw new Error(`request: unique constraint on ${result.column}`)
    }
    if (await referenceUsed(db, row.reference)) continue
    if ((await switchesOff(db))[`${input.kind}.public`].includes(lang)) {
      return { kind: 'switched_off' }
    }
    return { kind: 'ceiling' }
  }
  throw new Error('request: no unused reference')
}
